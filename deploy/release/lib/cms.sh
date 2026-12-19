validate_environment() {
  # Compose parses quoted env files exactly as it will for the deployed services.
  # Send resolved values only to an isolated, short-lived validator; never log them.
  {
    printf '{"production":'
    compose "$TARGET_TAG" config --format json
    printf ',"staging":'
    (configure cms staging; COMPOSE_INPUT="$BUNDLE/compose.yaml"; compose "$TARGET_TAG" config --format json)
    printf '}\n'
  } | docker run --rm --interactive --network none --entrypoint node "$API_IMAGE" --input-type=module -e '
    import fs from "node:fs";
    const fail = name => { console.error("Invalid production configuration: " + name); process.exit(1); };
    let configuration;
    try { configuration = JSON.parse(fs.readFileSync(0, "utf8")); }
    catch { fail("unable to parse resolved Compose configuration"); }
    const env = (scope, service) => configuration[scope].services[service].environment ?? {};
    const database = env("production", "postgres");
    const api = env("production", "api");
    const cms = env("production", "cms");
    const stagingDatabase = env("staging", "postgres");
    const stagingApi = env("staging", "api");
    const stagingCms = env("staging", "cms");
    const required = (values, name) => {
      if (typeof values[name] !== "string" || !values[name].trim()) fail(name);
      return values[name];
    };
    if (database.POSTGRES_DB !== "eth_apps_production") fail("POSTGRES_DB");
    const databaseUser = required(database, "POSTGRES_USER");
    const databasePassword = required(database, "POSTGRES_PASSWORD");
    if (databaseUser === required(stagingDatabase, "POSTGRES_USER")) fail("POSTGRES_USER must differ from staging");
    if (databasePassword === required(stagingDatabase, "POSTGRES_PASSWORD")) fail("POSTGRES_PASSWORD must differ from staging");
    let connection;
    try { connection = new URL(required(api, "DATABASE_URL")); }
    catch { fail("DATABASE_URL"); }
    if (!["postgres:", "postgresql:"].includes(connection.protocol)
      || connection.hostname !== "postgres"
      || (connection.port && connection.port !== "5432")
      || connection.pathname !== "/eth_apps_production"
      || decodeURIComponent(connection.username) !== databaseUser
      || decodeURIComponent(connection.password) !== databasePassword) fail("DATABASE_URL must match production PostgreSQL");
    const jwt = required(api, "JWT_ACCESS_SECRET");
    const session = required(cms, "NUXT_APP_SECRET");
    if (Buffer.byteLength(jwt) < 32 || jwt === required(stagingApi, "JWT_ACCESS_SECRET")) fail("JWT_ACCESS_SECRET must be unique and at least 32 bytes");
    if (Buffer.byteLength(session) < 32 || session === required(stagingCms, "NUXT_APP_SECRET")) fail("NUXT_APP_SECRET must be unique and at least 32 bytes");
    if (cms.NUXT_CMS_ORIGIN !== "https://cms.ethcargoindo.com") fail("NUXT_CMS_ORIGIN");
    if (cms.NUXT_API_BASE_URL !== "http://api:3001") fail("NUXT_API_BASE_URL");
    if (api.SPACES_ARTICLE_PREFIX !== "articles/production") fail("SPACES_ARTICLE_PREFIX");
    for (const name of ["SPACES_REGION", "SPACES_BUCKET", "SPACES_ACCESS_KEY_ID", "SPACES_SECRET_ACCESS_KEY"]) required(api, name);
    for (const name of ["SPACES_ENDPOINT", "SPACES_CDN_BASE_URL"]) {
      try { if (new URL(required(api, name)).protocol !== "https:") fail(name); }
      catch { fail(name); }
    }
    console.log("Production environment validated without exposing credentials");
  '
}

wait_database_ready() {
  local container_id="$1"
  local deadline=$((SECONDS + 180))

  while ((SECONDS < deadline)); do
    # The image initialization server accepts Unix sockets before the configured
    # database exists. Require the final TCP server and an actual SQL query.
    if docker exec "$container_id" sh -c \
      'pg_isready -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null && exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" --tuples-only --no-align -v ON_ERROR_STOP=1 -c "SELECT 1"' \
      > /dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

production_unchanged() {
  [[ "$(single_container_id web "$WEB_PROJECT_NAME")" == "$PRODUCTION_WEB_ID" ]] \
    && [[ "$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")" == "$PRODUCTION_TUNNEL_ID" ]]
}

protected_unchanged() {
  if [[ "$SCOPE" == staging ]]; then
    production_unchanged || return 1
    return 0
  fi
  production_unchanged || return 1
  [[ "$(single_container_id api "$STAGING_PROJECT_NAME")" == "$STAGING_API_ID" \
    && "$(single_container_id cms "$STAGING_PROJECT_NAME")" == "$STAGING_CMS_ID" ]] || return 1
  if [[ -n "${POSTGRES_ID:-}" ]]; then
    [[ "$(single_container_id postgres "$PROJECT_NAME")" == "$POSTGRES_ID" ]] || return 1
  fi
  return 0
}

build_image() {
  local image="$1"
  local dockerfile="$2"
  local target="$3"

  if revision_matches "$image" "$TARGET_SHA"; then
    log "reusing ${image}"
    return
  fi

  log "building ${image}"
  build_with_capacity \
    --label "org.opencontainers.image.revision=${TARGET_SHA}" \
    --target "$target" \
    --tag "$image" \
    --file "${RELEASE_DIR}/${dockerfile}" \
    "$RELEASE_DIR"
}

release_cms() {
  API_IMAGE_NAME=eth-cms-api MIGRATION_IMAGE_NAME=eth-cms-api-migrate CMS_IMAGE_NAME=eth-cms-web
  STAGING_PROJECT_NAME=eth-cms-staging
  PRODUCTION_WEB_ID="$(single_container_id web "$WEB_PROJECT_NAME")"
  PRODUCTION_TUNNEL_ID="$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")"
  wait_healthy "$PRODUCTION_WEB_ID" 1 || fail 'production web is unhealthy'
  ARTIFACT_SHA="$TARGET_SHA"
  if [[ "$SCOPE" == production ]]; then
    STAGING_API_ID="$(single_container_id api "$STAGING_PROJECT_NAME")"
    STAGING_CMS_ID="$(single_container_id cms "$STAGING_PROJECT_NAME")"
    wait_healthy "$STAGING_API_ID" 1 && wait_healthy "$STAGING_CMS_ID" 1 || fail 'staging CMS/API not healthy'
    ARTIFACT_SHA="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$(docker inspect --format '{{.Image}}' "$STAGING_API_ID")")"
    SOURCE_TREE="$(artifact_tree "$ARTIFACT_SHA")"
    for file in postgres api cms; do root_file "/etc/eth-cms/staging/$file.env" 600; done
  fi
  prepare_worktree
  TARGET_TAG="$(image_tag "$ARTIFACT_SHA")"
  API_IMAGE="$API_IMAGE_NAME:$TARGET_TAG" MIGRATION_IMAGE="$MIGRATION_IMAGE_NAME:$TARGET_TAG" CMS_IMAGE="$CMS_IMAGE_NAME:$TARGET_TAG"
  if [[ "$SCOPE" == staging ]]; then
    build_image "$API_IMAGE" apps/api/Dockerfile runtime
    build_image "$MIGRATION_IMAGE" apps/api/Dockerfile migration
    build_image "$CMS_IMAGE" apps/cms/Dockerfile runtime
  fi
  for image in "$API_IMAGE" "$MIGRATION_IMAGE" "$CMS_IMAGE"; do
    revision_matches "$image" "$ARTIFACT_SHA" || fail "missing artifact or wrong revision: $image"
  done
  API_IMAGE_ID="$(image_id "$API_IMAGE")"
  MIGRATION_IMAGE_ID="$(image_id "$MIGRATION_IMAGE")"
  CMS_IMAGE_ID="$(image_id "$CMS_IMAGE")"
  if [[ "$SCOPE" == production ]]; then
    artifact_ref_matches "$STAGING_API_ID" "$API_IMAGE" "$API_IMAGE_ID" &&
      artifact_ref_matches "$STAGING_CMS_ID" "$CMS_IMAGE" "$CMS_IMAGE_ID" || fail 'staging artifact tag differs'
    runtime_image_is "$STAGING_API_ID" "$API_IMAGE_ID" && runtime_image_is "$STAGING_CMS_ID" "$CMS_IMAGE_ID" || fail 'staging artifact image ID differs'
    validate_environment
  fi
  protected_unchanged || fail 'protected containers changed during preflight'
  OLD_API_ID="$(optional_container_id api "$PROJECT_NAME")"
  readonly OLD_API_ID
  OLD_CMS_ID="$(optional_container_id cms "$PROJECT_NAME")"
  readonly OLD_CMS_ID
  if [[ -n "$OLD_API_ID" && -z "$OLD_CMS_ID" ]] \
    || [[ -z "$OLD_API_ID" && -n "$OLD_CMS_ID" ]]; then
    fail 'production API and CMS must either both be running or both be absent'
  fi

  OLD_TAG=''
  if [[ "$RECOVERY_ENABLED" == true ]]; then
    OLD_TAG="$(recovery_predecessor)" || fail 'cannot verify previous API/CMS identity'
  elif [[ -n "$OLD_API_ID" ]]; then
    OLD_API_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_API_ID")"
    OLD_CMS_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_CMS_ID")"
    [[ "$OLD_API_IMAGE" == "${API_IMAGE_NAME}:"* ]] || fail "unexpected existing production API image: ${OLD_API_IMAGE}"
    [[ "$OLD_CMS_IMAGE" == "${CMS_IMAGE_NAME}:"* ]] || fail "unexpected existing production CMS image: ${OLD_CMS_IMAGE}"
    OLD_TAG="${OLD_API_IMAGE#${API_IMAGE_NAME}:}"
    [[ "${OLD_CMS_IMAGE#${CMS_IMAGE_NAME}:}" == "$OLD_TAG" ]] || fail 'existing production API and CMS tags differ'
    wait_healthy "$OLD_API_ID" 1 || fail 'existing production API is not healthy'
    wait_healthy "$OLD_CMS_ID" 1 || fail 'existing production CMS is not healthy'
    OLD_API_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$OLD_API_IMAGE")"
    OLD_CMS_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$OLD_CMS_IMAGE")"
    [[ -n "$OLD_API_IMAGE_ID" && -n "$OLD_CMS_IMAGE_ID" ]] &&
      runtime_image_is "$OLD_API_ID" "$OLD_API_IMAGE_ID" && runtime_image_is "$OLD_CMS_ID" "$OLD_CMS_IMAGE_ID" \
      || fail 'previous artifacts must remain available for application rollback'
  fi
  readonly OLD_TAG
  recovery_guard
  recovery_candidate_images "$API_IMAGE_ID" "$CMS_IMAGE_ID" "$MIGRATION_IMAGE_ID"
  BACKUP_ROOT=/var/backups/eth-cms/production
  MANIFEST_ROOT=/var/lib/eth-cms-deploy/production/manifests
  POSTGRES_ID="$(optional_container_id postgres "$PROJECT_NAME")"
  if [[ -z "$POSTGRES_ID" ]]; then
    stopped="$(docker ps --all --quiet --filter "label=com.docker.compose.project=$PROJECT_NAME" --filter 'label=com.docker.compose.service=postgres')"
    [[ -z "$stopped" ]] || fail 'existing PostgreSQL is stopped; recover it separately before release'
    log "bootstrapping only the $SCOPE PostgreSQL service"
    compose "$TARGET_TAG" up --detach --no-build --no-deps postgres
    POSTGRES_ID="$(single_container_id postgres "$PROJECT_NAME")"
  else
    [[ "$(docker inspect --format '{{.Config.Image}}' "$POSTGRES_ID")" == 'postgres:17-bookworm' ]] \
      || fail 'existing production PostgreSQL image requires a separate maintenance plan'
  fi
  readonly POSTGRES_ID
  wait_healthy "$POSTGRES_ID" 180 || fail "$SCOPE PostgreSQL did not become healthy"
  if [[ "$SCOPE" == production ]]; then
  wait_database_ready "$POSTGRES_ID" || fail 'production PostgreSQL is not ready for backup and migration'

  install -d -o root -g root -m 0700 "$BACKUP_ROOT"
  readonly RELEASE_TIME="$(date -u +%Y%m%dT%H%M%SZ)-$$"
  readonly BACKUP_PATH="${BACKUP_ROOT}/${RELEASE_TIME}-${TARGET_TAG}.dump"
  log 'backing up production PostgreSQL before migration'
  docker exec "$POSTGRES_ID" sh -c \
    'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges' \
    > "${BACKUP_PATH}.partial"
  [[ -s "${BACKUP_PATH}.partial" ]] || fail 'production database backup is empty'
  docker exec -i "$POSTGRES_ID" pg_restore --list < "${BACKUP_PATH}.partial" > /dev/null
  mv "${BACKUP_PATH}.partial" "$BACKUP_PATH"
  chmod 0600 "$BACKUP_PATH"
  log "database backup created: ${BACKUP_PATH}"
  fi
  [[ "$(image_id "$MIGRATION_IMAGE")" == "$MIGRATION_IMAGE_ID" ]] || fail 'migration artifact changed before execution'
  log "applying committed migrations to the $SCOPE database"
  compose "$TARGET_TAG" run --rm --no-deps --pull never migrate
  protected_unchanged || fail 'protected containers changed before the application swap'
  [[ "$(docker image inspect --format '{{.Id}}' "$API_IMAGE")" == "$API_IMAGE_ID" \
    && "$(docker image inspect --format '{{.Id}}' "$MIGRATION_IMAGE")" == "$MIGRATION_IMAGE_ID" \
    && "$(docker image inspect --format '{{.Id}}' "$CMS_IMAGE")" == "$CMS_IMAGE_ID" ]] \
    || fail 'tested artifact identity changed before the application swap'

  swap_started=false
  rollback_on_exit() {
    local exit_code="$1"
    local rollback_api_id rollback_cms_id

    trap - EXIT INT TERM
    set +e

    if [[ "$swap_started" == true ]]; then
      if [[ "$RECOVERY_ENABLED" == true && -n "$OLD_API_ID" ]]; then
        if recovery_restore && rollback_api_id="$(single_container_id api "$PROJECT_NAME")" &&
          rollback_cms_id="$(single_container_id cms "$PROJECT_NAME")" &&
          wait_healthy "$rollback_api_id" 180 && wait_healthy "$rollback_cms_id" 180 &&
          web_path_ok "$rollback_cms_id" /api/health && protected_unchanged && recovery_restored; then
          log 'API/CMS rollback succeeded from verified snapshot; release remains failed and operator inputs were retained'
        else
          log 'URGENT: API/CMS configuration rollback failed'
        fi
      elif [[ -n "$OLD_TAG" ]]; then
        log "deployment failed; restoring applications to ${OLD_TAG}"
        if compose "$OLD_TAG" up --detach --no-build --pull never --no-deps --force-recreate api cms \
          && rollback_api_id="$(single_container_id api "$PROJECT_NAME")" \
          && rollback_cms_id="$(single_container_id cms "$PROJECT_NAME")" \
          && runtime_image_is "$rollback_api_id" "$OLD_API_IMAGE_ID" \
          && runtime_image_is "$rollback_cms_id" "$OLD_CMS_IMAGE_ID" \
          && wait_healthy "$rollback_api_id" 180 \
          && wait_healthy "$rollback_cms_id" 180; then
          log 'application rollback succeeded; workflow remains failed'
        else
          log 'URGENT: application rollback failed'
        fi
      else
        log "first $SCOPE deployment failed; removing only new application containers"
        compose "$TARGET_TAG" stop api cms && compose "$TARGET_TAG" rm --force api cms && recovery_bootstrap_cleaned ||
          log 'URGENT: API/CMS bootstrap cleanup failed'
      fi
    fi

    protected_unchanged || log 'URGENT: protected container identity changed unexpectedly'
    exit "$exit_code"
  }

  recovery_start
  trap 'rollback_on_exit $?' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  swap_started=true
  log "replacing only the $SCOPE API and CMS containers"
  compose "$TARGET_TAG" up --detach --no-build --pull never --no-deps --force-recreate api
  API_ID="$(single_container_id api "$PROJECT_NAME")"
  readonly API_ID
  wait_healthy "$API_ID" 180 || fail "$SCOPE API did not become healthy"

  compose "$TARGET_TAG" up --detach --no-build --pull never --no-deps --force-recreate cms
  CMS_ID="$(single_container_id cms "$PROJECT_NAME")"
  readonly CMS_ID
  wait_healthy "$CMS_ID" 180 || fail "$SCOPE CMS did not become healthy"
  runtime_image_is "$API_ID" "$API_IMAGE_ID" && runtime_image_is "$CMS_ID" "$CMS_IMAGE_ID" || fail 'CMS/API runtime image ID differs'
  protected_unchanged || fail 'protected containers changed during deployment'
  if [[ "$SCOPE" == production ]]; then
    install -d -o root -g root -m 0750 "$MANIFEST_ROOT"
    readonly MANIFEST_PATH="${MANIFEST_ROOT}/${RELEASE_TIME}-${TARGET_SHA}.json"
    temporary_manifest="$(mktemp "$MANIFEST_ROOT/.release.XXXXXXXX")"
    printf '{"sourceSha":"%s","artifactSourceSha":"%s","sourceTree":"%s","imageTag":"%s","apiImageId":"%s","migrationImageId":"%s","cmsImageId":"%s","previousImageTag":"%s","databaseBackup":"%s"}\n' \
      "$TARGET_SHA" "$ARTIFACT_SHA" "$SOURCE_TREE" "$TARGET_TAG" "$API_IMAGE_ID" "$MIGRATION_IMAGE_ID" "$CMS_IMAGE_ID" "$OLD_TAG" "$BACKUP_PATH" \
      > "$temporary_manifest"
    mv -fT -- "$temporary_manifest" "$MANIFEST_PATH"
  fi
  recovery_accept
  swap_started=false
  log "deployed source=$TARGET_SHA artifact=$ARTIFACT_SHA"
}

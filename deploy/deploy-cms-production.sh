#!/usr/bin/env bash
# eth-release-launcher: v1

# Promote the exact artifacts currently healthy in CMS staging to CMS production.
# The main commit is read from stdin. Its full source tree must match the running
# staging artifacts; merge commits may differ. No arguments or rebuilds are allowed.

set -Eeuo pipefail

IFS=$' \t\n'
umask 027
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'

unset BASH_ENV CDPATH COMPOSE_FILE COMPOSE_PROJECT_NAME DOCKER_CONTEXT DOCKER_HOST \
  ENV GIT_CONFIG_COUNT GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE IMAGE_TAG \
  POSTGRES_ENV_FILE API_ENV_FILE CMS_ENV_FILE CMS_NETWORK_ALIAS

readonly REPO_DIR='/opt/eth-web'
readonly REPO_URL='git@github.com:ETH-APPS/eth-web.git'
readonly RELEASE_ROOT='/var/lib/eth-cms-deploy/production/releases'
readonly HELPER_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
readonly COMPOSE_FILE_PATH='/etc/eth-cms/production/cms.compose.yaml'
readonly POSTGRES_ENV_PATH='/etc/eth-cms/production/postgres.env'
readonly API_ENV_PATH='/etc/eth-cms/production/api.env'
readonly CMS_ENV_PATH='/etc/eth-cms/production/cms.env'
readonly DEPLOY_KEY='/home/ethapps/.ssh/eth-web-deploy'
readonly KNOWN_HOSTS='/home/ethapps/.ssh/known_hosts'
readonly PROJECT_NAME='eth-cms-production'
readonly WEB_PROJECT_NAME='eth-web'
readonly TUNNEL_PROJECT_NAME='eth-web-named-tunnel'
readonly GATEWAY_NETWORK='eth-web_default'
readonly CMS_NETWORK_ALIAS='cms-production'
readonly API_IMAGE_NAME='eth-cms-api'
readonly MIGRATION_IMAGE_NAME='eth-cms-api-migrate'
readonly CMS_IMAGE_NAME='eth-cms-web'
readonly LOCK_FILE='/run/lock/eth-cms-production-deploy.lock'
readonly STAGING_PROJECT_NAME='eth-cms-staging'
readonly STAGING_LOCK_FILE='/run/lock/eth-cms-staging-deploy.lock'
readonly WEB_LOCK_FILE='/run/lock/eth-web-deploy.lock'
readonly BACKUP_ROOT='/var/backups/eth-cms/production'
readonly MANIFEST_ROOT='/var/lib/eth-cms-deploy/production/manifests'
readonly STAGING_COMPOSE_PATH='/etc/eth-cms/staging/cms.compose.yaml'
readonly STAGING_POSTGRES_ENV_PATH='/etc/eth-cms/staging/postgres.env'
readonly STAGING_API_ENV_PATH='/etc/eth-cms/staging/api.env'
readonly STAGING_CMS_ENV_PATH='/etc/eth-cms/staging/cms.env'

log() {
  printf '[deploy-cms-production] %s\n' "$*"
}

fail() {
  printf '[deploy-cms-production] ERROR: %s\n' "$*" >&2
  exit 1
}

validate_root_file() {
  local path="$1"
  local mode="$2"

  [[ -f "$path" && ! -L "$path" ]] || fail "required file is missing or unsafe: ${path}"
  [[ "$(stat -c '%U:%G' "$path")" == 'root:root' ]] || fail "file must be owned by root:root: ${path}"
  [[ "$(stat -c '%a' "$path")" == "$mode" ]] || fail "file must have mode ${mode}: ${path}"
}

git_as_ethapps() {
  local workdir="$1"
  shift

  runuser -u ethapps -- env -i \
    HOME='/home/ethapps' \
    PATH='/usr/bin:/bin' \
    GIT_SSH_COMMAND="ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${KNOWN_HOSTS}" \
    git -C "$workdir" "$@"
}

compose() {
  local tag="$1"
  shift

  env -i \
    HOME='/root' \
    PATH="$PATH" \
    COMPOSE_IGNORE_ORPHANS='true' \
    IMAGE_TAG="$tag" \
    POSTGRES_ENV_FILE="$POSTGRES_ENV_PATH" \
    API_ENV_FILE="$API_ENV_PATH" \
    CMS_ENV_FILE="$CMS_ENV_PATH" \
    CMS_NETWORK_ALIAS="$CMS_NETWORK_ALIAS" \
    docker compose \
      --project-name "$PROJECT_NAME" \
      --env-file /dev/null \
      --file "$COMPOSE_FILE_PATH" \
      "$@"
}

container_ids() {
  local service="$1"
  local project="$2"

  docker ps \
    --no-trunc \
    --quiet \
    --filter "label=com.docker.compose.project=${project}" \
    --filter "label=com.docker.compose.service=${service}"
}

single_container_id() {
  local service="$1"
  local project="$2"
  local -a ids=()

  mapfile -t ids < <(container_ids "$service" "$project")
  [[ "${#ids[@]}" -eq 1 ]] || fail "expected one running ${service} container in ${project}, found ${#ids[@]}"
  printf '%s\n' "${ids[0]}"
}

optional_container_id() {
  local service="$1"
  local project="$2"
  local -a ids=()

  mapfile -t ids < <(container_ids "$service" "$project")
  [[ "${#ids[@]}" -le 1 ]] || fail "expected at most one running ${service} container in ${project}, found ${#ids[@]}"
  [[ "${#ids[@]}" -eq 1 ]] && printf '%s\n' "${ids[0]}"
  return 0
}

wait_healthy() {
  local container_id="$1"
  local timeout="$2"
  local state health
  local deadline=$((SECONDS + timeout))

  while ((SECONDS < deadline)); do
    read -r state health < <(
      docker inspect --format \
        '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' \
        "$container_id"
    )

    if [[ "$state" == 'running' && "$health" == 'healthy' ]]; then
      return 0
    fi
    if [[ "$state" == 'exited' || "$state" == 'dead' || "$health" == 'unhealthy' || "$health" == 'missing' ]]; then
      return 1
    fi
    sleep 2
  done

  return 1
}

revision_matches() {
  local image="$1"
  local revision="$2"

  docker image inspect "$image" >/dev/null 2>&1 \
    && [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$revision" ]]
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
    && [[ "$(single_container_id gateway "$WEB_PROJECT_NAME")" == "$PRODUCTION_GATEWAY_ID" ]] \
    && [[ "$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")" == "$PRODUCTION_TUNNEL_ID" ]]
}

protected_unchanged() {
  production_unchanged || return 1
  [[ "$(single_container_id api "$STAGING_PROJECT_NAME")" == "$STAGING_API_ID" \
    && "$(single_container_id cms "$STAGING_PROJECT_NAME")" == "$STAGING_CMS_ID" ]] || return 1
  if [[ -n "${POSTGRES_ID:-}" ]]; then
    [[ "$(single_container_id postgres "$PROJECT_NAME")" == "$POSTGRES_ID" ]] || return 1
  fi
  return 0
}

validate_environment() {
  # Compose parses quoted env files exactly as it will for the deployed services.
  # Send resolved values only to an isolated, short-lived validator; never log them.
  {
    printf '{"production":'
    compose "$TARGET_TAG" config --format json
    printf ',"staging":'
    env -i HOME='/root' PATH="$PATH" \
      IMAGE_TAG="$TARGET_TAG" \
      POSTGRES_ENV_FILE="$STAGING_POSTGRES_ENV_PATH" \
      API_ENV_FILE="$STAGING_API_ENV_PATH" \
      CMS_ENV_FILE="$STAGING_CMS_ENV_PATH" \
      CMS_NETWORK_ALIAS='cms-staging' \
      docker compose --project-name "$STAGING_PROJECT_NAME" --env-file /dev/null \
        --file "$STAGING_COMPOSE_PATH" config --format json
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

[[ "$EUID" -eq 0 ]] || fail 'this helper must run as root'
[[ $# -eq 0 ]] || fail 'this helper does not accept arguments'
IFS= read -r REQUESTED_SHA || fail 'expected one commit SHA on stdin'
[[ "$REQUESTED_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'requested revision must be a 40-character lowercase commit SHA'
if IFS= read -r _; then
  fail 'expected exactly one line on stdin'
fi
readonly REQUESTED_SHA

[[ -d "$REPO_DIR/.git" ]] || fail "repository not found at ${REPO_DIR}"
validate_root_file "$HELPER_PATH" 755
validate_root_file "$COMPOSE_FILE_PATH" 644
validate_root_file "$POSTGRES_ENV_PATH" 600
validate_root_file "$API_ENV_PATH" 600
validate_root_file "$CMS_ENV_PATH" 600
validate_root_file "$STAGING_COMPOSE_PATH" 644
validate_root_file "$STAGING_POSTGRES_ENV_PATH" 600
validate_root_file "$STAGING_API_ENV_PATH" 600
validate_root_file "$STAGING_CMS_ENV_PATH" 600
[[ -f "$DEPLOY_KEY" ]] || fail "deploy key not found at ${DEPLOY_KEY}"
[[ -f "$KNOWN_HOSTS" ]] || fail "SSH known_hosts not found at ${KNOWN_HOSTS}"
docker network inspect "$GATEWAY_NETWORK" >/dev/null

exec 9>"$LOCK_FILE"
flock -n 9 || fail 'another CMS production deployment is already running'
exec 8>"$STAGING_LOCK_FILE"
flock -n 8 || fail 'CMS staging deployment is running; retry after it settles'
exec 7>"$WEB_LOCK_FILE"
flock -n 7 || fail 'web deployment is running; retry after it settles'

PRODUCTION_WEB_ID="$(single_container_id web "$WEB_PROJECT_NAME")"
readonly PRODUCTION_WEB_ID
PRODUCTION_GATEWAY_ID="$(single_container_id gateway "$WEB_PROJECT_NAME")"
readonly PRODUCTION_GATEWAY_ID
PRODUCTION_TUNNEL_ID="$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")"
readonly PRODUCTION_TUNNEL_ID
wait_healthy "$PRODUCTION_WEB_ID" 1 || fail 'production web is not healthy before production deployment'
wait_healthy "$PRODUCTION_GATEWAY_ID" 1 || fail 'production gateway is not healthy before production deployment'

log 'fetching origin/main with the read-only deploy key'
git_as_ethapps "$REPO_DIR" fetch --force --no-tags \
  "$REPO_URL" \
  '+refs/heads/main:refs/remotes/origin/main' \
  '+refs/heads/staging:refs/remotes/origin/staging'

TARGET_SHA="$(git_as_ethapps "$REPO_DIR" rev-parse --verify 'refs/remotes/origin/main^{commit}')"
readonly TARGET_SHA
[[ "$TARGET_SHA" == "$REQUESTED_SHA" ]] \
  || fail "origin/main moved: workflow requested ${REQUESTED_SHA}, current head is ${TARGET_SHA}"
# Resolve the tested source from the actual running image, not staging HEAD:
# docs-only commits can advance that branch without deploying new artifacts.
STAGING_API_ID="$(single_container_id api "$STAGING_PROJECT_NAME")"
readonly STAGING_API_ID
STAGING_CMS_ID="$(single_container_id cms "$STAGING_PROJECT_NAME")"
readonly STAGING_CMS_ID
wait_healthy "$STAGING_API_ID" 1 || fail 'staging API is not healthy'
wait_healthy "$STAGING_CMS_ID" 1 || fail 'staging CMS is not healthy'
STAGING_API_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$STAGING_API_ID")"
readonly STAGING_API_IMAGE_ID
ARTIFACT_SHA="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$STAGING_API_IMAGE_ID")"
readonly ARTIFACT_SHA
[[ "$ARTIFACT_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'staging API image has an invalid source revision'
[[ "$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${ARTIFACT_SHA}^{commit}")" == "$ARTIFACT_SHA" ]] \
  || fail 'staging artifact source commit is unavailable'
git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$ARTIFACT_SHA" refs/remotes/origin/staging \
  || fail 'staging artifact source is not in staging history'
git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$ARTIFACT_SHA" "$TARGET_SHA" \
  || fail 'staging artifact source is not in production history'
SOURCE_TREE="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${TARGET_SHA}^{tree}")"
readonly SOURCE_TREE
ARTIFACT_TREE="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${ARTIFACT_SHA}^{tree}")"
readonly ARTIFACT_TREE
[[ "$SOURCE_TREE" == "$ARTIFACT_TREE" ]] \
  || fail 'production source tree differs from the artifact currently running in staging; deploy and test the matching source in staging first'
TARGET_TAG="$(git_as_ethapps "$REPO_DIR" rev-parse --short=12 "$ARTIFACT_SHA")"
readonly TARGET_TAG
[[ "$TARGET_TAG" =~ ^[0-9a-f]{12,40}$ ]] || fail 'Git did not produce a safe image tag'
readonly RELEASE_DIR="${RELEASE_ROOT}/${TARGET_SHA}"
readonly API_IMAGE="${API_IMAGE_NAME}:${TARGET_TAG}"
readonly MIGRATION_IMAGE="${MIGRATION_IMAGE_NAME}:${TARGET_TAG}"
readonly CMS_IMAGE="${CMS_IMAGE_NAME}:${TARGET_TAG}"

install -d -o ethapps -g ethapps -m 0750 "$RELEASE_ROOT"
if [[ -e "$RELEASE_DIR" ]]; then
  [[ -d "$RELEASE_DIR" && -f "$RELEASE_DIR/.git" ]] || fail "unsafe release path: ${RELEASE_DIR}"
  [[ "$(git_as_ethapps "$RELEASE_DIR" rev-parse --verify HEAD)" == "$TARGET_SHA" ]] \
    || fail 'existing release worktree points to the wrong commit'
  [[ -z "$(git_as_ethapps "$RELEASE_DIR" status --porcelain --untracked-files=all)" ]] \
    || fail 'existing release worktree has local changes'
else
  log "creating clean worktree for ${TARGET_SHA}"
  git_as_ethapps "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"
fi

cmp --silent "$HELPER_PATH" "${RELEASE_DIR}/deploy/deploy-cms-production.sh" \
  || fail 'installed production helper does not match the requested release'
cmp --silent "$COMPOSE_FILE_PATH" "${RELEASE_DIR}/deploy/cms.compose.yaml" \
  || fail 'installed production Compose file does not match the requested release'

compose "$TARGET_TAG" config --quiet
for image in "$API_IMAGE" "$MIGRATION_IMAGE" "$CMS_IMAGE"; do
  revision_matches "$image" "$ARTIFACT_SHA" || fail "tested staging artifact is missing or has the wrong revision: ${image}"
done
API_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$API_IMAGE")"
readonly API_IMAGE_ID
MIGRATION_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$MIGRATION_IMAGE")"
readonly MIGRATION_IMAGE_ID
CMS_IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$CMS_IMAGE")"
readonly CMS_IMAGE_ID
[[ "$(docker inspect --format '{{.Config.Image}}' "$STAGING_API_ID")" == "$API_IMAGE" \
  && "$(docker inspect --format '{{.Image}}' "$STAGING_API_ID")" == "$API_IMAGE_ID" ]] \
  || fail 'requested API artifact is not the artifact currently running in staging'
[[ "$(docker inspect --format '{{.Config.Image}}' "$STAGING_CMS_ID")" == "$CMS_IMAGE" \
  && "$(docker inspect --format '{{.Image}}' "$STAGING_CMS_ID")" == "$CMS_IMAGE_ID" ]] \
  || fail 'requested CMS artifact is not the artifact currently running in staging'
log "production source=${TARGET_SHA} staging artifact source=${ARTIFACT_SHA} tree=${SOURCE_TREE}"
log "promoting tested artifacts: api=${API_IMAGE_ID} migration=${MIGRATION_IMAGE_ID} cms=${CMS_IMAGE_ID}"
validate_environment
protected_unchanged || fail 'protected containers changed during production preflight'

OLD_API_ID="$(optional_container_id api "$PROJECT_NAME")"
readonly OLD_API_ID
OLD_CMS_ID="$(optional_container_id cms "$PROJECT_NAME")"
readonly OLD_CMS_ID
if [[ -n "$OLD_API_ID" && -z "$OLD_CMS_ID" ]] \
  || [[ -z "$OLD_API_ID" && -n "$OLD_CMS_ID" ]]; then
  fail 'production API and CMS must either both be running or both be absent'
fi

OLD_TAG=''
if [[ -n "$OLD_API_ID" ]]; then
  OLD_API_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_API_ID")"
  OLD_CMS_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_CMS_ID")"
  [[ "$OLD_API_IMAGE" == "${API_IMAGE_NAME}:"* ]] || fail "unexpected existing production API image: ${OLD_API_IMAGE}"
  [[ "$OLD_CMS_IMAGE" == "${CMS_IMAGE_NAME}:"* ]] || fail "unexpected existing production CMS image: ${OLD_CMS_IMAGE}"
  OLD_TAG="${OLD_API_IMAGE#${API_IMAGE_NAME}:}"
  [[ "${OLD_CMS_IMAGE#${CMS_IMAGE_NAME}:}" == "$OLD_TAG" ]] || fail 'existing production API and CMS tags differ'
  wait_healthy "$OLD_API_ID" 1 || fail 'existing production API is not healthy'
  wait_healthy "$OLD_CMS_ID" 1 || fail 'existing production CMS is not healthy'
  [[ "$(docker image inspect --format '{{.Id}}' "$OLD_API_IMAGE")" == "$(docker inspect --format '{{.Image}}' "$OLD_API_ID")" \
    && "$(docker image inspect --format '{{.Id}}' "$OLD_CMS_IMAGE")" == "$(docker inspect --format '{{.Image}}' "$OLD_CMS_ID")" ]] \
    || fail 'previous production artifacts must remain available for application rollback'
fi
readonly OLD_TAG

POSTGRES_ID="$(optional_container_id postgres "$PROJECT_NAME")"
if [[ -z "$POSTGRES_ID" ]]; then
  log 'bootstrapping only the production PostgreSQL service'
  compose "$TARGET_TAG" up --detach --no-build --no-deps postgres
  POSTGRES_ID="$(single_container_id postgres "$PROJECT_NAME")"
else
  [[ "$(docker inspect --format '{{.Config.Image}}' "$POSTGRES_ID")" == 'postgres:17-bookworm' ]] \
    || fail 'existing production PostgreSQL image requires a separate maintenance plan'
fi
readonly POSTGRES_ID
wait_healthy "$POSTGRES_ID" 180 || fail 'production PostgreSQL did not become healthy'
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

log 'applying committed migrations to the production database'
compose "$TARGET_TAG" run --rm --no-deps migrate
protected_unchanged || fail 'protected containers changed before the production application swap'
[[ "$(docker image inspect --format '{{.Id}}' "$API_IMAGE")" == "$API_IMAGE_ID" \
  && "$(docker image inspect --format '{{.Id}}' "$MIGRATION_IMAGE")" == "$MIGRATION_IMAGE_ID" \
  && "$(docker image inspect --format '{{.Id}}' "$CMS_IMAGE")" == "$CMS_IMAGE_ID" ]] \
  || fail 'tested artifact identity changed before the production application swap'

swap_started=false
rollback_on_exit() {
  local exit_code="$1"
  local rollback_api_id rollback_cms_id

  trap - EXIT INT TERM
  set +e

  if [[ "$swap_started" == true ]]; then
    if [[ -n "$OLD_TAG" ]]; then
      log "deployment failed; restoring production applications to ${OLD_TAG}"
      compose "$OLD_TAG" up --detach --no-build --pull never --no-deps --force-recreate api cms
      rollback_api_id="$(optional_container_id api "$PROJECT_NAME")"
      rollback_cms_id="$(optional_container_id cms "$PROJECT_NAME")"
      if [[ -n "$rollback_api_id" && -n "$rollback_cms_id" ]] \
        && wait_healthy "$rollback_api_id" 180 \
        && wait_healthy "$rollback_cms_id" 180; then
        log 'production application rollback succeeded; workflow remains failed'
      else
        log 'URGENT: production application rollback failed'
      fi
    else
      log 'first production deployment failed; removing only new production application containers'
      compose "$TARGET_TAG" stop api cms
      compose "$TARGET_TAG" rm --force api cms
    fi
  fi

  protected_unchanged || log 'URGENT: production container identity changed unexpectedly'
  exit "$exit_code"
}

trap 'rollback_on_exit $?' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

swap_started=true
log 'replacing only the production API and CMS containers'
compose "$TARGET_TAG" up --detach --no-build --pull never --no-deps --force-recreate api
API_ID="$(single_container_id api "$PROJECT_NAME")"
readonly API_ID
wait_healthy "$API_ID" 180 || fail 'production API did not become healthy'

compose "$TARGET_TAG" up --detach --no-build --pull never --no-deps --force-recreate cms
CMS_ID="$(single_container_id cms "$PROJECT_NAME")"
readonly CMS_ID
wait_healthy "$CMS_ID" 180 || fail 'production CMS did not become healthy'
protected_unchanged || fail 'production containers changed during production deployment'

install -d -o root -g root -m 0750 "$MANIFEST_ROOT"
readonly MANIFEST_PATH="${MANIFEST_ROOT}/${RELEASE_TIME}-${TARGET_SHA}.json"
printf '{"sourceSha":"%s","artifactSourceSha":"%s","sourceTree":"%s","imageTag":"%s","apiImageId":"%s","migrationImageId":"%s","cmsImageId":"%s","previousImageTag":"%s","databaseBackup":"%s"}\n' \
  "$TARGET_SHA" "$ARTIFACT_SHA" "$SOURCE_TREE" "$TARGET_TAG" "$API_IMAGE_ID" "$MIGRATION_IMAGE_ID" "$CMS_IMAGE_ID" "$OLD_TAG" "$BACKUP_PATH" \
  > "$MANIFEST_PATH"

swap_started=false
log "successfully deployed ${TARGET_SHA} using staging artifacts ${ARTIFACT_SHA}; staging, production web, gateway, and tunnel are unchanged"
log "release manifest: ${MANIFEST_PATH}"

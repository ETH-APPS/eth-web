protected_snapshot() {
  docker ps --all --no-trunc --format '{{.ID}} {{.Label "com.docker.compose.project"}}' \
    | awk -v project="$PROJECT_NAME" '$2 != project' | sort
}
routes_ok() {
  local container_id="$1" path
  for path in /api/health / /login; do
    docker exec "$container_id" node -e '
      const path = process.argv[1];
      fetch("http://127.0.0.1:3000" + path, {
        redirect: "manual", signal: AbortSignal.timeout(20000)
      }).then(async response => {
        const body = await response.text();
        const valid = response.status === 200 && (path === "/api/health"
          ? JSON.parse(body).status === "ok"
          : body.includes("<title>Segera hadir | ETH Cargo CRM</title>"));
        process.exit(valid ? 0 : 1);
      }).catch(() => process.exit(1));
    ' "$path" || return 1
  done
}
runtime_ok() {
  local aliases count alias route=false
  count="$(docker inspect --format '{{len .NetworkSettings.Networks}}' "$1")" || return 1
  [[ "$count" == 1 ]] || return 1
  aliases="$(docker inspect --format '{{with index .NetworkSettings.Networks "eth-web_default"}}{{range .Aliases}}{{println .}}{{end}}{{end}}' "$1")" || return 1
  while IFS= read -r alias; do
    [[ "$alias" != web && "$alias" != web-staging && "$alias" != cms && "$alias" != cms-staging && "$alias" != cms-production ]] || return 1
    [[ "$alias" != crm-staging || "$SCOPE" == staging ]] || return 1
    [[ "$alias" != crm-production || "$SCOPE" == production ]] || return 1
    [[ "$alias" != "$SERVICE" ]] || route=true
  done <<< "$aliases"
  [[ "$route" == true ]]
}

release_crm() {
  PROTECTED="$(protected_snapshot)"
  MANIFEST_ROOT="/var/lib/eth-crm-deploy/$SCOPE/manifests"
  prepare_worktree
  ARTIFACT_SHA="$TARGET_SHA"
  if [[ "$SCOPE" == production ]]; then
    STAGING_ID="$(single_container_id crm-staging eth-crm-staging)"
    wait_healthy "$STAGING_ID" 180 || fail 'CRM staging is not healthy'
    STAGING_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$STAGING_ID")"
    ARTIFACT_SHA="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$STAGING_IMAGE_ID")"
    artifact_tree "$ARTIFACT_SHA" >/dev/null
  fi
  readonly ARTIFACT_SHA
  TAG="$(image_tag "$ARTIFACT_SHA")"
  [[ "$TAG" =~ ^[0-9a-f]{12,40}$ ]] || fail 'invalid image tag'
  readonly TAG IMAGE="eth-crm:${TAG}"
  compose "$TAG" config --quiet

  if [[ "$SCOPE" == staging ]]; then
    if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
      build_with_capacity --target runtime --label "org.opencontainers.image.revision=${TARGET_SHA}" \
        --tag "$IMAGE" --file "$RELEASE_DIR/apps/crm/Dockerfile" "$RELEASE_DIR"
    fi
  fi
  [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE")" == "$ARTIFACT_SHA" ]] || fail 'missing artifact or revision mismatch'
  IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE")"
  [[ "$IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || fail 'invalid artifact image ID'
  readonly IMAGE_ID
  if [[ "$SCOPE" == production ]]; then
    [[ "$IMAGE_ID" == "$STAGING_IMAGE_ID" ]] && artifact_ref_matches "$STAGING_ID" "$IMAGE" "$IMAGE_ID" || fail 'staging image identity changed'
  fi
  OLD_ID="$(optional_container_id "$SERVICE" "$PROJECT_NAME")"
  [[ "$OLD_ID" != *$'\n'* ]] || fail 'multiple CRM containers'
  OLD_IMAGE=''; OLD_IMAGE_ID=''; OLD_REVISION=''
  if [[ "$RECOVERY_ENABLED" == true ]]; then
    local predecessor
    predecessor="$(recovery_predecessor)" || fail 'cannot verify previous CRM identity'
    if [[ -n "$predecessor" ]]; then
      read -r OLD_IMAGE_ID OLD_REVISION <<< "$predecessor"
    fi
  elif [[ -n "$OLD_ID" ]]; then
    wait_healthy "$OLD_ID" 180 || fail 'existing CRM is unhealthy'
    OLD_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_ID")"
    [[ "$OLD_IMAGE" =~ ^eth-crm:[0-9a-f]{12,40}$ ]] || fail 'unexpected previous image'
    OLD_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$OLD_ID")"
    [[ "$(docker image inspect --format '{{.Id}}' "$OLD_IMAGE")" == "$OLD_IMAGE_ID" ]] || fail 'rollback image unavailable'
    OLD_REVISION="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$OLD_IMAGE")"
    [[ "$OLD_REVISION" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid previous revision'
  fi
  [[ "$(protected_snapshot)" == "$PROTECTED" ]] || fail 'unrelated containers changed before swap'
  swap_started=false
  rollback() {
    local code="$1" restored
    trap - EXIT INT TERM
    set +e
    if [[ "$swap_started" == true ]]; then
      if [[ "$RECOVERY_ENABLED" == true && -n "$OLD_ID" ]]; then
        if recovery_restore && restored="$(single_container_id "$SERVICE" "$PROJECT_NAME")" &&
          wait_healthy "$restored" 180 && runtime_ok "$restored" && routes_ok "$restored" &&
          [[ "$(protected_snapshot)" == "$PROTECTED" ]] && recovery_restored; then
          log 'CRM rollback succeeded from verified snapshot; release remains failed and operator inputs were retained'
        else
          log 'URGENT: CRM configuration rollback failed'
        fi
      elif [[ -n "$OLD_IMAGE" ]]; then
        if compose "${OLD_IMAGE#eth-crm:}" up --detach --no-build --pull never --no-deps --force-recreate "$SERVICE" &&
          restored="$(single_container_id "$SERVICE" "$PROJECT_NAME")" && runtime_image_is "$restored" "$OLD_IMAGE_ID" &&
          wait_healthy "$restored" 180 && runtime_ok "$restored" && routes_ok "$restored"; then
          log 'CRM rollback succeeded; release remains failed'
        else
          log 'URGENT: CRM rollback failed'
        fi
      else
        compose "$TAG" stop "$SERVICE" && compose "$TAG" rm --force --stop "$SERVICE" && recovery_bootstrap_cleaned ||
          log 'URGENT: CRM bootstrap cleanup failed'
        log 'removed failed CRM bootstrap; unrelated services retained'
      fi
    fi
    exit "$code"
  }
  recovery_candidate_images "$IMAGE_ID"
  recovery_start
  trap 'rollback $?' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  swap_started=true
  compose "$TAG" up --detach --no-build --pull never --no-deps --force-recreate "$SERVICE"
  NEW_ID="$(optional_container_id "$SERVICE" "$PROJECT_NAME")"
  wait_healthy "$NEW_ID" 180 && runtime_ok "$NEW_ID" && routes_ok "$NEW_ID" || fail 'CRM runtime or direct probes failed'
  [[ "$(docker inspect --format '{{.Image}}' "$NEW_ID")" == "$IMAGE_ID" ]] || fail 'runtime image mismatch'
  [[ "$(protected_snapshot)" == "$PROTECTED" ]] || fail 'unrelated containers changed during swap'
  install -d -o root -g root -m 0750 "$MANIFEST_ROOT"
  manifest="$(mktemp "${MANIFEST_ROOT}/.release.XXXXXX")"
  printf '{"sourceSha":"%s","artifactSourceSha":"%s","imageId":"%s","previousImageId":"%s","previousArtifactSha":"%s"}\n' \
    "$TARGET_SHA" "$ARTIFACT_SHA" "$IMAGE_ID" "$OLD_IMAGE_ID" "$OLD_REVISION" > "$manifest"
  chmod 0644 "$manifest"
  mv -- "$manifest" "${MANIFEST_ROOT}/$(date -u +%Y%m%dT%H%M%SZ)-$$-${TARGET_SHA}.json"
  recovery_accept
  swap_started=false
  log "deployed source=${TARGET_SHA} artifact=${ARTIFACT_SHA} image=${IMAGE_ID}"
}

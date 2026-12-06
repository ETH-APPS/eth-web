#!/usr/bin/env bash
# eth-release-launcher: v1
# Scope is supplied by the root-owned launcher, never by sudo arguments.
set -Eeuo pipefail
umask 027
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" -eq 0 && "$#" -eq 0 ]] || { echo 'Root and no arguments required' >&2; exit 1; }
readonly SCOPE="${ETH_RELEASE_SCOPE:-}"
[[ "$SCOPE" == staging || "$SCOPE" == production ]] || { echo 'Invalid CRM scope' >&2; exit 1; }
unset BASH_ENV CDPATH COMPOSE_FILE COMPOSE_PROJECT_NAME DOCKER_CONTEXT DOCKER_HOST \
  ENV GIT_CONFIG_COUNT GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE IMAGE_TAG ETH_RELEASE_SCOPE
readonly REPO_DIR='/opt/eth-web'
readonly HELPER_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
readonly PROJECT="eth-crm-${SCOPE}"
readonly SERVICE="crm-${SCOPE}"
readonly COMPOSE_PATH="/etc/eth-crm/${SCOPE}/crm.compose.yaml"
readonly RELEASE_ROOT="/var/lib/eth-crm-deploy/${SCOPE}/releases"
readonly MANIFEST_ROOT="/var/lib/eth-crm-deploy/${SCOPE}/manifests"
BRANCH=staging; HOST=crm-staging.ethcargoindo.com
[[ "$SCOPE" == production ]] && { BRANCH=main; HOST=crm.ethcargoindo.com; }
readonly BRANCH HOST
log() { printf '[deploy-crm-%s] %s\n' "$SCOPE" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }
root_file() {
  [[ -f "$1" && ! -L "$1" && "$(stat -c '%U:%G %a' "$1")" == "root:root $2" ]] || fail "unsafe file: $1"
}
root_file "$HELPER_PATH" 755
root_file "$COMPOSE_PATH" 644
root_file "/etc/eth-crm/${SCOPE}/ready" 644
IFS= read -r TARGET_SHA || fail 'expected SHA on stdin'
[[ "$TARGET_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid SHA'
if IFS= read -r _; then fail 'expected exactly one input line'; fi
readonly TARGET_SHA
exec 9>"/run/lock/eth-crm-${SCOPE}-deploy.lock"
flock -n 9 || fail 'another CRM deployment is running'
exec 8>/run/lock/eth-crm-staging-promotion.lock
flock -n 8 || fail 'CRM staging/promotion is running'

build_crm_image() {
  log "building and typechecking CRM artifact ${TARGET_SHA}"
  build_with_capacity --target runtime --label "org.opencontainers.image.revision=${TARGET_SHA}" \
    --tag "$IMAGE" --file "$RELEASE_DIR/apps/crm/Dockerfile" "$RELEASE_DIR"
}

# Self-contained because launchers only admit the pinned helper and Compose.
prune_build_cache() {
  local help
  help="$(docker builder prune --help)" || return 1
  log 'limiting unused build cache to 10GB'
  if [[ "$help" == *--max-used-space* && "$help" == *--min-free-space* && "$help" == *--reserved-space* ]]; then
    docker builder prune --all --force --max-used-space 10GB \
      --min-free-space 25GB --reserved-space 0 >/dev/null
  elif [[ "$help" == *--keep-storage* ]]; then
    docker builder prune --all --force --keep-storage 10GB >/dev/null
  else
    log 'Docker CLI does not support bounded cache cleanup'
    return 1
  fi
}

build_with_capacity() {
  local docker_root directory free_kib free_inodes build_status=0 cleanup_status=0
  prune_build_cache || fail 'build cache cleanup failed; build was not started'
  docker_root="$(docker info --format '{{.DockerRootDir}}')" \
    || fail 'cannot determine Docker data directory'
  [[ -n "$docker_root" && -d "$docker_root" ]] || fail 'Docker data directory is unavailable'
  for directory in /opt/actions-runner "$docker_root" "$RELEASE_DIR"; do
    free_kib="$(df -Pk "$directory" | awk 'NR == 2 { print $4 }')" \
      || fail "cannot read free disk space at $directory"
    free_inodes="$(df -Pi "$directory" | awk 'NR == 2 { print $4 }')" \
      || fail "cannot read free inodes at $directory"
    [[ "$free_kib" =~ ^[0-9]+$ && "$free_inodes" =~ ^[0-9]+$ ]] \
      || fail "invalid filesystem capacity at $directory"
    (( free_kib >= 20 * 1024 * 1024 )) \
      || fail "insufficient disk at $directory: need 20GiB free after cache cleanup; curate old release images/worktrees or expand storage"
    (( free_inodes >= 500000 )) \
      || fail "insufficient inodes at $directory: need 500000 free before build"
  done
  docker build "$@" || build_status=$?
  prune_build_cache || cleanup_status=$?
  if (( cleanup_status != 0 )); then log 'post-build cache cleanup failed'; fi
  if (( build_status != 0 )); then return "$build_status"; fi
  (( cleanup_status == 0 )) || fail 'image built but cache maintenance failed; deployment stopped'
}

git_as_ethapps() {
  local directory="$1"; shift
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    GIT_SSH_COMMAND='ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i /home/ethapps/.ssh/eth-web-deploy -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/home/ethapps/.ssh/known_hosts' \
    git -C "$directory" "$@"
}
compose() {
  local tag="$1"; shift
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$tag" docker compose \
    --project-name "$PROJECT" --env-file /dev/null --file "$COMPOSE_PATH" "$@"
}
container() {
  docker ps --quiet --no-trunc --filter "label=com.docker.compose.project=$1" \
    --filter "label=com.docker.compose.service=$2"
}
healthy() {
  local id="$1" status deadline=$((SECONDS + 180))
  [[ -n "$id" && "$id" != *$'\n'* ]] || return 1
  while (( SECONDS < deadline )); do
    status="$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")" || return 1
    [[ "$status" == 'running healthy' ]] && return 0
    [[ "$status" == exited* || "$status" == dead* || "$status" == *unhealthy ]] && return 1
    sleep 2
  done
  return 1
}
protected_snapshot() {
  docker ps --all --no-trunc --format '{{.ID}} {{.Label "com.docker.compose.project"}}' \
    | awk -v project="$PROJECT" '$2 != project' | sort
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

docker network inspect eth-web_default >/dev/null
PROTECTED="$(protected_snapshot)"
readonly PROTECTED
refspecs=("+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}")
[[ "$SCOPE" != production ]] || refspecs+=('+refs/heads/staging:refs/remotes/origin/staging')
git_as_ethapps "$REPO_DIR" fetch --force --no-tags git@github.com:ETH-APPS/eth-web.git "${refspecs[@]}"
[[ "$(git_as_ethapps "$REPO_DIR" rev-parse --verify "refs/remotes/origin/${BRANCH}^{commit}")" == "$TARGET_SHA" ]] || fail 'branch head moved; dispatch current revision'
readonly RELEASE_DIR="${RELEASE_ROOT}/${TARGET_SHA}"
install -d -o ethapps -g ethapps -m 0750 "$RELEASE_ROOT"
if [[ -e "$RELEASE_DIR" || -L "$RELEASE_DIR" ]]; then
  [[ -d "$RELEASE_DIR" && ! -L "$RELEASE_DIR" && -f "$RELEASE_DIR/.git" ]] || fail 'unsafe release worktree'
  [[ "$(git_as_ethapps "$RELEASE_DIR" rev-parse HEAD)" == "$TARGET_SHA" ]] || fail 'release SHA mismatch'
  [[ -z "$(git_as_ethapps "$RELEASE_DIR" status --porcelain --untracked-files=all)" ]] || fail 'dirty release worktree'
else
  git_as_ethapps "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"
fi
cmp --silent "$HELPER_PATH" "$RELEASE_DIR/deploy/deploy-crm.sh" || fail 'helper differs from pinned source'
cmp --silent "$COMPOSE_PATH" "$RELEASE_DIR/deploy/crm-${SCOPE}.compose.yaml" || fail 'Compose differs from pinned source'

ARTIFACT_SHA="$TARGET_SHA"
if [[ "$SCOPE" == production ]]; then
  STAGING_ID="$(container eth-crm-staging crm-staging)"
  healthy "$STAGING_ID" || fail 'CRM staging is not healthy'
  STAGING_IMAGE_ID="$(docker inspect --format '{{.Image}}' "$STAGING_ID")"
  ARTIFACT_SHA="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$STAGING_IMAGE_ID")"
  [[ "$ARTIFACT_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid staging revision'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$ARTIFACT_SHA" refs/remotes/origin/staging || fail 'artifact is outside staging history'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$ARTIFACT_SHA" "$TARGET_SHA" || fail 'artifact is outside production history'
  artifact_tree="$(git_as_ethapps "$REPO_DIR" rev-parse "${ARTIFACT_SHA}^{tree}")"
  target_tree="$(git_as_ethapps "$REPO_DIR" rev-parse "${TARGET_SHA}^{tree}")"
  [[ "$artifact_tree" =~ ^[0-9a-f]{40}$ && "$artifact_tree" == "$target_tree" ]] || fail 'production source differs from tested staging artifact'
fi
readonly ARTIFACT_SHA
TAG="$(git_as_ethapps "$REPO_DIR" rev-parse --short=12 "$ARTIFACT_SHA")"
[[ "$TAG" =~ ^[0-9a-f]{12,40}$ ]] || fail 'invalid image tag'
readonly TAG IMAGE="eth-crm:${TAG}"
compose "$TAG" config --quiet

if [[ "$SCOPE" == staging ]]; then
  if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
    build_crm_image
  fi
fi
[[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE")" == "$ARTIFACT_SHA" ]] || fail 'missing artifact or revision mismatch'
IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE")"
[[ "$IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || fail 'invalid artifact image ID'
readonly IMAGE_ID
if [[ "$SCOPE" == production ]]; then
  [[ "$IMAGE_ID" == "$STAGING_IMAGE_ID" && "$(docker inspect --format '{{.Config.Image}}' "$STAGING_ID")" == "$IMAGE" ]] || fail 'staging image identity changed'
fi
OLD_ID="$(container "$PROJECT" "$SERVICE")"
[[ "$OLD_ID" != *$'\n'* ]] || fail 'multiple CRM containers'
OLD_IMAGE=''; OLD_IMAGE_ID=''; OLD_REVISION=''
if [[ -n "$OLD_ID" ]]; then
  healthy "$OLD_ID" || fail 'existing CRM is unhealthy'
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
    if [[ -n "$OLD_IMAGE" ]]; then
      compose "${OLD_IMAGE#eth-crm:}" up --detach --no-build --pull never --no-deps --force-recreate "$SERVICE"
      restored="$(container "$PROJECT" "$SERVICE")"
      if healthy "$restored" && runtime_ok "$restored" && routes_ok "$restored"; then
        log 'CRM rollback succeeded; release remains failed'
      else
        log 'URGENT: CRM rollback failed'
      fi
    else
      compose "$TAG" stop "$SERVICE"
      compose "$TAG" rm --force --stop "$SERVICE"
      log 'removed failed CRM bootstrap; unrelated services retained'
    fi
  fi
  exit "$code"
}
trap 'rollback $?' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
swap_started=true
compose "$TAG" up --detach --no-build --pull never --no-deps --force-recreate "$SERVICE"
NEW_ID="$(container "$PROJECT" "$SERVICE")"
healthy "$NEW_ID" && runtime_ok "$NEW_ID" && routes_ok "$NEW_ID" || fail 'CRM runtime or direct probes failed'
[[ "$(docker inspect --format '{{.Image}}' "$NEW_ID")" == "$IMAGE_ID" ]] || fail 'runtime image mismatch'
[[ "$(protected_snapshot)" == "$PROTECTED" ]] || fail 'unrelated containers changed during swap'
install -d -o root -g root -m 0750 "$MANIFEST_ROOT"
manifest="$(mktemp "${MANIFEST_ROOT}/.release.XXXXXX")"
printf '{"sourceSha":"%s","artifactSourceSha":"%s","imageId":"%s","previousImageId":"%s","previousArtifactSha":"%s"}\n' \
  "$TARGET_SHA" "$ARTIFACT_SHA" "$IMAGE_ID" "$OLD_IMAGE_ID" "$OLD_REVISION" > "$manifest"
chmod 0644 "$manifest"
mv -- "$manifest" "${MANIFEST_ROOT}/$(date -u +%Y%m%dT%H%M%SZ)-$$-${TARGET_SHA}.json"
swap_started=false
log "deployed source=${TARGET_SHA} artifact=${ARTIFACT_SHA} image=${IMAGE_ID}"

#!/usr/bin/env bash
# eth-release-launcher: v1

# Deploy an exact staging commit into an isolated web-only Compose project.
set -Eeuo pipefail
umask 027
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
unset BASH_ENV CDPATH COMPOSE_FILE COMPOSE_PROJECT_NAME DOCKER_CONTEXT DOCKER_HOST \
  ENV GIT_CONFIG_COUNT GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE IMAGE_TAG

readonly REPO_DIR='/opt/eth-web'
readonly REPO_URL='git@github.com:ETH-APPS/eth-web.git'
readonly RELEASE_ROOT='/var/lib/eth-web-staging-deploy/releases'
readonly HELPER_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
readonly COMPOSE_PATH='/etc/eth-web/staging/web.compose.yaml'
readonly DUCKING_ENV_FILE='/etc/eth-web/staging/ducking.env'
readonly PROJECT_NAME='eth-web-staging'
readonly STAGING_SERVICE='staging-web'
readonly IMAGE_NAME='eth-web-staging'
readonly DEPLOY_KEY='/home/ethapps/.ssh/eth-web-deploy'
readonly KNOWN_HOSTS='/home/ethapps/.ssh/known_hosts'

fail() { printf '[deploy-web-staging] ERROR: %s\n' "$*" >&2; exit 1; }
log() { printf '[deploy-web-staging] %s\n' "$*"; }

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
  local directory="$1"
  shift
  runuser -u ethapps -- env -i HOME='/home/ethapps' PATH='/usr/bin:/bin' \
    GIT_SSH_COMMAND="ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${KNOWN_HOSTS}" \
    git -C "$directory" "$@"
}

compose() {
  local tag="$1"
  shift
  env -i HOME='/root' PATH="$PATH" IMAGE_TAG="$tag" \
    docker compose --project-name "$PROJECT_NAME" --env-file /dev/null \
      --file "$COMPOSE_PATH" "$@"
}

container_id() {
  local project="$1" service="$2"
  docker ps --no-trunc --quiet \
    --filter "label=com.docker.compose.project=${project}" \
    --filter "label=com.docker.compose.service=${service}"
}

single_container_id() {
  local ids
  ids="$(container_id "$1" "$2")"
  [[ -n "$ids" && "$ids" != *$'\n'* ]] || fail "expected one running $2 in $1"
  printf '%s\n' "$ids"
}

wait_healthy() {
  local id="$1" deadline=$((SECONDS + 180)) status
  while ((SECONDS < deadline)); do
    status="$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$id")"
    [[ "$status" == 'running healthy' ]] && return 0
    [[ "$status" == *' unhealthy' || "$status" == *' missing' || "$status" == exited* || "$status" == dead* ]] && return 1
    sleep 2
  done
  return 1
}

safe_staging_aliases() {
  local aliases alias has_route=false
  aliases="$(docker inspect --format '{{with index .NetworkSettings.Networks "eth-web_default"}}{{range .Aliases}}{{println .}}{{end}}{{end}}' "$1")" || return 1
  while IFS= read -r alias; do
    [[ "$alias" != web ]] || return 1
    if [[ "$alias" == web-staging ]]; then has_route=true; fi
  done <<< "$aliases"
  [[ "$has_route" == true ]]
}

article_runtime_matches() {
  local container_id="$1" api_url expected_network other_network
  api_url="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$container_id" \
    | sed -n 's/^NUXT_API_BASE_URL=//p')" || return 1
  expected_network="$(docker inspect --format '{{with index .NetworkSettings.Networks "eth-cms-staging_egress"}}connected{{end}}' "$container_id")" || return 1
  other_network="$(docker inspect --format '{{with index .NetworkSettings.Networks "eth-cms-production_egress"}}connected{{end}}' "$container_id")" || return 1
  [[ "$api_url" == 'http://api:3001' && "$expected_network" == connected && -z "$other_network" ]]
}

article_routes_ok() {
  local container_id="$1" path
  for path in /api/article-homepage /artikel; do
    docker exec "$container_id" node -e '
      fetch("http://127.0.0.1:3000" + process.argv[1], {
        redirect: "manual", signal: AbortSignal.timeout(20000)
      }).then(response => process.exit(response.status === 200 ? 0 : 1))
        .catch(() => process.exit(1))
    ' "$path" || { log "article probe failed: ${path}"; return 1; }
  done
}

[[ "$EUID" -eq 0 && "$#" -eq 0 ]] || fail 'root and no arguments required'
IFS= read -r REQUESTED_SHA || fail 'expected commit SHA on stdin'
[[ "$REQUESTED_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid commit SHA'
if IFS= read -r _; then fail 'expected one line on stdin'; fi

[[ -d "$REPO_DIR/.git" && -f "$DEPLOY_KEY" && -f "$KNOWN_HOSTS" ]] || fail 'deploy prerequisites missing'
[[ -f "$COMPOSE_PATH" && ! -L "$COMPOSE_PATH" ]] || fail 'Compose file missing or unsafe'
[[ "$(stat -c '%U:%G %a' "$COMPOSE_PATH")" == 'root:root 644' ]] || fail 'Compose file must be root:root 644'
[[ -f "$DUCKING_ENV_FILE" && ! -L "$DUCKING_ENV_FILE" ]] || fail 'staging Ducking env file missing or unsafe'
[[ "$(stat -c '%U:%G %a' "$DUCKING_ENV_FILE")" == 'root:root 600' ]] || fail 'staging Ducking env file must be root:root 600'
mapfile -t ducking_env_lines < "$DUCKING_ENV_FILE"
[[ "${#ducking_env_lines[@]}" -eq 1 && "${ducking_env_lines[0]}" =~ ^NUXT_DUCKING_SIGNING_SECRET=[^[:space:]]+$ ]] \
  || fail 'staging Ducking env file must contain one nonempty signing secret entry'
unset ducking_env_lines
[[ "$(stat -c '%U:%G %a' "$HELPER_PATH")" == 'root:root 755' ]] || fail 'helper must be root:root 755'
docker network inspect eth-web_default >/dev/null
docker network inspect eth-cms-staging_egress >/dev/null \
  || fail 'staging article API network is missing; deploy CMS/API staging first'

# The production CMS helper also takes the production web lock.
exec 9>/run/lock/eth-web-deploy.lock
flock -n 9 || fail 'another web or CMS production deployment is running'
exec 8>/run/lock/eth-web-staging-deploy.lock
flock -n 8 || fail 'another web staging deployment is running'

PROD_WEB_ID="$(single_container_id eth-web web)"
TUNNEL_ID="$(single_container_id eth-web-named-tunnel cloudflared)"
wait_healthy "$PROD_WEB_ID" || fail 'production web is unhealthy'

log 'fetching origin/staging'
git_as_ethapps "$REPO_DIR" fetch --force --no-tags "$REPO_URL" \
  '+refs/heads/staging:refs/remotes/origin/staging'
TARGET_SHA="$(git_as_ethapps "$REPO_DIR" rev-parse --verify 'refs/remotes/origin/staging^{commit}')"
[[ "$TARGET_SHA" == "$REQUESTED_SHA" ]] || fail 'staging head differs from requested commit'
TARGET_TAG="$(git_as_ethapps "$REPO_DIR" rev-parse --short=12 "$TARGET_SHA")"
[[ "$TARGET_TAG" =~ ^[0-9a-f]{12,40}$ ]] || fail 'invalid image tag'
readonly TARGET_IMAGE="${IMAGE_NAME}:${TARGET_TAG}"
readonly RELEASE_DIR="${RELEASE_ROOT}/${TARGET_SHA}"

install -d -o ethapps -g ethapps -m 0750 "$RELEASE_ROOT"
if [[ -e "$RELEASE_DIR" ]]; then
  [[ -d "$RELEASE_DIR" && -f "$RELEASE_DIR/.git" ]] || fail 'unsafe release directory'
  [[ "$(git_as_ethapps "$RELEASE_DIR" rev-parse --verify HEAD)" == "$TARGET_SHA" ]] || fail 'release SHA mismatch'
  [[ -z "$(git_as_ethapps "$RELEASE_DIR" status --porcelain --untracked-files=all)" ]] || fail 'release worktree dirty'
else
  git_as_ethapps "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"
fi
cmp --silent "$HELPER_PATH" "$RELEASE_DIR/deploy/deploy-web-staging.sh" || fail 'installed helper differs from release'
cmp --silent "$COMPOSE_PATH" "$RELEASE_DIR/deploy/web-staging.compose.yaml" || fail 'installed Compose differs from release'
compose "$TARGET_TAG" config --quiet

# Include stopped legacy containers: a later restart must not reintroduce web.
LEGACY_WEB_IDS="$(docker ps --all --quiet \
  --filter "label=com.docker.compose.project=${PROJECT_NAME}" \
  --filter 'label=com.docker.compose.service=web')"
[[ -z "$LEGACY_WEB_IDS" ]] || fail 'remove legacy staging service web containers before deploy; do not reconnect them'

OLD_WEB_ID="$(container_id "$PROJECT_NAME" "$STAGING_SERVICE")"
[[ "$OLD_WEB_ID" != *$'\n'* ]] || fail 'multiple staging web containers'
OLD_IMAGE=''
if [[ -n "$OLD_WEB_ID" ]]; then
  wait_healthy "$OLD_WEB_ID" || fail 'existing staging web is unhealthy'
  OLD_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_WEB_ID")"
  [[ "$OLD_IMAGE" == "${IMAGE_NAME}:"* ]] || fail 'unexpected staging web image'
fi

if ! docker image inspect "$TARGET_IMAGE" >/dev/null 2>&1 || \
  [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$TARGET_IMAGE")" != "$TARGET_SHA" ]]; then
  log "building ${TARGET_IMAGE}"
  build_with_capacity --label "org.opencontainers.image.revision=${TARGET_SHA}" \
    --build-arg NUXT_NOINDEX=true \
    --tag "$TARGET_IMAGE" --file "$RELEASE_DIR/apps/web/Dockerfile" "$RELEASE_DIR"
fi
[[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$TARGET_IMAGE")" == "$TARGET_SHA" ]] || fail 'image revision mismatch'
[[ "$(container_id eth-web web)" == "$PROD_WEB_ID" && "$(container_id eth-web-named-tunnel cloudflared)" == "$TUNNEL_ID" ]] || fail 'production changed during build'

swap_started=false
rollback() {
  local exit_code="$1"
  local restored_id
  trap - EXIT INT TERM
  if [[ "$swap_started" == true ]]; then
    if [[ -n "$OLD_IMAGE" ]]; then
      log "restoring ${OLD_IMAGE}"
      if compose "${OLD_IMAGE#${IMAGE_NAME}:}" up --detach --no-build --no-deps "$STAGING_SERVICE"; then
        restored_id="$(container_id "$PROJECT_NAME" "$STAGING_SERVICE")"
        if [[ -n "$restored_id" ]] && safe_staging_aliases "$restored_id" && wait_healthy "$restored_id"; then
          log 'staging rollback succeeded'
        else
          log 'URGENT: staging rollback did not become healthy'
        fi
      else
        log 'URGENT: staging rollback failed'
      fi
    else
      log 'removing failed staging web bootstrap'
      compose "$TARGET_TAG" stop "$STAGING_SERVICE" || true
      compose "$TARGET_TAG" rm --force --stop "$STAGING_SERVICE" || true
    fi
  fi
  exit "$exit_code"
}
trap 'rollback $?' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

swap_started=true
compose "$TARGET_TAG" up --detach --no-build --no-deps --force-recreate "$STAGING_SERVICE"
NEW_WEB_ID="$(single_container_id "$PROJECT_NAME" "$STAGING_SERVICE")"
safe_staging_aliases "$NEW_WEB_ID" || fail 'staging tunnel aliases must include web-staging and exclude web'
wait_healthy "$NEW_WEB_ID" || fail 'staging web did not become healthy'
article_runtime_matches "$NEW_WEB_ID" || fail 'staging web article API URL or network isolation is invalid'
article_routes_ok "$NEW_WEB_ID" || fail 'staging article routes failed; the container healthcheck alone is insufficient'
[[ "$(container_id eth-web web)" == "$PROD_WEB_ID" && "$(container_id eth-web-named-tunnel cloudflared)" == "$TUNNEL_ID" ]] || fail 'production changed during staging deploy'
swap_started=false
log "deployed ${TARGET_SHA} to web staging"

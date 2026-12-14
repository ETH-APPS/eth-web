root_file() {
  [[ -f "$1" && ! -L "$1" && "$(stat -c '%U:%G %a %h' "$1")" == "root:root $2 1" ]] || fail "${3:-unsafe or missing file}: $1"
}

configure() {
  local scope="$2"
  case "$1/$scope" in
    cms/staging|cms/production)
      PROFILE=cms PROJECT_NAME="eth-cms-$scope" COMPOSE_PATH="/etc/eth-cms/$scope/cms.compose.yaml"
      POSTGRES_ENV_PATH="/etc/eth-cms/$scope/postgres.env"
      API_ENV_PATH="/etc/eth-cms/$scope/api.env" CMS_ENV_PATH="/etc/eth-cms/$scope/cms.env"
      CMS_NETWORK_ALIAS="cms-$scope" RELEASE_ROOT="/var/lib/eth-cms-deploy/$scope/releases" ;;
    web/staging)
      PROFILE=web-staging PROJECT_NAME=eth-web-staging SERVICE=staging-web IMAGE_NAME=eth-web-staging
      COMPOSE_PATH=/etc/eth-web/staging/web.compose.yaml RELEASE_ROOT=/var/lib/eth-web-staging-deploy/releases ;;
    web/production)
      PROFILE=web-production PROJECT_NAME=eth-web SERVICE=web IMAGE_NAME=eth-web-web
      COMPOSE_PATH=/etc/eth-web/web.compose.yaml RELEASE_ROOT=/var/lib/eth-web-deploy/releases ;;
    crm/staging|crm/production)
      PROFILE="crm-$scope" PROJECT_NAME="eth-crm-$scope" SERVICE="crm-$scope"
      COMPOSE_PATH="/etc/eth-crm/$scope/crm.compose.yaml" RELEASE_ROOT="/var/lib/eth-crm-deploy/$scope/releases" ;;
    *) fail 'invalid component/environment' ;;
  esac
}

compose() {
  local tag="$1"; shift
  local -a values=()
  case "$PROFILE" in
    cms) values=(POSTGRES_ENV_FILE="$POSTGRES_ENV_PATH" API_ENV_FILE="$API_ENV_PATH" CMS_ENV_FILE="$CMS_ENV_PATH" CMS_NETWORK_ALIAS="$CMS_NETWORK_ALIAS") ;;
    web-staging) values=(WEB_STAGING_ENV_FILE=/etc/eth-web/staging/ducking.env ARTICLE_NETWORK=eth-cms-staging_egress) ;;
    web-production) values=(ARTICLE_NETWORK=eth-cms-production_egress NUXT_PUBLIC_SITE_URL="${SITE_URL:?}" NUXT_DUCKING_SIGNING_SECRET="${SIGNING_SECRET:?}") ;;
    crm-staging|crm-production) ;;
    *) fail 'invalid Compose profile' ;;
  esac
  env -i HOME=/root PATH="$PATH" COMPOSE_IGNORE_ORPHANS=true IMAGE_TAG="$tag" "${values[@]}" \
    docker compose --project-name "$PROJECT_NAME" --profile "$PROFILE" --env-file /dev/null \
    --file "${COMPOSE_INPUT:-$BUNDLE/compose.yaml}" "$@"
}

verify_compose_target() {
  local dir="${1%/*}"
  while [[ "$dir" != /etc ]]; do
    [[ -d "$dir" && ! -L "$dir" && "$(stat -c '%u:%g %a' "$dir")" =~ ^0:0\ (700|750|755)$ ]] || fail "unsafe Compose directory: $dir"
    dir="${dir%/*}"
  done
  root_file "$1" 644
}

sync_compose() {
  verify_compose_target "$COMPOSE_PATH"
  # Production v1 reads the staging CMS file without profiles.
  if [[ "$PROFILE/$SCOPE" == cms/staging ]]; then
    return 0
  fi
  if ! cmp -s "$COMPOSE_PATH" "$BUNDLE/compose.yaml"; then
    local backup temp
    backup="$(mktemp "${BUNDLE%/*}/compose-before-${component}.XXXXXXXX")"
    cp -p -- "$COMPOSE_PATH" "$backup"
    temp="$(mktemp "${COMPOSE_PATH%/*}/.release-compose.XXXXXXXX")"
    install -o root -g root -m 0644 "$BUNDLE/compose.yaml" "$temp"
    mv -fT -- "$temp" "$COMPOSE_PATH"
    log "synchronized Compose; previous config: $backup"
  fi
  COMPOSE_INPUT="$COMPOSE_PATH"
}

mark_success() {
  local dir="$STATE_ROOT/$1-$SCOPE" temp
  if [[ ! -e "$dir" && ! -L "$dir" ]]; then install -d -o root -g root -m 0750 "$dir"; fi
  [[ -d "$dir" && ! -L "$dir" && "$(stat -c '%u:%g %a' "$dir")" == '0:0 750' ]] || fail "unsafe marker directory: $dir"
  temp="$(mktemp "$dir/.success.XXXXXXXX")"
  printf '%s\n' "$TARGET_SHA" > "$temp"
  mv -fT -- "$temp" "$dir/last-successful-sha"
}

prepare_worktree() {
  RELEASE_DIR="$RELEASE_ROOT/$TARGET_SHA"
  [[ ! -L "$RELEASE_ROOT" && ! -L "$RELEASE_DIR" ]] || fail 'unsafe release worktree'
  install -d -o ethapps -g ethapps -m 0750 "$RELEASE_ROOT"
  if [[ ! -e "$RELEASE_DIR" ]]; then
    git_as_ethapps "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"
  fi
  [[ -d "$RELEASE_DIR" && -f "$RELEASE_DIR/.git" && ! -L "$RELEASE_DIR/.git" ]] || fail 'unsafe release worktree'
  [[ "$(git_as_ethapps "$RELEASE_DIR" rev-parse --verify HEAD)" == "$TARGET_SHA" ]] || fail 'release worktree SHA mismatch'
  local status
  status="$(git_as_ethapps "$RELEASE_DIR" status --porcelain --untracked-files=all)"
  [[ -z "$status" ]] || fail 'release worktree dirty'
}

artifact_tree() {
  local sha="$1" target_tree tree
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid staging artifact revision'
  [[ "$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${sha}^{commit}")" == "$sha" ]] || fail 'staging artifact source commit is unavailable'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$sha" refs/remotes/origin/staging || fail 'artifact is outside staging history'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$sha" "$TARGET_SHA" || fail 'artifact is outside production history'
  target_tree="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${TARGET_SHA}^{tree}")"
  tree="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${sha}^{tree}")"
  [[ "$tree" =~ ^[0-9a-f]{40}$ && "$tree" == "$target_tree" ]] || fail 'production source tree differs from tested staging artifact'
  printf '%s\n' "$tree"
}

image_tag() {
  local tag
  tag="$(git_as_ethapps "$REPO_DIR" rev-parse --short=12 "$1")"
  [[ "$tag" =~ ^[0-9a-f]{12,40}$ ]] || fail 'invalid image tag'
  printf '%s\n' "$tag"
}

image_id() {
  local id
  id="$(docker image inspect --format '{{.Id}}' "$1")"
  [[ "$id" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "invalid image ID: $1"
  printf '%s\n' "$id"
}

runtime_image_is() { [[ "$(docker inspect --format '{{.Image}}' "$1")" == "$2" ]]; }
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
  local workdir="$1"
  shift

  runuser -u ethapps -- env -i \
    HOME='/home/ethapps' \
    PATH='/usr/bin:/bin' \
    GIT_SSH_COMMAND="ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${KNOWN_HOSTS}" \
    git -C "$workdir" "$@"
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

  local output
  output="$(container_ids "$service" "$project")" || return $?
  [[ -z "$output" ]] || mapfile -t ids <<< "$output"
  [[ "${#ids[@]}" -eq 1 ]] || fail "expected one running ${service} container in ${project}, found ${#ids[@]}"
  printf '%s\n' "${ids[0]}"
}

optional_container_id() {
  local service="$1"
  local project="$2"
  local -a ids=()

  local output
  output="$(container_ids "$service" "$project")" || return $?
  [[ -z "$output" ]] || mapfile -t ids <<< "$output"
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

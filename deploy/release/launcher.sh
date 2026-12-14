#!/usr/bin/env bash
# Stable root-owned entry point installed under fixed deployment sudo paths.
# Release helpers and Compose files are versioned payloads, never this launcher.
set -Eeuo pipefail
IFS=$' \t\n'
umask 027
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
unset BASH_ENV CDPATH ENV GIT_CONFIG_COUNT GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE

readonly REPO_DIR='/opt/eth-web'
readonly REPO_URL='git@github.com:ETH-APPS/eth-web.git'
readonly STATE_ROOT='/var/lib/eth-release'
log() { printf '[eth-release] %s\n' "$*"; }
fail() { printf '[eth-release] ERROR: %s\n' "$*" >&2; exit 1; }
root_file() {
  [[ -f "$1" && ! -L "$1" ]] || fail "missing or unsafe root file: $1"
  [[ "$(stat -c '%U:%G %a %h' "$1")" == "root:root $2 1" ]] || fail "wrong owner/mode/link count: $1"
}
safe_dir() {
  [[ -d "$1" && ! -L "$1" && "$(stat -c '%u:%g %a' "$1")" =~ ^0:0\ (700|750|755)$ ]] || fail "unsafe directory: $1"
}
git_read() {
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    GIT_SSH_COMMAND='ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i /home/ethapps/.ssh/eth-web-deploy -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/home/ethapps/.ssh/known_hosts' \
    git -C "$REPO_DIR" "$@"
}

[[ "$EUID" -eq 0 && "$#" -eq 0 ]] || fail 'root and no arguments required'
case "$0" in
  /usr/local/sbin/deploy-eth-cms-staging)
    scope=staging; app=cms; source_helper=deploy-cms-staging.sh ;;
  /usr/local/sbin/deploy-eth-web-staging)
    scope=staging; app=web; source_helper=deploy-web-staging.sh ;;
  /usr/local/sbin/deploy-eth-cms-production)
    scope=production; app=cms; source_helper=deploy-cms-production.sh ;;
  /usr/local/sbin/deploy-eth-web)
    scope=production; app=web; source_helper=deploy-web.sh ;;
  /usr/local/sbin/deploy-eth-crm-staging)
    scope=staging; app=crm; source_helper=deploy-crm.sh ;;
  /usr/local/sbin/deploy-eth-crm-production)
    scope=production; app=crm; source_helper=deploy-crm.sh ;;
  /usr/local/sbin/deploy-eth-staging)
    scope=staging; app=stack; source_helper='' ;;
  /usr/local/sbin/deploy-eth-production)
    scope=production; app=stack; source_helper='' ;;
  *) fail 'launcher must run from an installed deployment entry point' ;;
esac
readonly scope app source_helper
for directory in /usr /usr/local /usr/local/sbin /var /var/lib; do safe_dir "$directory"; done
root_file "$0" 755
IFS= read -r requested_sha || fail 'expected commit SHA on stdin'
[[ "$requested_sha" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid commit SHA'
if IFS= read -r extra || [[ -n "$extra" ]]; then fail 'expected exactly one input line'; fi
readonly requested_sha
branch=staging
[[ "$scope" == production ]] && branch=main
readonly branch
source_compose=cms.compose.yaml
compose_path="/etc/eth-cms/${scope}/cms.compose.yaml"
if [[ "$app" == web ]]; then
  if [[ "$scope" == staging ]]; then
    source_compose=web-staging.compose.yaml
    compose_path=/etc/eth-web/staging/web.compose.yaml
  else
    source_compose=web.compose.yaml
    compose_path=/etc/eth-web/web.compose.yaml
  fi
fi
if [[ "$app" == crm ]]; then
  source_compose="crm-${scope}.compose.yaml"
  compose_path="/etc/eth-crm/${scope}/crm.compose.yaml"
fi
readonly source_compose compose_path
[[ -d "$REPO_DIR/.git" ]] || fail 'deployment repository is missing'

# The descriptor is inherited by the payload while its existing locks use 7–9.
# All managed entry points share this lock, so payload/config synchronization and
# execution cannot overlap with another managed deployment.
readonly lock_wait_seconds=600
exec 10>>/run/lock/eth-release-deploy.lock
if flock -n -E 75 10; then
  :
elif [[ "$?" -eq 75 ]]; then
  log "waiting for global lock (up to ${lock_wait_seconds}s)"
  if flock -w "$lock_wait_seconds" -E 75 10; then
    :
  elif [[ "$?" -eq 75 ]]; then
    fail "global lock timeout after ${lock_wait_seconds}s"
  else
    fail 'could not acquire global lock'
  fi
else
  fail 'could not acquire global lock'
fi
log "acquired global lock for ${app}/${scope}"
log "fetching ${branch} for ${app}/${scope} requested=${requested_sha}"
refspecs=("+refs/heads/${branch}:refs/remotes/origin/${branch}")
git_read fetch --force --no-tags "$REPO_URL" "${refspecs[@]}"
head_sha="$(git_read rev-parse --verify "refs/remotes/origin/${branch}^{commit}")"
[[ "$head_sha" == "$requested_sha" ]] || fail 'branch head moved; dispatch the current release revision'

safe_state_dir() {
  if [[ ! -e "$1" && ! -L "$1" ]]; then install -d -o root -g root -m "$2" "$1"; fi
  [[ -d "$1" && ! -L "$1" && "$(stat -c '%u:%g %a' "$1")" == "0:0 ${2#0}" ]] || fail "unsafe state directory: $1"
}

# Read Git tree modes too: git show alone would treat a symlink as a blob.
extract() {
  local record
  record="$(git_read ls-tree "$requested_sha" -- "$1")" || return $?
  [[ "$record" =~ ^100(644|755)\ blob\ [0-9a-f]{40}$'\t' ]] || fail "missing or unsafe pinned source: $1"
  git_read show "${requested_sha}:$1" > "$2"
  chmod "$3" "$2"
}

protocol_path=deploy/release/protocol
protocol_record="$(git_read ls-tree "$requested_sha" -- "$protocol_path")"
if [[ -n "$protocol_record" ]]; then
  protocol="$(git_read show "${requested_sha}:${protocol_path}")"
  [[ "$protocol_record" =~ ^100644\ blob\ [0-9a-f]{40}$'\t' && "$protocol" == eth-release-v2 ]] || fail 'unknown release protocol'
  safe_state_dir "$STATE_ROOT" 0750
  target_root="$STATE_ROOT/stack-$scope"
  safe_state_dir "$target_root" 0750
  bundle="$target_root/v2-$requested_sha"
  candidate="$(mktemp -d "$target_root/.candidate.XXXXXXXX")"
  trap 'rm -rf -- "$candidate"' EXIT
  declare -A sources=(
    [protocol]=deploy/release/protocol [helper.sh]=deploy/release/deploy-stack.sh
    [compose.yaml]=deploy/compose/apps.compose.yaml [common.sh]=deploy/release/lib/common.sh
    [cms.sh]=deploy/release/lib/cms.sh [web.sh]=deploy/release/lib/web.sh [crm.sh]=deploy/release/lib/crm.sh
  )
  for name in "${!sources[@]}"; do
    mode=0644; [[ "$name" != helper.sh ]] || mode=0755
    extract "${sources[$name]}" "$candidate/$name" "$mode"
    if [[ "$name" == *.sh ]]; then bash -n "$candidate/$name"; fi
  done
  cmp -s "$candidate/protocol" <(printf 'eth-release-v2\n') || fail 'invalid protocol marker bytes'
  grep -qx '# eth-release-launcher: v2' "$candidate/helper.sh" || fail 'invalid v2 helper protocol'
  (cd "$candidate" && sha256sum -- protocol helper.sh compose.yaml common.sh cms.sh web.sh crm.sh > SHA256SUMS)
  chmod 0644 "$candidate/SHA256SUMS"
  if [[ -e "$bundle" || -L "$bundle" ]]; then
    safe_state_dir "$bundle" 0700
    shopt -s dotglob nullglob
    entries=("$bundle"/*)
    [[ ${#entries[@]} == 8 ]] || fail 'unexpected entries in pinned bundle'
    for name in "${!sources[@]}" SHA256SUMS; do
      mode=644; [[ "$name" != helper.sh ]] || mode=755
      root_file "$bundle/$name" "$mode"
      cmp -s "$candidate/$name" "$bundle/$name" || fail "existing v2 bundle differs: $name"
    done
  else
    mv -T -- "$candidate" "$bundle"
  fi
  if [[ "$scope" == production && "$app" != web ]]; then
    git_read fetch --force --no-tags "$REPO_URL" '+refs/heads/staging:refs/remotes/origin/staging'
  fi
  log "running v2 $app/$scope from immutable release $requested_sha"
  printf '%s\n' "$requested_sha" | env -i HOME=/root PATH="$PATH" ETH_RELEASE_SCOPE="$scope" ETH_RELEASE_TARGET="$app" \
    /bin/bash "$bundle/helper.sh"
  exit 0
fi

[[ "$app" != stack ]] || fail 'stack entry requires release protocol v2'
root_file "$compose_path" 644
safe_state_dir "$STATE_ROOT" 0750
target_root="${STATE_ROOT}/${app}-${scope}"
safe_state_dir "$target_root" 0750
bundle="${target_root}/${requested_sha}"
candidate="$(mktemp -d "${target_root}/.candidate.XXXXXX")"
compose_temp=''
cleanup() { rm -rf -- "$candidate"; [[ -z "$compose_temp" ]] || rm -f -- "$compose_temp"; }
trap cleanup EXIT

# Read only the fixed allowlist as the unprivileged deploy user. No checkout,
# reset, arbitrary archive extraction, secret files, Caddy, or sudoers changes.
extract "deploy/${source_helper}" "${candidate}/helper.sh" 0755
extract "deploy/${source_compose}" "${candidate}/compose.yaml" 0644
grep -qx '# eth-release-launcher: v1' "${candidate}/helper.sh" \
  || fail 'release does not support launcher protocol v1'
bash -n "${candidate}/helper.sh"
chmod 0755 "${candidate}/helper.sh"
chmod 0644 "${candidate}/compose.yaml"

if [[ "$app" == cms ]]; then
  for name in postgres api cms; do root_file "/etc/eth-cms/${scope}/${name}.env" 600; done
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$requested_sha" \
    POSTGRES_ENV_FILE="/etc/eth-cms/${scope}/postgres.env" \
    API_ENV_FILE="/etc/eth-cms/${scope}/api.env" \
    CMS_ENV_FILE="/etc/eth-cms/${scope}/cms.env" CMS_NETWORK_ALIAS="cms-${scope}" \
    docker compose --project-name "eth-cms-${scope}" --env-file /dev/null \
      --file "${candidate}/compose.yaml" config --quiet
elif [[ "$app" == crm ]]; then
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$requested_sha" \
    docker compose --project-name "eth-crm-${scope}" --env-file /dev/null \
      --file "${candidate}/compose.yaml" config --quiet
elif [[ "$scope" == staging ]]; then
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$requested_sha" \
    docker compose --project-name eth-web-staging --env-file /dev/null \
      --file "${candidate}/compose.yaml" config --quiet
else
  root_file /etc/eth-web/ducking-signing-secret 600
  [[ -f /etc/eth-web/site-url && ! -L /etc/eth-web/site-url ]] || fail 'site URL file missing or unsafe'
  [[ "$(stat -c '%U:%G %a' /etc/eth-web/site-url)" =~ ^root:root\ (600|644)$ ]] || fail 'unsafe site URL file permissions'
  mapfile -t site_lines < /etc/eth-web/site-url
  mapfile -t secret_lines < /etc/eth-web/ducking-signing-secret
  [[ "${#site_lines[@]}" -eq 1 && -n "${site_lines[0]}" && "${#secret_lines[@]}" -eq 1 && -n "${secret_lines[0]}" ]] || fail 'invalid production web runtime files'
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$requested_sha" \
    NUXT_PUBLIC_SITE_URL="${site_lines[0]}" NUXT_DUCKING_SIGNING_SECRET="${secret_lines[0]}" \
    docker compose --project-name eth-web --env-file /dev/null \
      --file "${candidate}/compose.yaml" config --quiet
  unset site_lines secret_lines
fi

if [[ -e "$bundle" || -L "$bundle" ]]; then
  safe_state_dir "$bundle" 0700
  root_file "${bundle}/helper.sh" 755
  root_file "${bundle}/compose.yaml" 644
  cmp --silent "${candidate}/helper.sh" "${bundle}/helper.sh" \
    && cmp --silent "${candidate}/compose.yaml" "${bundle}/compose.yaml" \
    || fail 'existing release bundle differs from pinned source'
else
  mv -- "$candidate" "$bundle"
fi

if ! cmp --silent "$compose_path" "${bundle}/compose.yaml"; then
  backup="${target_root}/compose-before-$(date -u +%Y%m%dT%H%M%SZ)-$$.yaml"
  cp -p -- "$compose_path" "$backup"
  compose_temp="$(mktemp "$(dirname "$compose_path")/.release-compose.XXXXXX")"
  install -o root -g root -m 0644 "${bundle}/compose.yaml" "$compose_temp"
  mv -f -- "$compose_temp" "$compose_path"
  log "synchronized Compose from ${requested_sha}; backup=${backup}"
fi
log "running ${source_helper} from immutable release ${requested_sha}"
if printf '%s\n' "$requested_sha" | env -i HOME=/root PATH="$PATH" ETH_RELEASE_SCOPE="$scope" \
  /bin/bash "${bundle}/helper.sh"; then
  marker="$(mktemp "${target_root}/.success.XXXXXXXX")"
  printf '%s\n' "$requested_sha" > "$marker"
  mv -fT -- "$marker" "${target_root}/last-successful-sha"
  log "completed ${app}/${scope} ${requested_sha}"
else
  code=$?
  log 'release failed; application rollback is handled by the payload; validated Compose and its backup are retained'
  exit "$code"
fi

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
  [[ "$(stat -c '%U:%G %a' "$1")" == "root:root $2" ]] || fail "wrong owner/mode: $1"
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
  *) fail 'launcher must run from an installed deployment entry point' ;;
esac
readonly scope app source_helper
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
root_file "$compose_path" 644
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
git_read fetch --force --no-tags "$REPO_URL" \
  "+refs/heads/${branch}:refs/remotes/origin/${branch}"
head_sha="$(git_read rev-parse --verify "refs/remotes/origin/${branch}^{commit}")"
[[ "$head_sha" == "$requested_sha" ]] || fail 'branch head moved; dispatch the current release revision'

install -d -o root -g root -m 0750 "$STATE_ROOT"
target_root="${STATE_ROOT}/${app}-${scope}"
[[ ! -L "$ target_root" ]] || fail 'unsafe release directory'
install -d -o root -g root -m 0750 "$target_root"
bundle="${target_root}/${requested_sha}"
candidate="$(mktemp -d "${target_root}/.candidate.XXXXXX")"
compose_temp=''
cleanup() { rm -rf -- "$candidate"; [[ -z "$compose_temp" ]] || rm -f -- "$compose_temp"; }
trap cleanup EXIT

# Read only the fixed allowlist as the unprivileged deploy user. No checkout,
# reset, arbitrary archive extraction, secret files, Caddy, or sudoers changes.
git_read show "${requested_sha}:deploy/${source_helper}" > "${candidate}/helper.sh"
git_read show "${requested_sha}:deploy/${source_compose}" > "${candidate}/compose.yaml"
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
  [[ -d "$bundle" && ! -L "$bundle" ]] || fail 'unsafe existing release bundle'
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
  printf '%s\n' "$requested_sha" > "${target_root}/last-successful-sha"
  log "completed ${app}/${scope} ${requested_sha}"
else
  code=$?
  log 'release failed; application rollback is handled by the payload; validated Compose and its backup are retained'
  exit "$code"
fi

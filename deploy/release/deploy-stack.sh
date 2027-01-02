#!/usr/bin/env bash
# eth-release-launcher: v2
set -Eeuo pipefail
umask 027
IFS=$' \t\n'
export HOME=/root PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
unset BASH_ENV CDPATH ENV DOCKER_HOST DOCKER_CONTEXT DOCKER_CONFIG COMPOSE_FILE COMPOSE_PROJECT_NAME

log() { printf '[deploy-%s/%s] %s\n' "$SCOPE" "${component:-stack}" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }
readonly SCOPE="${ETH_RELEASE_SCOPE:-}" ENTRY="${ETH_RELEASE_TARGET:-}"
[[ "$EUID" == 0 && "$#" == 0 ]] || fail 'root and no arguments required'
case "$SCOPE" in staging) branch=staging ;; production) branch=main ;; *) fail 'invalid release environment' ;; esac
case "$ENTRY" in stack) components=(cms web crm) ;; cms|web|crm) components=("$ENTRY") ;; *) fail 'invalid release target' ;; esac
IFS= read -r TARGET_SHA || fail 'expected SHA on stdin'
[[ "$TARGET_SHA" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid release SHA'
if IFS= read -r extra || [[ -n "$extra" ]]; then fail 'expected exactly one input line'; fi
readonly TARGET_SHA REPO_DIR=/opt/eth-web STATE_ROOT=/var/lib/eth-release
readonly BUNDLE="${STATE_ROOT}/stack-${SCOPE}/v2-${TARGET_SHA}"
[[ "$0" == "$BUNDLE/helper.sh" ]] || fail 'helper must run from the pinned environment bundle'
[[ /proc/$$/fd/10 -ef /run/lock/eth-release-deploy.lock ]] || fail 'expected inherited global release lock'
readonly DEPLOY_KEY=/home/ethapps/.ssh/eth-web-deploy KNOWN_HOSTS=/home/ethapps/.ssh/known_hosts
readonly GATEWAY_NETWORK=eth-web_default WEB_PROJECT_NAME=eth-web TUNNEL_PROJECT_NAME=eth-web-named-tunnel
source "$BUNDLE/common.sh"
source "$BUNDLE/cms.sh"
source "$BUNDLE/web.sh"
source "$BUNDLE/crm.sh"

# Hold legacy locks too, without taking the inherited global lock again.
for component in "${components[@]}"; do
  case "$component/$SCOPE" in
    cms/staging) locks+=(eth-cms-staging-deploy) ;;
    cms/production) locks+=(eth-cms-production-deploy eth-cms-staging-deploy eth-web-deploy) ;;
    web/staging) locks+=(eth-web-deploy eth-web-staging-deploy) ;;
    web/production) locks+=(eth-web-deploy) ;;
    crm/*) locks+=("eth-crm-${SCOPE}-deploy" eth-crm-staging-promotion) ;;
  esac
done
declare -A held=()
for name in "${locks[@]}"; do
  [[ ! ${held[$name]+yes} ]] || continue
  exec {fd}>>"/run/lock/$name.lock"
  flock -n "$fd" || fail "legacy deployment lock unavailable: $name"
  held[$name]=1
done
unset component
[[ "$(git_as_ethapps "$REPO_DIR" rev-parse --verify "refs/remotes/origin/${branch}^{commit}")" == "$TARGET_SHA" ]] || fail 'branch head moved'
recovery_init
docker network inspect "$GATEWAY_NETWORK" >/dev/null
for component in "${components[@]}"; do
  configure "$component" "$SCOPE"
  case "$component" in
    cms) for file in "$POSTGRES_ENV_PATH" "$API_ENV_PATH" "$CMS_ENV_PATH"; do root_file "$file" 600; done ;;
    web) web_environment ;;
    crm) root_file "/etc/eth-crm/${SCOPE}/ready" 644 "CRM ${SCOPE} provisioning incomplete (readiness marker)"
      crm_preflight ;;
  esac
  verify_compose_target "$COMPOSE_PATH"
  if [[ "$RECOVERY_ENABLED" == true ]]; then recovery_prepare; else compose "$TARGET_SHA" config --quiet; fi
done

completed=()
for component in "${components[@]}"; do
  # Do not use an if/|| around the subshell: that disables errexit inside it.
  trap 'code=$?; if ((code)); then log "release failed (exit=$code); completed: ${completed[*]:-none}; no stack rollback"; fi' EXIT
  (
    trap - EXIT
    configure "$component" "$SCOPE"
    recovery_guard
    sync_compose
    "release_$component"
  )
  completed+=("$component")
  mark_success "$component"
done
unset component
[[ "$ENTRY" != stack ]] || mark_success stack
log "completed ${completed[*]} for $TARGET_SHA"
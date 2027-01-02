#!/usr/bin/env bash
# Operator provisioning only; never invoked through runner sudoers.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" -eq 0 && "$#" -eq 1 && "$1" =~ ^[0-9a-f]{40}$ ]] \
  || { echo 'Usage as root: crm.sh REVIEWED_SHA' >&2; exit 1; }
readonly revision="$1"
exec 10>/run/lock/eth-release-deploy.lock
flock -n 10 || { echo 'Managed release/maintenance running' >&2; exit 1; }
exec 9>/run/lock/eth-crm-staging-deploy.lock
flock -n 9 || exit 1
exec 8>/run/lock/eth-crm-production-deploy.lock
flock -n 8 || exit 1
candidate="$(mktemp -d /tmp/eth-crm-install.XXXXXX)"
changed=false
targets=(/usr/local/sbin/deploy-eth-crm-staging /usr/local/sbin/deploy-eth-crm-production
  /etc/eth-crm/staging/crm.compose.yaml /etc/eth-crm/production/crm.compose.yaml
  /etc/sudoers.d/github-runner-deploy-eth-crm)
cleanup() {
  local code=$? index restore
  trap - EXIT
  if [[ "$code" -ne 0 && "$changed" == true ]]; then
    for index in "${!targets[@]}"; do
      if [[ -f "$backup/$index" ]]; then
        restore="$(mktemp "${targets[$index]}.restore.XXXXXX")"
        cp -p -- "$backup/$index" "$restore"
        mv -f -- "$restore" "${targets[$index]}"
      else
        rm -f -- "${targets[$index]}"
      fi
    done
    echo 'CRM installation failed; prior CRM files restored' >&2
  fi
  rm -rf -- "$candidate"
  exit "$code"
}
trap cleanup EXIT
for scope in staging production; do
  [[ ! -e "/etc/eth-crm/$scope/ready" && ! -L "/etc/eth-crm/$scope/ready" ]] \
    || { echo 'Disable/review CRM readiness before provisioning' >&2; exit 1; }
done
for name in release-launcher.sh crm-staging.compose.yaml crm-production.compose.yaml \
  github-runner-crm.sudoers storage-lifecycle.py; do
  source_path="systemd/$name"
  case "$name" in
    release-launcher.sh) source_path=release/launcher.sh ;;
    crm-staging.compose.yaml) source_path=compose/apps.compose.yaml ;;
    crm-production.compose.yaml) source_path=compose/apps.compose.yaml ;;
    github-runner-crm.sudoers) source_path=sudoers/github-runner-crm.sudoers ;;
    storage-lifecycle.py) source_path=ops/storage/lifecycle.py ;;
  esac
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    git -C /opt/eth-web show "${revision}:deploy/${source_path}" > "$candidate/$name"
done
cmp --silent /usr/local/lib/eth-release/storage-lifecycle.py "$candidate/storage-lifecycle.py" \
  || { echo 'Install/review the matching storage lifecycle update first; CRM retention must be ready' >&2; exit 1; }
bash -n "$candidate/release-launcher.sh"
visudo -cf "$candidate/github-runner-crm.sudoers"
for scope in staging production; do
  [[ ! -L /etc/eth-crm && ! -L "/etc/eth-crm/$scope" ]] || exit 1
  install -d -o root -g root -m 0755 "/etc/eth-crm/$scope"
  env -i HOME=/root PATH="$PATH" IMAGE_TAG="$revision" docker compose \
    --profile "crm-$scope" --project-name "eth-crm-$scope" --env-file /dev/null \
    --file "$candidate/crm-$scope.compose.yaml" config --no-env-resolution --quiet
done
backup="/var/lib/eth-release/crm-bootstrap-backups/$(date -u +%Y%m%dT%H%M%SZ)-$$"
install -d -o root -g root -m 0700 "$backup"
for index in "${!targets[@]}"; do
  target="${targets[$index]}"
  [[ ! -L "$target" ]] || { echo 'Unsafe CRM target' >&2; exit 1; }
  if [[ -e "$target" ]]; then
    [[ -f "$target" && "$(stat -c %U:%G "$target")" == root:root ]] || exit 1
    cp -p -- "$target" "$backup/$index"
  fi
done
sources=(release-launcher.sh release-launcher.sh crm-staging.compose.yaml crm-production.compose.yaml github-runner-crm.sudoers)
modes=(0755 0755 0644 0644 0440)
changed=true
for index in "${!targets[@]}"; do
  temporary="$(mktemp "${targets[$index]}.install.XXXXXX")"
  install -o root -g root -m "${modes[$index]}" "$candidate/${sources[$index]}" "$temporary"
  mv -f -- "$temporary" "${targets[$index]}"
done
changed=false
printf 'CRM launchers/Compose/sudoers installed. Backup: %s\n' "$backup"
printf 'No containers, readiness markers, Caddy routes, DNS, or database were changed.\n'

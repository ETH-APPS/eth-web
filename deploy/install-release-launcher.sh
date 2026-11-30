#!/usr/bin/env bash
# One-time operator bootstrap, not callable through the runner's sudoers.
# Supply the reviewed launcher source SHA as the only argument.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" -eq 0 && "$#" -eq 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || { echo 'Usage as root: install-release-launcher.sh REVIEWED_SHA' >&2; exit 1; }
readonly revision="$1"
readonly backup_root='/var/lib/eth-release/bootstrap-backups'
readonly -a targets=(deploy-eth-cms-staging deploy-eth-web-staging deploy-eth-cms-production deploy-eth-web)

# Drain managed and legacy deploy entry points before replacing any of them.
exec 10>/run/lock/eth-release-deploy.lock
flock -n 10 || { echo 'Managed release running' >&2; exit 1; }
exec 9>/run/lock/eth-cms-production-deploy.lock
flock -n 9 || { echo 'CMS production deployment running' >&2; exit 1; }
exec 8>/run/lock/eth-cms-staging-deploy.lock
flock -n 8 || { echo 'CMS staging deployment running' >&2; exit 1; }
exec 7>/run/lock/eth-web-deploy.lock
flock -n 7 || { echo 'Web deployment running' >&2; exit 1; }
exec 6>/run/lock/eth-web-staging-deploy.lock
flock -n 6 || { echo 'Web staging deployment running' >&2; exit 1; }

install -d -o root -g root -m 0700 "$backup_root"
backup="${backup_root}/$(date -u +%Y%m%dT%H%M%SZ)-$$"
install -d -o root -g root -m 0700 "$backup"
candidate="$(mktemp /usr/local/sbin/.eth-release-launcher.XXXXXX)"
changed=false
cleanup() {
  code=$?
  trap - EXIT
  if [[ "$code" -ne 0 && "$changed" == true ]]; then
    for name in "${targets[@]}"; do
      restore="$(mktemp /usr/local/sbin/.eth-release-restore.XXXXXX)"
      cp -p -- "${backup}/${name}" "$restore"
      mv -f -- "$restore" "/usr/local/sbin/${name}"
    done
    echo 'Bootstrap failed; previous entry points restored' >&2
  fi
  rm -f -- "$candidate"
  exit "$code"
}
trap cleanup EXIT
runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
  git -C /opt/eth-web show "${revision}:deploy/release-launcher.sh" > "$candidate"
bash -n "$candidate"
chown root:root "$candidate"
chmod 0755 "$candidate"
for name in "${targets[@]}"; do
  path="/usr/local/sbin/${name}"
  [[ -f "$path" && ! -L "$path" && "$(stat -c '%U:%G %a' "$path")" == 'root:root 755' ]] \
    || { echo "Unsafe existing entry point: ${path}" >&2; exit 1; }
  cp -p -- "$path" "${backup}/${name}"
done
changed=true
for name in "${targets[@]}"; do
  replacement="$(mktemp /usr/local/sbin/.eth-release-install.XXXXXX)"
  install -o root -g root -m 0755 "$candidate" "$replacement"
  mv -f -- "$replacement" "/usr/local/sbin/${name}"
  cmp --silent "$candidate" "/usr/local/sbin/${name}"
  sha256sum "/usr/local/sbin/${name}"
  stat -c '%U:%G %a %n' "/usr/local/sbin/${name}"
done
changed=false
printf 'Launcher installed for all four entry points. Backup: %s\n' "$backup"
printf 'No application deployment was run. Next: merge the launcher-compatible release workflows.\n'

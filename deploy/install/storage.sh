#!/usr/bin/env bash
# One-time maintenance installation from a reviewed, locally fetched commit.
# Operator only. No deletion and no application deployment during installation.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" -eq 0 && "$#" -eq 1 && "$1" =~ ^[0-9a-f]{40}$ ]] \
  || { echo 'Usage as root: storage.sh REVIEWED_SHA' >&2; exit 1; }
readonly revision="$1"
for program in python3 visudo systemctl; do command -v "$program" >/dev/null; done
exec 10>/run/lock/eth-release-deploy.lock
flock -n 10 || { echo 'Managed deployment/maintenance running' >&2; exit 1; }
for lock in eth-cms-production-deploy eth-cms-staging-deploy eth-web-deploy eth-web-staging-deploy; do
  exec {lock_fd}>"/run/lock/${lock}.lock"
  flock -n "$lock_fd" || { echo 'Legacy deployment running' >&2; exit 1; }
done
candidate="$(mktemp -d /tmp/eth-storage-install.XXXXXX)"
trap 'rm -rf -- "$candidate"' EXIT
for name in storage-lifecycle.py maintain-eth-storage.sh storage-policy.json \
  github-runner-storage.sudoers eth-storage-maintenance.service eth-storage-maintenance.timer; do
  source_path="systemd/$name"
  case "$name" in
    storage-lifecycle.py) source_path=ops/storage/lifecycle.py ;;
    maintain-eth-storage.sh) source_path=ops/storage/run.sh ;;
    storage-policy.json) source_path=ops/storage/policy.json ;;
    github-runner-storage.sudoers) source_path=sudoers/github-runner-storage.sudoers ;;
  esac
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    git -C /opt/eth-web show "${revision}:deploy/${source_path}" > "${candidate}/${name}"
done
/usr/bin/python3 -I -c 'import sys; compile(open(sys.argv[1]).read(), sys.argv[1], "exec")' "$candidate/storage-lifecycle.py"
bash -n "$candidate/maintain-eth-storage.sh"
visudo -cf "$candidate/github-runner-storage.sudoers"
for directory in /usr/local/lib/eth-release /etc/eth-release; do
  [[ ! -L "$directory" ]] || { echo 'Unsafe install directory' >&2; exit 1; }
  install -d -o root -g root -m 0750 "$directory"
done
for destination in /usr/local/lib/eth-release/storage-lifecycle.py \
  /usr/local/sbin/maintain-eth-storage /etc/eth-release/storage-policy.json \
  /etc/sudoers.d/github-runner-maintain-eth-storage \
  /etc/systemd/system/eth-storage-maintenance.service /etc/systemd/system/eth-storage-maintenance.timer; do
  [[ ! -L "$destination" ]] || { echo 'Unsafe install target' >&2; exit 1; }
done
install -o root -g root -m 0644 "$candidate/storage-lifecycle.py" /usr/local/lib/eth-release/storage-lifecycle.py
install -o root -g root -m 0755 "$candidate/maintain-eth-storage.sh" /usr/local/sbin/maintain-eth-storage
if [[ ! -e /etc/eth-release/storage-policy.json ]]; then
  install -o root -g root -m 0600 "$candidate/storage-policy.json" /etc/eth-release/storage-policy.json
fi
# Existing policy is preserved, including enabled=false during first acceptance.
install -o root -g root -m 0440 "$candidate/github-runner-storage.sudoers" /etc/sudoers.d/github-runner-maintain-eth-storage
install -o root -g root -m 0644 "$candidate/eth-storage-maintenance.service" /etc/systemd/system/eth-storage-maintenance.service
install -o root -g root -m 0644 "$candidate/eth-storage-maintenance.timer" /etc/systemd/system/eth-storage-maintenance.timer
systemctl daemon-reload
printf 'Storage lifecycle installed. Existing policy preserved; new policy defaults to dry-run.\n'
printf 'Review: sudo /usr/bin/python3 -I /usr/local/lib/eth-release/storage-lifecycle.py --dry-run\n'

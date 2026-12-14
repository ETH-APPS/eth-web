#!/usr/bin/env bash
# Operator only: install reviewed local-backup files, without enabling the timer.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" -eq 0 && "$#" -eq 1 && "$1" =~ ^[0-9a-f]{40}$ ]] \
  || { echo 'Usage as root: backup.sh REVIEWED_SHA' >&2; exit 1; }
readonly revision="$1"
for program in python3 systemctl systemd-analyze runuser git install; do
  command -v "$program" >/dev/null
done
for unit in eth-postgres-backup.timer eth-postgres-backup.service; do
  if systemctl is-active --quiet "$unit"; then
    echo 'Stop/disable the existing backup timer and wait for its service before installation.' >&2
    exit 1
  fi
done
if systemctl is-enabled --quiet eth-postgres-backup.timer; then
  echo 'Disable the existing backup timer before installation.' >&2
  exit 1
fi
candidate="$(mktemp -d /tmp/eth-backup-install.XXXXXX)"
trap 'rm -rf -- "$candidate"' EXIT
for name in database-backup.py database-backup-policy.json eth-postgres-backup.service eth-postgres-backup.timer; do
  source_path="systemd/$name"
  case "$name" in
    database-backup.py) source_path=ops/backup/backup.py ;;
    database-backup-policy.json) source_path=ops/backup/policy.json ;;
  esac
  runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin \
    git -C /opt/eth-web show "${revision}:deploy/${source_path}" > "${candidate}/${name}"
done
# Acquire checked, no-follow locks before modifying any installed file.
/usr/bin/python3 -I - "$candidate" <<'PY'
import contextlib
import importlib.util
import os
from pathlib import Path
import subprocess
import sys

candidate = Path(sys.argv[1])
source = candidate / 'database-backup.py'
compile(source.read_text(), str(source), 'exec')
spec = importlib.util.spec_from_file_location('eth_backup_install_check', source)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
sys.dont_write_bytecode = True
spec.loader.exec_module(module)
os.chmod(candidate / 'database-backup-policy.json', 0o600)
module.policy_at(candidate / 'database-backup-policy.json')
directories = ['/usr/local/lib/eth-release', '/etc/eth-release',
               '/var/backups/eth-cms/production/scheduled']
files = ['/usr/local/lib/eth-release/database-backup.py',
         '/etc/eth-release/database-backup-policy.json',
         '/etc/systemd/system/eth-postgres-backup.service',
         '/etc/systemd/system/eth-postgres-backup.timer']
def run(*args):
    subprocess.run(args, check=True, env=module.ENV)

with contextlib.ExitStack() as stack:
    for name in ('eth-postgres-backup.lock', 'eth-release-deploy.lock', 'eth-cms-production-deploy.lock'):
        stack.enter_context(module.lock(Path('/run/lock') / name, 0))
    for unit in ('eth-postgres-backup.timer', 'eth-postgres-backup.service'):
        if subprocess.run(['systemctl', 'is-active', '--quiet', unit], env=module.ENV).returncode == 0:
            raise SystemExit('Backup unit is active; installation refused')
    if subprocess.run(['systemctl', 'is-enabled', '--quiet', 'eth-postgres-backup.timer'], env=module.ENV).returncode == 0:
        raise SystemExit('Backup timer is enabled; installation refused')
    for name in directories + files:
        path = Path(name)
        if path.is_symlink():
            raise SystemExit('Unsafe installation target')
        for parent in reversed(path.parents):
            if parent.exists():
                module.checked(parent, directory=True)
        if path.exists():
            module.checked(path, directory=name in directories)
    policy = Path(files[1])
    if policy.exists():
        module.policy_at(policy)
    run('install', '-d', '-o', 'root', '-g', 'root', '-m', '0750', *directories[:2])
    run('install', '-d', '-o', 'root', '-g', 'root', '-m', '0700', directories[2])
    run('install', '-o', 'root', '-g', 'root', '-m', '0644', str(source), files[0])
    if not policy.exists():
        run('install', '-o', 'root', '-g', 'root', '-m', '0600',
            str(candidate / 'database-backup-policy.json'), str(policy))
    for name, destination in zip(('eth-postgres-backup.service', 'eth-postgres-backup.timer'), files[2:]):
        run('install', '-o', 'root', '-g', 'root', '-m', '0644', str(candidate / name), destination)
    run('systemd-analyze', 'verify', *files[2:])
    run('systemctl', 'daemon-reload')
PY
printf 'Local backup package installed from %s; existing policy preserved.\n' "$revision"
printf 'Timer remains disabled. No dump, upload, restore or application deployment was run.\n'

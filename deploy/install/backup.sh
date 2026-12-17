#!/usr/bin/env bash
# Operator only: never activate the timer or run a backup.
set -Eeuo pipefail
umask 077
export PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
[[ "$EUID" == 0 ]] || exit 1
if [[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]]; then
  action=install; revision=$1
elif [[ $# == 2 && $1 == --restore && $2 =~ ^[a-f0-9]{32}$ ]]; then
  action=restore; revision=$2
else
  echo 'Usage as root: backup.sh REVIEWED_SHA | --restore SNAPSHOT_ID' >&2; exit 1
fi
candidate="$(mktemp -d /tmp/eth-backup-install.XXXXXX)"
trap 'rm -rf -- "$candidate"' EXIT
if [[ "$action" == install ]]; then
  git_read() {
    runuser -u ethapps -- env -i HOME=/home/ethapps PATH=/usr/bin:/bin git -C /opt/eth-web "$@"
  }
  for source in ops/backup/{backup.py,offsite.py,healthchecks.py,policy.json} systemd/eth-postgres-backup.{service,timer}; do
    entry="$(git_read ls-tree "$revision" -- "deploy/$source")"
    [[ "$entry" =~ ^100(644|755)\ blob\ [a-f0-9]{40}$'\t' && "${entry#*$'\t'}" == "deploy/$source" ]] \
      || { echo 'Unsafe or missing backup source' >&2; exit 1; }
    git_read show "${revision}:deploy/${source}" > "$candidate/${source##*/}"
  done
fi
/usr/bin/python3 -I - "$candidate" "$action" "$revision" <<'PY'
import contextlib
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import uuid

candidate, action, revision = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
state = Path('/var/lib/eth-backup-install')
program = Path('/usr/local/lib/eth-release/backup-v2')
policy = Path('/etc/eth-release/database-backup-policy.json')
output = Path('/var/backups/eth-cms/production/scheduled')
program_names = ('backup.py', 'offsite.py', 'healthchecks.py')
entries = {name: program / name for name in program_names}
entries.update({name: Path('/etc/systemd/system') / name for name in
                ('eth-postgres-backup.service', 'eth-postgres-backup.timer')})
env = {'PATH': os.environ['PATH'], 'HOME': '/root', 'LC_ALL': 'C'}


def check(path, directory=False, mode=None, sticky=False):
    s = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if (not kind(s.st_mode) or s.st_uid or s.st_gid or (not directory and s.st_nlink != 1)
            or (s.st_mode & 0o022 and not (sticky and s.st_mode & stat.S_ISVTX))
            or (mode is not None and stat.S_IMODE(s.st_mode) != mode)):
        raise RuntimeError('Unsafe installation path')


def exists(path):
    return path.exists() or path.is_symlink()


def directory(path, mode=None):
    if path != path.parent:
        directory(path.parent)
    if not exists(path):
        path.mkdir(mode=mode or 0o750)
    check(path, directory=True, mode=mode)


@contextlib.contextmanager
def lock(name):
    path = Path('/run/lock') / name
    check(path.parent.parent, directory=True)
    check(path.parent, directory=True, sticky=True)
    fd = os.open(path, os.O_RDWR | os.O_NOFOLLOW | os.O_CREAT, 0o600)
    try:
        check(path)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield
    finally:
        os.close(fd)


def run(*args):
    return subprocess.run(args, env=env, timeout=30).returncode


def inactive():
    for unit in ('eth-postgres-backup.timer', 'eth-postgres-backup.service'):
        if run('systemctl', 'is-active', '--quiet', unit) not in (3, 4):
            raise RuntimeError('Backup unit active or state unknown')
    if run('systemctl', 'is-enabled', '--quiet', 'eth-postgres-backup.timer') != 1:
        raise RuntimeError('Backup timer enabled or state unknown')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sync(path):
    with open(path, 'rb') as file:
        os.fsync(file.fileno())


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def snapshot():
    folder = state / uuid.uuid4().hex
    folder.mkdir(mode=0o700)
    manifest = {}
    for name, path in entries.items():
        if exists(path):
            shutil.copyfile(path, folder / name)
            sync(folder / name)
            manifest[name] = sha(folder / name)
        else:
            manifest[name] = None
    (folder / 'manifest.json').write_text(json.dumps({'source_sha': revision, 'files': manifest}))
    sync(folder / 'manifest.json')
    sync_dir(folder)
    sync_dir(state)
    return folder


def read_snapshot(folder):
    check(folder, directory=True, mode=0o700)
    check(folder / 'manifest.json', mode=0o600)
    def unique_object(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise RuntimeError('Duplicate snapshot key')
        return result

    data = json.loads((folder / 'manifest.json').read_bytes(), object_pairs_hook=unique_object)
    if (not isinstance(data, dict) or set(data) != {'source_sha', 'files'}
            or not isinstance(data['source_sha'], str) or len(data['source_sha']) != 40
            or any(c not in '0123456789abcdef' for c in data['source_sha'])):
        raise RuntimeError('Invalid snapshot manifest')
    manifest = data['files']
    legacy_names = set(entries) - {'healthchecks.py'}
    if not isinstance(manifest, dict) or set(manifest) not in (set(entries), legacy_names):
        raise RuntimeError('Invalid snapshot allowlist')
    if {path.name for path in folder.iterdir()} != {'manifest.json'} | {
            name for name, digest in manifest.items() if digest is not None}:
        raise RuntimeError('Unexpected snapshot contents')
    for name, digest in manifest.items():
        item = folder / name
        if digest is None:
            if exists(item):
                raise RuntimeError('Unexpected snapshot file')
        else:
            check(item, mode=0o600)
            if sha(item) != digest:
                raise RuntimeError('Snapshot checksum mismatch')
    # A legacy package cannot have the monitoring module; remove it on restore.
    return {name: manifest.get(name) for name in entries}


def replace(source, destination, mode):
    fd, name = tempfile.mkstemp(prefix='.eth-backup-install.', dir=destination.parent)
    try:
        with os.fdopen(fd, 'wb') as file:
            file.write(source.read_bytes())
            file.flush()
            os.fchmod(file.fileno(), mode)
            os.fsync(file.fileno())
        os.replace(name, destination)
        sync_dir(destination.parent)
    finally:
        Path(name).unlink(missing_ok=True)


def restore(folder, manifest):
    for name, digest in manifest.items():
        path = entries[name]
        if digest is None:
            path.unlink(missing_ok=True)
            sync_dir(path.parent)
        else:
            replace(folder / name, path, 0o644)


def reload_units():
    if run('systemctl', 'daemon-reload'):
        raise RuntimeError('Backup unit daemon-reload failed')


def main():
    inactive()
    with contextlib.ExitStack() as stack:
        for name in ('eth-postgres-backup.lock', 'eth-release-deploy.lock', 'eth-cms-production-deploy.lock'):
            stack.enter_context(lock(name))
        inactive()
        directory(policy.parent)
        if exists(policy.parent / 'backup-remote-enabled'):
            raise RuntimeError('Disable remote backup before install or restore')
        if exists(policy):
            check(policy, mode=0o600)
        for path in entries.values():
            directory(path.parent)
            if exists(path):
                check(path, mode=0o644)
        directory(state, 0o700)
        if action == 'restore':
            folder = state / revision
            restore(folder, read_snapshot(folder))
            reload_units()
            print(f'Backup program and units restored from snapshot {revision}; timer remains disabled.')
            return
        directory(output, 0o700)
        for name in program_names:
            compile((candidate / name).read_bytes(), name, 'exec')
        sys.dont_write_bytecode = True
        spec = importlib.util.spec_from_file_location('eth_backup_install_check', candidate / 'backup.py')
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        had_policy = exists(policy)
        module.policy_at(policy if had_policy else candidate / 'policy.json')
        # Do not read or change recipient, credentials, receipts or monitoring config/flag.
        folder = snapshot()
        previous = read_snapshot(folder)
        print(f'Pre-update backup snapshot: {folder.name}', flush=True)
        try:
            for name, path in entries.items():
                replace(candidate / name, path, 0o644)
            if not had_policy:
                replace(candidate / 'policy.json', policy, 0o600)
            units = [path for name, path in entries.items() if name.startswith('eth-postgres-')]
            if run('systemd-analyze', 'verify', *units):
                raise RuntimeError('Backup unit verification failed')
            reload_units()
        except Exception:
            restore(folder, previous)
            if not had_policy:
                policy.unlink(missing_ok=True)
                sync_dir(policy.parent)
            reload_units()
            raise
        print(f'Encrypted backup package installed from {revision}; timer remains disabled.')


try:
    main()
except Exception:
    sys.exit('Backup install/restore failed; timer not activated. Inspect the private snapshot and unit state.')
PY
#!/usr/bin/env python3
"""Production-only local backups. Installation and timer activation are separate."""

import contextlib
import dataclasses
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import stat
import subprocess
import sys
import time
import uuid


ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
       "HOME": "/root", "LC_ALL": "C"}
PROJECT = "eth-cms-production"
DATABASE = "eth_apps_production"
ID = re.compile(r"hourly-[0-9]{8}T[0-9]{12}Z-[0-9a-f]{12}")
SHA = re.compile(r"[0-9a-f]{64}")
DUMP_SECONDS = 300
LOCK_RETRY_SECONDS = 300
LOCK_RETRIES = 2


class Stop(RuntimeError):
    """Only fixed, nonsensitive reason codes may be logged."""


class LockBusy(Stop):
    """Only actual lock contention can trigger a retry."""


@dataclasses.dataclass(frozen=True)
class Paths:
    policy: Path = Path("/etc/eth-release/database-backup-policy.json")
    output: Path = Path("/var/backups/eth-cms/production/scheduled")
    locks: Path = Path("/run/lock")


@dataclasses.dataclass(frozen=True)
class Policy:
    keep_last: int = 24
    min_free_gib: int = 20
    min_free_inodes: int = 500000
    max_dump_mib: int = 1024


def checked(path, uid=0, mode=None, directory=False, sticky=False):
    # No environment/CLI override of production paths is accepted by main().
    if not path.is_absolute() or ".." in path.parts:
        raise Stop("UNSAFE_PATH")
    for parent in reversed(path.parents):
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid not in (0, uid):
            raise Stop("UNSAFE_PARENT")
        # Root-owned sticky temporary ancestors allow isolated fixture tests.
        if info.st_mode & 0o022 and not (info.st_uid == 0 and info.st_mode & stat.S_ISVTX):
            raise Stop("WRITABLE_PARENT")
    info = path.lstat()
    wanted = stat.S_ISDIR if directory else stat.S_ISREG
    writable = info.st_mode & 0o022
    allowed_sticky = sticky and directory and info.st_uid == 0 and info.st_mode & stat.S_ISVTX
    if not wanted(info.st_mode) or info.st_uid != uid or (writable and not allowed_sticky):
        raise Stop("UNSAFE_ENTRY")
    if not directory and info.st_nlink != 1:
        raise Stop("HARDLINK_ENTRY")
    if mode is not None and stat.S_IMODE(info.st_mode) != mode:
        raise Stop("UNSAFE_MODE")
    return info


def read_json(path, uid):
    info = checked(path, uid, 0o600)
    if info.st_size > 16384:
        raise Stop("OVERSIZE_METADATA")
    with path.open() as source:
        value = json.load(source)
    if not isinstance(value, dict):
        raise Stop("INVALID_METADATA")
    return value


def policy_at(path, uid=0):
    data = read_json(path, uid)
    limits = {"keep_last": (2, 168), "min_free_gib": (20, 10000),
              "min_free_inodes": (500000, 1000000000), "max_dump_mib": (16, 4096)}
    if set(data) != set(limits):
        raise Stop("INVALID_POLICY_KEYS")
    for name, (low, high) in limits.items():
        if type(data[name]) is not int or not low <= data[name] <= high:
            raise Stop("INVALID_POLICY_VALUE")
    return Policy(**data)


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_json(path, value):
    # The containing directory has already been checked as private and owned.
    temporary = path.with_name("." + path.name + ".tmp-" + uuid.uuid4().hex)
    try:
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as target:
            json.dump(value, target, sort_keys=True)
            target.write("\n")
            target.flush()
            os.fsync(target.fileno())
        os.replace(temporary, path)
        sync_directory(path.parent)
    finally:
        temporary.unlink(missing_ok=True)


def capacity(path, policy, reserve_dump=False):
    disk = os.statvfs(path)
    needed = policy.min_free_gib * 1024**3
    if reserve_dump:
        needed += policy.max_dump_mib * 1024**2
    if disk.f_bavail * disk.f_frsize < needed or disk.f_favail < policy.min_free_inodes:
        raise Stop("LOW_CAPACITY")


@contextlib.contextmanager
def lock(path, uid, wait=0):
    checked(path.parent, uid, directory=True, sticky=True)
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        checked(path, uid)
        deadline = time.monotonic() + wait
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise LockBusy("LOCK_BUSY") from None
                time.sleep(min(1, max(0, deadline - time.monotonic())))
        yield
    finally:
        os.close(fd)


class Commands:
    docker = ["docker", "--host=unix:///var/run/docker.sock"]

    def capture(self, args):
        result = subprocess.run(args, env=ENV, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=20)
        if result.returncode:
            raise Stop("DOCKER_INSPECTION_FAILED")
        return result.stdout.decode("utf-8")

    def postgres(self):
        ids = self.capture(self.docker + ["ps", "--no-trunc", "--quiet", "--filter",
                            f"label=com.docker.compose.project={PROJECT}", "--filter",
                            "label=com.docker.compose.service=postgres"]).split()
        if len(ids) != 1 or not SHA.fullmatch(ids[0]):
            raise Stop("EXPECTED_ONE_PRODUCTION_POSTGRES")
        # Inspect selected fields only; never collect Config.Env or customer data.
        template = ('{"id":{{json .Id}},"image_id":{{json .Image}},'
                    '"image":{{json .Config.Image}},"running":{{json .State.Running}},'
                    '"health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}}}')
        record = json.loads(self.capture(self.docker + ["inspect", "--format", template, ids[0]]))
        if (record["id"] != ids[0] or record["image"] != "postgres:17-bookworm"
                or record["running"] is not True or record["health"] != "healthy"
                or not re.fullmatch(r"sha256:[0-9a-f]{64}", record["image_id"])):
            raise Stop("UNEXPECTED_POSTGRES_STATE")
        return record

    def dump(self, container, target, policy, output):
        script = '''
test "${POSTGRES_DB:-}" = eth_apps_production
test -n "${POSTGRES_USER:-}"
case "$(pg_dump --version)" in "pg_dump (PostgreSQL) 17."*) ;; *) exit 65 ;; esac
unset PGHOSTADDR PGHOST PGPORT PGSERVICE PGSERVICEFILE PGDATABASE PGUSER PGPASSWORD PGOPTIONS
export PGCONNECT_TIMEOUT=10 PGAPPNAME=eth-hourly-backup
export PGOPTIONS='-c default_transaction_read_only=on'
exec timeout --signal=TERM --kill-after=10s 300s pg_dump \
  --host=/var/run/postgresql --port=5432 --username="$POSTGRES_USER" \
  --dbname=eth_apps_production --no-password --format=custom \
  --no-owner --no-privileges --lock-wait-timeout=15s
'''
        process = subprocess.Popen(self.docker + ["exec", "--user", "postgres", container,
                                    "sh", "-ceu", script], env=ENV, stdin=subprocess.DEVNULL,
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        error = None
        size = 0
        deadline = time.monotonic() + DUMP_SECONDS + 30
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(process.stdout, selectors.EVENT_READ, "stdout")
                selector.register(process.stderr, selectors.EVENT_READ, "stderr")
                while selector.get_map():
                    if time.monotonic() > deadline:
                        raise Stop("DUMP_TIMEOUT")
                    for key, _ in selector.select(timeout=1):
                        chunk = os.read(key.fd, 1024 * 1024)
                        if not chunk:
                            selector.unregister(key.fd)
                            continue
                        if key.data == "stderr":
                            # Fail closed on warnings as well; never emit raw diagnostics.
                            error = error or "DUMP_DIAGNOSTIC"
                            continue
                        size += len(chunk)
                        if size > policy.max_dump_mib * 1024**2:
                            error = "DUMP_TOO_LARGE"
                        if error is None:
                            try:
                                capacity(output, policy)
                            except Stop:
                                error = "LOW_CAPACITY"
                        # Drain on failure until pg_dump exits, without growing the
                        # local partial file. Its in-container timeout stays active.
                        if error is None:
                            target.write(chunk)
            code = process.wait(timeout=max(1, deadline - time.monotonic()))
            if code or error:
                raise Stop(error or "DUMP_FAILED")
        finally:
            if process.poll() is None:
                process.kill()
            process.wait()
            process.stdout.close()
            process.stderr.close()

    def validate(self, container, source):
        with source.open("rb") as archive:
            result = subprocess.run(
                self.docker + ["exec", "-i", "--user", "postgres", container,
                 "timeout", "--signal=TERM", "--kill-after=5s", "20s", "pg_restore", "--list"],
                env=ENV, stdin=archive, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                timeout=30)
        if result.returncode:
            raise Stop("ARCHIVE_LIST_FAILED")


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


class Backup:
    def __init__(self, paths, policy, commands, uid=0):
        self.paths, self.policy, self.commands, self.uid = paths, policy, commands, uid
        self.last_success = None

    def existing_success(self):
        path = self.paths.output / "status.json"
        if path.exists() or path.is_symlink():
            status = read_json(path, self.uid)
            value = status.get("last_success")
            if value is not None:
                if not isinstance(value, dict) or not ID.fullmatch(value.get("backup_id", "")):
                    raise Stop("INVALID_STATUS")
                self.last_success = value

    def status(self, outcome, reason=None):
        write_json(self.paths.output / "status.json", {
            "schema": 1, "storage": "local-only", "outcome": outcome, "reason": reason,
            "checked_at_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "last_success": self.last_success,
        })

    def remove_bundle(self, folder, partial=False):
        checked(folder, self.uid, 0o700, directory=True)
        entries = list(folder.iterdir())
        names = {p.name for p in entries}
        if (not names <= {"database.dump", "backup.json"}
                or (not partial and names != {"database.dump", "backup.json"})):
            raise Stop("UNEXPECTED_BUNDLE_ENTRIES")
        for entry in entries:
            checked(entry, self.uid, 0o600)
        for entry in entries:
            entry.unlink()
        folder.rmdir()

    def rotate(self, current):
        complete, partials = [], []
        for folder in self.paths.output.iterdir():
            if ID.fullmatch(folder.name):
                checked(folder, self.uid, 0o700, directory=True)
                metadata = read_json(folder / "backup.json", self.uid)
                info = checked(folder / "database.dump", self.uid, 0o600)
                if (metadata.get("schema") != 1 or metadata.get("kind") != "eth-hourly-local"
                        or metadata.get("backup_id") != folder.name
                        or metadata.get("database") != DATABASE
                        or metadata.get("size_bytes") != info.st_size or info.st_size == 0
                        or not SHA.fullmatch(metadata.get("sha256", ""))
                        or {p.name for p in folder.iterdir()} != {"database.dump", "backup.json"}):
                    raise Stop("INVALID_RETAINED_BUNDLE")
                complete.append(folder)
            elif folder.name.startswith(".partial-") and ID.fullmatch(folder.name[9:]):
                checked(folder, self.uid, 0o700, directory=True)
                if not {p.name for p in folder.iterdir()} <= {"database.dump", "backup.json"}:
                    raise Stop("UNEXPECTED_PARTIAL_ENTRIES")
                for entry in folder.iterdir():
                    checked(entry, self.uid, 0o600)
                partials.append(folder)
        # Always keep the new backup, including when the VM clock moved backwards.
        previous = sorted((p for p in complete if p.name != current), reverse=True)
        for folder in previous[self.policy.keep_last - 1:]:
            self.remove_bundle(folder)
        for folder in partials:
            self.remove_bundle(folder, partial=True)
        sync_directory(self.paths.output)

    @contextlib.contextmanager
    def deployment_locks(self):
        for attempt in range(LOCK_RETRIES + 1):
            with contextlib.ExitStack() as stack:
                try:
                    # Match managed launchers and direct legacy production helpers.
                    for name in ("eth-release-deploy.lock", "eth-cms-production-deploy.lock"):
                        stack.enter_context(lock(self.paths.locks / name, self.uid))
                except LockBusy:
                    if attempt == LOCK_RETRIES:
                        raise Stop("DEPLOY_LOCK_RETRIES_EXHAUSTED") from None
                else:
                    yield
                    return
            # Keep the backup mutex, but release any deployment locks before sleeping.
            self.status("deferred", "DEPLOY_LOCK_BUSY")
            print(f"[eth-backup] deferred reason=DEPLOY_LOCK_BUSY "
                  f"retry={attempt + 1}/{LOCK_RETRIES} in={LOCK_RETRY_SECONDS}s", flush=True)
            time.sleep(LOCK_RETRY_SECONDS)

    def run(self):
        checked(self.paths.output, self.uid, 0o700, directory=True)
        partial = None
        try:
            with contextlib.ExitStack() as stack:
                stack.enter_context(lock(self.paths.locks / "eth-postgres-backup.lock", self.uid))
                self.existing_success()
                try:
                    stack.enter_context(self.deployment_locks())
                    capacity(self.paths.output, self.policy, reserve_dump=True)
                    record = self.commands.postgres()
                    timestamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
                    backup_id = f"hourly-{timestamp}-{uuid.uuid4().hex[:12]}"
                    candidate = self.paths.output / (".partial-" + backup_id)
                    candidate.mkdir(mode=0o700)
                    partial = candidate
                    dump = partial / "database.dump"
                    fd = os.open(dump, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
                    dump_started = dt.datetime.now(dt.timezone.utc).isoformat()
                    with os.fdopen(fd, "wb") as target:
                        self.commands.dump(record["id"], target, self.policy, self.paths.output)
                        target.flush()
                        os.fsync(target.fileno())
                    size = checked(dump, self.uid, 0o600).st_size
                    if size == 0 or size > self.policy.max_dump_mib * 1024**2:
                        raise Stop("INVALID_DUMP_SIZE")
                    with dump.open("rb") as source:
                        if source.read(5) != b"PGDMP":
                            raise Stop("INVALID_ARCHIVE_HEADER")
                    self.commands.validate(record["id"], dump)
                    checksum = digest(dump)
                    metadata = {"schema": 1, "kind": "eth-hourly-local", "backup_id": backup_id,
                                "dump_started_at_utc": dump_started,
                                "created_at_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                                "project": PROJECT, "database": DATABASE,
                                "container_id": record["id"], "image_id": record["image_id"],
                                "size_bytes": size, "sha256": checksum,
                                "validation": "archive-list-only", "storage": "local-only",
                                "encrypted": False}
                    write_json(partial / "backup.json", metadata)
                    sync_directory(partial)
                    destination = self.paths.output / backup_id
                    if destination.exists() or destination.is_symlink():
                        raise Stop("BACKUP_ID_ALREADY_EXISTS")
                    partial.rename(destination)
                    partial = None
                    sync_directory(self.paths.output)
                    self.last_success = {k: metadata[k] for k in
                                         ("backup_id", "dump_started_at_utc", "created_at_utc", "size_bytes", "sha256")}
                    # Persist the new recovery point even if subsequent retention fails.
                    self.status("backup-complete-retention-pending")
                    self.rotate(backup_id)
                    self.status("success")
                    print(f"[eth-backup] success local-only backup={backup_id} bytes={size}")
                except (Stop, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
                    reason = str(error) if isinstance(error, Stop) else "LOCAL_BACKUP_FAILED"
                    self.status("failed", reason)
                    raise Stop(reason) from None
                finally:
                    if partial is not None:
                        self.remove_bundle(partial, partial=True)
        except Stop:
            raise


def main():
    if len(sys.argv) != 1 or os.geteuid() != 0:
        raise Stop("ROOT_WITHOUT_ARGUMENTS_REQUIRED")
    os.umask(0o077)
    paths = Paths()
    Backup(paths, policy_at(paths.policy), Commands()).run()


if __name__ == "__main__":
    try:
        main()
    except (Stop, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        reason = str(error) if isinstance(error, Stop) else "LOCAL_BACKUP_FAILED"
        print("[eth-backup] failed reason=" + reason, file=sys.stderr)
        sys.exit(1)

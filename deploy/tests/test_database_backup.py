"""Isolated fixtures only. Optional Docker integration never uses project data."""

import contextlib
import dataclasses
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid


SOURCE = Path(__file__).resolve().parents[1] / "ops/backup/backup.py"
spec = importlib.util.spec_from_file_location("eth_hourly_backup", SOURCE)
backup = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = backup
spec.loader.exec_module(backup)


class FakeCommands:
    def __init__(self, payload=b"PGDMPdummy-fixture", failure=None):
        self.payload, self.failure = payload, failure
        self.calls = []

    def postgres(self):
        self.calls.append("inspect")
        if self.failure == "inspect":
            raise backup.Stop("EXPECTED_ONE_PRODUCTION_POSTGRES")
        return {"id": "a" * 64, "image_id": "sha256:" + "b" * 64}

    def dump(self, container, target, policy, output):
        self.calls.append("dump")
        target.write(self.payload)
        if self.failure == "dump":
            raise backup.Stop("DUMP_FAILED")

    def validate(self, container, source):
        self.calls.append("list")
        if self.failure == "list":
            raise backup.Stop("ARCHIVE_LIST_FAILED")


class BackupTests(unittest.TestCase):
    def setUp(self):
        # Resolve macOS /var aliases so path safety tests exercise real directories.
        self.tmp = tempfile.TemporaryDirectory(dir=str(Path(tempfile.gettempdir()).resolve()))
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        for name in ("scheduled", "locks"):
            (self.root / name).mkdir(mode=0o700)
        self.paths = backup.Paths(self.root / "policy.json", self.root / "scheduled", self.root / "locks")
        self.uid = os.geteuid()
        self.policy = backup.Policy(keep_last=2)
        self.write(self.paths.policy, dataclasses.asdict(self.policy))
        self.capacity = patch.object(backup, "capacity")
        self.capacity.start()
        self.addCleanup(self.capacity.stop)

    def write(self, path, data):
        path.write_text(json.dumps(data))
        path.chmod(0o600)

    def runner(self, commands=None):
        return backup.Backup(self.paths, self.policy, commands or FakeCommands(), self.uid)

    def run_backup(self, commands=None):
        with contextlib.redirect_stdout(io.StringIO()):
            self.runner(commands).run()

    def complete(self):
        return sorted(p for p in self.paths.output.iterdir() if backup.ID.fullmatch(p.name))

    def status(self):
        return json.loads((self.paths.output / "status.json").read_text())

    def test_success_checksum_permissions_and_status(self):
        commands = FakeCommands()
        self.run_backup(commands)
        folder, = self.complete()
        meta = json.loads((folder / "backup.json").read_text())
        self.assertEqual(meta["sha256"], backup.digest(folder / "database.dump"))
        self.assertEqual(meta["validation"], "archive-list-only")
        self.assertEqual(meta["storage"], "local-only")
        self.assertFalse(meta["encrypted"])
        self.assertEqual(folder.stat().st_mode & 0o777, 0o700)
        for name in ("backup.json", "database.dump"):
            self.assertEqual((folder / name).stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.status()["last_success"]["backup_id"], folder.name)
        self.assertEqual(self.status()["outcome"], "success")
        self.assertEqual(commands.calls, ["inspect", "dump", "list"])

    def test_retention_ignores_predeploy_and_unmanaged_files(self):
        predeploy = self.root / "release-backup.dump"
        predeploy.write_bytes(b"predeploy")
        unrelated = self.paths.output / "manual.dump"
        unrelated.write_bytes(b"manual")
        for _ in range(4):
            self.run_backup()
        self.assertEqual(len(self.complete()), 2)
        self.assertEqual(predeploy.read_bytes(), b"predeploy")
        self.assertEqual(unrelated.read_bytes(), b"manual")

    def test_failures_never_rotate_or_clear_last_success(self):
        self.run_backup()
        before = self.complete()
        old_success = self.status()["last_success"]
        for commands in (FakeCommands(failure="inspect"), FakeCommands(failure="dump"),
                         FakeCommands(failure="list"), FakeCommands(payload=b""),
                         FakeCommands(payload=b"bad archive")):
            with self.subTest(failure=commands.failure, payload=commands.payload):
                with patch.object(backup.time, "sleep") as sleep, self.assertRaises(backup.Stop):
                    self.run_backup(commands)
                sleep.assert_not_called()
                self.assertEqual(self.complete(), before)
                self.assertEqual(self.status()["last_success"], old_success)
                self.assertEqual(self.status()["outcome"], "failed")
                self.assertFalse(list(self.paths.output.glob(".partial-*")))

    def test_low_disk_prevents_dump_and_retention(self):
        commands = FakeCommands()
        with patch.object(backup, "capacity", side_effect=backup.Stop("LOW_CAPACITY")), \
                patch.object(backup.time, "sleep") as sleep:
            with self.assertRaisesRegex(backup.Stop, "LOW_CAPACITY"):
                self.run_backup(commands)
            sleep.assert_not_called()
        self.assertEqual(commands.calls, [])
        self.assertEqual(self.complete(), [])

    def test_active_backup_does_not_lose_status_to_second_job(self):
        self.run_backup()
        previous = self.status()
        commands = FakeCommands()
        with backup.lock(self.paths.locks / "eth-postgres-backup.lock", self.uid):
            with self.assertRaisesRegex(backup.LockBusy, "LOCK_BUSY"):
                self.run_backup(commands)
            self.assertEqual(self.status(), previous)
        self.assertEqual(commands.calls, [])

    def test_deferred_retry_releases_global_and_preserves_backup_mutex(self):
        self.run_backup()
        old_success = self.status()["last_success"]
        commands = FakeCommands()
        global_lock = self.paths.locks / "eth-release-deploy.lock"
        legacy_lock = self.paths.locks / "eth-cms-production-deploy.lock"
        with contextlib.ExitStack() as deployment:
            deployment.enter_context(backup.lock(legacy_lock, self.uid))

            def between_attempts(seconds):
                self.assertEqual(seconds, 300)
                deferred = self.status()
                self.assertEqual(deferred["outcome"], "deferred")
                self.assertEqual(deferred["last_success"], old_success)
                self.assertEqual(commands.calls, [])
                with backup.lock(global_lock, self.uid):
                    with self.assertRaises(backup.LockBusy):
                        self.run_backup(commands)
                self.assertEqual(self.status(), deferred)
                deployment.close()

            original_dump = commands.dump

            def protected_dump(*args):
                for path in (global_lock, legacy_lock):
                    with self.assertRaises(backup.LockBusy), backup.lock(path, self.uid):
                        self.fail("Deployment could acquire a lock during dump")
                original_dump(*args)

            with patch.object(backup.time, "sleep", side_effect=between_attempts) as sleep, \
                    patch.object(commands, "dump", side_effect=protected_dump):
                self.run_backup(commands)
            sleep.assert_called_once_with(300)
        self.assertEqual(self.status()["outcome"], "success")
        self.assertEqual(commands.calls, ["inspect", "dump", "list"])
        self.assertEqual(len(self.complete()), 2)

    def test_global_lock_exhaustion_stops_without_dump_or_rotation(self):
        self.run_backup()
        old_success, bundles = self.status()["last_success"], self.complete()
        commands = FakeCommands()
        with backup.lock(self.paths.locks / "eth-release-deploy.lock", self.uid), \
                patch.object(backup.time, "sleep") as sleep:
            with self.assertRaisesRegex(backup.Stop, "DEPLOY_LOCK_RETRIES_EXHAUSTED"):
                self.run_backup(commands)
        self.assertEqual([call.args for call in sleep.call_args_list], [(300,), (300,)])
        self.assertEqual(commands.calls, [])
        self.assertEqual(self.complete(), bundles)
        self.assertEqual(self.status()["outcome"], "failed")
        self.assertEqual(self.status()["reason"], "DEPLOY_LOCK_RETRIES_EXHAUSTED")
        self.assertEqual(self.status()["last_success"], old_success)

    def test_unsafe_deployment_lock_is_not_retried(self):
        (self.paths.locks / "eth-release-deploy.lock").symlink_to(self.paths.policy)
        with patch.object(backup.time, "sleep") as sleep:
            with self.assertRaisesRegex(backup.Stop, "LOCAL_BACKUP_FAILED"):
                self.run_backup()
        sleep.assert_not_called()
        self.assertEqual(self.status()["outcome"], "failed")

    def test_stale_partial_cleanup_only_after_success(self):
        partial = self.paths.output / (".partial-hourly-20260101T000000000000Z-" + "a" * 12)
        partial.mkdir(mode=0o700)
        self.write(partial / "backup.json", {"fixture": True})
        with self.assertRaises(backup.Stop):
            self.run_backup(FakeCommands(failure="dump"))
        self.assertTrue(partial.exists())
        self.run_backup()
        self.assertFalse(partial.exists())

    def test_partial_symlink_prevents_deletion_and_preserves_target(self):
        target = self.root / "must-stay"
        target.write_bytes(b"keep")
        partial = self.paths.output / (".partial-hourly-20260101T000000000000Z-" + "a" * 12)
        partial.mkdir(mode=0o700)
        (partial / "database.dump").symlink_to(target)
        with self.assertRaises(backup.Stop):
            self.run_backup()
        self.assertEqual(target.read_bytes(), b"keep")
        self.assertEqual(len(self.complete()), 1)
        self.assertEqual(self.status()["outcome"], "failed")
        self.assertIsNotNone(self.status()["last_success"])

    def test_corrupt_retention_metadata_fails_before_deleting_old_backup(self):
        self.run_backup()
        original, = self.complete()
        self.write(original / "backup.json", {"invalid": True})
        with self.assertRaises(backup.Stop):
            self.run_backup()
        self.assertTrue(original.exists())
        self.assertEqual(len(self.complete()), 2)

    def test_new_backup_retained_when_clock_moves_backwards(self):
        with patch.object(backup.Backup, "rotate"):
            for _ in range(3):
                self.run_backup()
        old, middle, newest = self.complete()
        self.runner().rotate(old.name)
        self.assertTrue(old.exists())
        self.assertTrue(newest.exists())
        self.assertFalse(middle.exists())

    def test_policy_rejects_unknown_keys_boolean_weak_mode_and_symlink(self):
        good = dataclasses.asdict(self.policy)
        self.assertEqual(backup.policy_at(self.paths.policy, self.uid), self.policy)
        for bad in ({}, {**good, "bucket": "not-allowed"}, {**good, "keep_last": True},
                    {**good, "keep_last": 1}, {**good, "min_free_gib": 0}):
            self.write(self.paths.policy, bad)
            with self.assertRaises(backup.Stop):
                backup.policy_at(self.paths.policy, self.uid)
        self.write(self.paths.policy, good)
        self.paths.policy.chmod(0o644)
        with self.assertRaises(backup.Stop):
            backup.policy_at(self.paths.policy, self.uid)
        self.paths.policy.unlink()
        self.paths.policy.symlink_to(self.root / "outside")
        with self.assertRaises(backup.Stop):
            backup.policy_at(self.paths.policy, self.uid)

    def test_hardlink_archive_is_rejected(self):
        self.run_backup()
        folder, = self.complete()
        os.link(folder / "database.dump", self.root / "hardlink")
        with self.assertRaisesRegex(backup.Stop, "HARDLINK"):
            self.runner().rotate(folder.name)

    def test_output_symlink_is_rejected(self):
        self.paths.output.rmdir()
        self.paths.output.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(backup.Stop):
            self.run_backup()

    def test_status_is_not_dump_content(self):
        commands = FakeCommands(payload=b"PGDMPdummy-private-content-must-not-be-logged")
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            self.runner(commands).run()
        self.assertNotIn("dummy-private", stream.getvalue())
        self.assertNotIn("dummy-private", (self.paths.output / "status.json").read_text())


class CommandTests(unittest.TestCase):
    def test_discovery_rejects_zero_multiple_unhealthy_and_wrong_image(self):
        cid = "a" * 64
        good = {"id": cid, "image_id": "sha256:" + "b" * 64,
                "image": "postgres:17-bookworm", "running": True, "health": "healthy"}
        for record in ({**good, "health": "unhealthy"}, {**good, "image": "postgres:15"},
                       {**good, "running": False}, {**good, "id": "c" * 64}):
            with patch.object(backup.Commands, "capture", side_effect=[cid, json.dumps(record)]):
                with self.assertRaises(backup.Stop):
                    backup.Commands().postgres()
        for ids in ("", f"{cid}\n{cid}", "not-an-id"):
            with patch.object(backup.Commands, "capture", return_value=ids):
                with self.assertRaises(backup.Stop):
                    backup.Commands().postgres()
        with patch.object(backup.Commands, "capture", side_effect=[cid, json.dumps(good)]):
            self.assertEqual(backup.Commands().postgres(), good)

    def test_capacity_reserves_maximum_dump_and_inodes(self):
        policy = backup.Policy()
        class Disk:
            f_bavail = 20 * 1024**3
            f_frsize = 1
            f_favail = 500000
        with patch.object(backup.os, "statvfs", return_value=Disk()):
            backup.capacity(Path("/"), policy)
            with self.assertRaisesRegex(backup.Stop, "LOW_CAPACITY"):
                backup.capacity(Path("/"), policy, reserve_dump=True)
        disk = Disk()
        disk.f_favail = 1
        with patch.object(backup.os, "statvfs", return_value=disk):
            with self.assertRaises(backup.Stop):
                backup.capacity(Path("/"), policy)

    def stream(self, program, policy=backup.Policy(), low_disk=False):
        original = subprocess.Popen
        def fixture(args, **kwargs):
            self.assertEqual(args[:5], ["docker", "--host=unix:///var/run/docker.sock", "exec", "--user", "postgres"])
            self.assertIn("--dbname=eth_apps_production", args[-1])
            self.assertIn("timeout --signal=TERM --kill-after=10s 300s", args[-1])
            return original([sys.executable, "-c", program], **kwargs)
        with tempfile.TemporaryFile() as target:
            capacity = backup.Stop("LOW_CAPACITY") if low_disk else None
            with patch.object(backup.subprocess, "Popen", side_effect=fixture), \
                    patch.object(backup, "capacity", side_effect=capacity):
                backup.Commands().dump("dummy-container", target, policy, Path("/unused"))
            target.seek(0)
            return target.read()

    def test_dump_stream_success_failure_warning_and_size_cap(self):
        self.assertEqual(self.stream("import sys; sys.stdout.buffer.write(b'PGDMPfixture')"), b"PGDMPfixture")
        for program, reason, policy in (
            ("raise SystemExit(1)", "DUMP_FAILED", backup.Policy()),
            ("import sys; sys.stderr.write('secret diagnostic')", "DUMP_DIAGNOSTIC", backup.Policy()),
            ("import sys; sys.stdout.buffer.write(b'x' * (17 * 1024**2))", "DUMP_TOO_LARGE", backup.Policy(max_dump_mib=16)),
        ):
            with self.subTest(reason=reason), self.assertRaisesRegex(backup.Stop, reason):
                self.stream(program, policy)
        with self.assertRaisesRegex(backup.Stop, "LOW_CAPACITY"):
            self.stream("import sys; sys.stdout.buffer.write(b'fixture')", low_disk=True)


@unittest.skipUnless(os.environ.get("RUN_POSTGRES_BACKUP_INTEGRATION") == "1", "opt-in isolated Docker fixture")
class PostgresIntegration(unittest.TestCase):
    def test_package_dump_and_restore_synthetic_postgres17(self):
        name = "eth-hourly-backup-check-" + uuid.uuid4().hex[:12]
        env = {**backup.ENV, "HOME": os.environ["HOME"]}

        def docker(*args, stdin=None):
            return subprocess.run(["docker", *args], env=env, input=stdin,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  check=True, timeout=60).stdout

        docker("image", "inspect", "postgres:17-bookworm")
        container_id = docker("run", "--detach", "--rm", "--pull", "never", "--network", "none", "--name", name,
               "--memory", "512m", "--cpus", "1", "--pids-limit", "128",
               "--tmpfs", "/var/lib/postgresql/data:rw,nosuid,size=256m",
               "--tmpfs", "/var/run/postgresql:rw,nosuid,size=16m",
               "--label", f"com.docker.compose.project={name}",
               "--label", "com.docker.compose.service=postgres",
               "--env", "POSTGRES_USER=backup_fixture", "--env", "POSTGRES_DB=eth_apps_production",
               "--env", "POSTGRES_PASSWORD=isolated-fixture-only",
               "--health-cmd", "pg_isready -h 127.0.0.1 -U backup_fixture -d eth_apps_production",
               "--health-interval", "1s", "--health-timeout", "3s", "--health-retries", "30",
               "postgres:17-bookworm").decode().strip()

        def cleanup():
            if docker("ps", "-aq", "--no-trunc", "--filter", f"id={container_id}").strip():
                docker("rm", "--force", container_id)
            self.assertFalse(docker("ps", "-aq", "--filter", f"label=com.docker.compose.project={name}").strip())

        self.addCleanup(cleanup)
        for _ in range(60):
            if docker("inspect", "--format", "{{.State.Health.Status}}", name).strip() == b"healthy":
                break
            time.sleep(0.5)
        else:
            self.fail("isolated PostgreSQL fixture did not become healthy")
        docker("exec", "-i", name, "psql", "-U", "backup_fixture", "-d", "eth_apps_production",
               "-v", "ON_ERROR_STOP=1", stdin=b"CREATE TABLE probe (id int PRIMARY KEY, note text);\n"
               b"INSERT INTO probe VALUES (1, 'isolated-restore-sentinel');\n")

        class FixtureCommands(backup.Commands):
            # The fixture uses the developer's local Docker context, never VM access.
            docker = ["docker"]

            def capture(self, args):
                args = [v.replace(f"project={backup.PROJECT}", f"project={name}") for v in args]
                return super().capture(args)

        def inspect():
            return json.loads(docker("inspect", container_id))[0]

        with patch.object(backup, "ENV", env):
            before_discovery = FixtureCommands().postgres()
            before = inspect()
            docker("rename", container_id, name + "-renamed")
            after = inspect()
            self.assertEqual(after["Name"], "/" + name + "-renamed")
            self.assertEqual(after["Id"], before["Id"])
            self.assertEqual(after["Mounts"], before["Mounts"])
            self.assertEqual(after["Config"]["Labels"], before["Config"]["Labels"])
            self.assertEqual(after["HostConfig"]["Tmpfs"], before["HostConfig"]["Tmpfs"])
            self.assertIn("/var/lib/postgresql/data", after["HostConfig"]["Tmpfs"])
            self.assertEqual(FixtureCommands().postgres(), before_discovery)

        with tempfile.TemporaryDirectory(dir=str(Path(tempfile.gettempdir()).resolve())) as tmp:
            root = Path(tmp)
            for child in ("scheduled", "locks"):
                (root / child).mkdir(mode=0o700)
            paths = backup.Paths(root / "unused-policy", root / "scheduled", root / "locks")
            # Real capacity is checked here; use a conservative policy for this small fixture.
            with patch.object(backup, "ENV", env), contextlib.redirect_stdout(io.StringIO()):
                backup.Backup(paths, backup.Policy(), FixtureCommands(), os.geteuid()).run()
            folder, = (p for p in paths.output.iterdir() if backup.ID.fullmatch(p.name))
            meta = json.loads((folder / "backup.json").read_text())
            self.assertEqual(meta["sha256"], backup.digest(folder / "database.dump"))
            self.assertEqual(meta["database"], "eth_apps_production")
            self.assertEqual(json.loads((paths.output / "status.json").read_text())["outcome"], "success")
            docker("exec", container_id, "createdb", "-U", "backup_fixture", "eth_backup_restore_fixture")
            docker("exec", "-i", container_id, "pg_restore", "-U", "backup_fixture", "--no-owner",
                   "--no-privileges", "--exit-on-error", "--dbname", "eth_backup_restore_fixture",
                   stdin=(folder / "database.dump").read_bytes())
            restored = docker("exec", container_id, "psql", "-U", "backup_fixture", "-d", "eth_backup_restore_fixture",
                              "--tuples-only", "--no-align", "-v", "ON_ERROR_STOP=1", "-c",
                              "SELECT note FROM probe WHERE id = 1").strip()
            self.assertEqual(restored, b"isolated-restore-sentinel")


@unittest.skipUnless(os.environ.get("RUN_BACKUP_INSTALL_INTEGRATION") == "1", "opt-in disposable Linux installer sandbox")
class InstallerIntegration(unittest.TestCase):
    def test_install_preserves_policy_refuses_unsafe_paths_and_never_activates(self):
        fixture = r'''
set -eu
if [ ! -e /usr/bin/python3 ]; then ln -s /usr/local/bin/python3 /usr/bin/python3; fi
mkdir -p /run/lock /opt/eth-web /home/ethapps
cat > /usr/local/bin/systemctl <<'SH'
#!/bin/sh
printf '%s\n' "$*" >> /tmp/unit-calls
case "$1" in
  is-active) if test -e /tmp/simulate-active; then exit 0; else exit 3; fi ;;
  is-enabled) test -e /tmp/simulate-enabled ;;
  daemon-reload) exit 0 ;;
  *) exit 88 ;;
esac
SH
cat > /usr/local/bin/systemd-analyze <<'SH'
#!/bin/sh
set -eu
test "$1" = verify
test ! -e /tmp/fail-verify
grep -Fq 'ExecStart=/usr/bin/python3 -I /usr/local/lib/eth-release/backup-v2/offsite.py' "$2"
grep -Fxq 'TimeoutStartSec=35min 20s' "$2"
grep -Fxq 'ProtectSystem=strict' "$2"
grep -Fxq 'ReadWritePaths=/var/backups/eth-cms/production/scheduled /run/lock' "$2"
grep -Fq 'OnCalendar=*-*-* 00,06,12,18:00:00 Asia/Jakarta' "$3"
SH
cat > /usr/local/bin/runuser <<'SH'
#!/bin/sh
last= prev= command= sha=
for argument do
  case "$argument" in show|ls-tree) command="$argument" ;; esac
  prev="$last"; last="$argument"
done
if [ "$command" = ls-tree ]; then
  name="${last#deploy/}"
  case " $* " in *' ls-tree aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa -- deploy/'*) ;; *) exit 95 ;; esac
  if [ -e /tmp/simulate-symlink ] && [ "$name" = ops/backup/healthchecks.py ]; then mode=120000; else mode=100644; fi
  printf '%s blob aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\t%s\n' "$mode" "$last"
  exit 0
fi
test "$command" = show
test "${last%%:*}" = aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
name="${last#*:deploy/}"
case "$name" in
  ops/backup/healthchecks.py)
    if [ -e /tmp/fail-syntax ]; then echo 'def invalid('; else cat "/source/$name"; fi ;;
  ops/backup/backup.py|ops/backup/offsite.py|ops/backup/policy.json|systemd/eth-postgres-backup.service|systemd/eth-postgres-backup.timer) cat "/source/$name" ;;
  *) exit 89 ;;
esac
SH
printf '#!/bin/sh\nexit 90\n' > /usr/local/bin/git
chmod 755 /usr/local/bin/systemctl /usr/local/bin/systemd-analyze /usr/local/bin/runuser /usr/local/bin/git
revision=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
bash /source/install/backup.sh "$revision"
test -f /usr/local/lib/eth-release/backup-v2/backup.py
test -f /usr/local/lib/eth-release/backup-v2/offsite.py
cmp /source/ops/backup/offsite.py /usr/local/lib/eth-release/backup-v2/offsite.py
cmp /source/ops/backup/healthchecks.py /usr/local/lib/eth-release/backup-v2/healthchecks.py
test ! -e /etc/eth-release/backup-healthchecks-enabled
test ! -e /etc/eth-release/backup-healthchecks.json
test -f /etc/systemd/system/eth-postgres-backup.timer
test -z "$(find /var/backups/eth-cms/production/scheduled -mindepth 1 -print -quit)"
test "$(stat -c '%a' /var/backups/eth-cms/production/scheduled)" = 700
test "$(stat -c '%a' /etc/eth-release/database-backup-policy.json)" = 600
python3 - <<'PY'
import json
from pathlib import Path
p = Path('/etc/eth-release/database-backup-policy.json')
data = json.loads(p.read_text())
data['keep_last'] = 3
p.write_text(json.dumps(data))
PY
printf 'recipient sentinel' >/etc/eth-release/backup-recipient.txt
printf 'credential sentinel' >/etc/eth-release/backup-spaces.json
program=/usr/local/lib/eth-release/backup-v2
umask 077
printf 'unreadable as JSON on purpose' >/etc/eth-release/backup-healthchecks.json
printf 'enabled\n' >/etc/eth-release/backup-healthchecks-enabled
cp /etc/eth-release/backup-healthchecks.json /tmp/config-original
cp /etc/eth-release/backup-healthchecks-enabled /tmp/flag-original
printf 'data sentinel' >/var/backups/eth-cms/production/scheduled/fixture-data
touch /etc/eth-release/backup-remote-enabled
if bash /source/install/backup.sh "$revision" >/dev/null 2>&1; then exit 99; fi
test -f /etc/eth-release/backup-remote-enabled
rm /etc/eth-release/backup-remote-enabled
printf '# legacy offsite sentinel\n' >"$program/offsite.py"
rm "$program/healthchecks.py"
printf 'legacy unit sentinel\n' >/etc/systemd/system/eth-postgres-backup.timer
touch /tmp/fail-syntax
if bash /source/install/backup.sh "$revision" >/tmp/failure 2>&1; then exit 86; fi
test ! -e "$program/healthchecks.py"
rm /tmp/fail-syntax
touch /tmp/fail-verify
if bash /source/install/backup.sh "$revision" >/tmp/failure 2>&1; then exit 94; fi
test "$(cat /etc/systemd/system/eth-postgres-backup.timer)" = 'legacy unit sentinel'
test "$(cat "$program/offsite.py")" = '# legacy offsite sentinel'
test ! -e "$program/healthchecks.py"
rm /tmp/fail-verify
update="$(bash /source/install/backup.sh "$revision")"
snapshot="$(printf '%s\n' "$update" | sed -n 's/^Pre-update backup snapshot: //p')"
cmp /source/ops/backup/healthchecks.py "$program/healthchecks.py"
printf '\n# second module version\n' >>"$program/healthchecks.py"
update="$(bash /source/install/backup.sh "$revision")"
snapshot_new="$(printf '%s\n' "$update" | sed -n 's/^Pre-update backup snapshot: //p')"
cmp /source/ops/backup/healthchecks.py "$program/healthchecks.py"
bash /source/install/backup.sh --restore "$snapshot_new"
grep -Fxq '# second module version' "$program/healthchecks.py"
cmp "$program/healthchecks.py" "/var/lib/eth-backup-install/$snapshot_new/healthchecks.py"
printf 'corruption' >>"/var/lib/eth-backup-install/$snapshot/eth-postgres-backup.timer"
if bash /source/install/backup.sh --restore "$snapshot"; then exit 96; fi
cmp /source/systemd/eth-postgres-backup.timer /etc/systemd/system/eth-postgres-backup.timer
printf 'legacy unit sentinel\n' >"/var/lib/eth-backup-install/$snapshot/eth-postgres-backup.timer"
# Reproduce the exact legacy manifest format, with no monitoring entry.
python3 - "$snapshot" <<'PY'
import json
from pathlib import Path
import sys
p = Path('/var/lib/eth-backup-install') / sys.argv[1] / 'manifest.json'
data = json.loads(p.read_text())
assert data['files'].pop('healthchecks.py') is None
p.write_text(json.dumps(data))
PY
touch "/var/lib/eth-backup-install/$snapshot/extra-file"
if bash /source/install/backup.sh --restore "$snapshot"; then exit 85; fi
rm "/var/lib/eth-backup-install/$snapshot/extra-file"
bash /source/install/backup.sh --restore "$snapshot"
test "$(cat /etc/systemd/system/eth-postgres-backup.timer)" = 'legacy unit sentinel'
test ! -e "$program/healthchecks.py"
test "$(cat /etc/eth-release/backup-recipient.txt)" = 'recipient sentinel'
test "$(cat /etc/eth-release/backup-spaces.json)" = 'credential sentinel'
test ! -e /etc/eth-release/backup-remote-enabled
touch /tmp/simulate-symlink
if bash /source/install/backup.sh "$revision"; then exit 97; fi
rm /tmp/simulate-symlink
python3 -c "import json; assert json.load(open('/etc/eth-release/database-backup-policy.json'))['keep_last'] == 3"
! grep -Eq '^(start|enable|restart|stop|disable) ' /tmp/unit-calls

# Refuse an active timer/service before altering the installed package.
touch /tmp/simulate-enabled
if bash /source/install/backup.sh "$revision" >/dev/null 2>&1; then exit 98; fi
rm /tmp/simulate-enabled
touch /tmp/simulate-active
if bash /source/install/backup.sh "$revision" >/dev/null 2>&1; then exit 91; fi
rm /tmp/simulate-active

# A pre-created lock symlink must not truncate its target, even as root.
printf keep-me > /tmp/must-stay
rm /run/lock/eth-postgres-backup.lock
ln -s /tmp/must-stay /run/lock/eth-postgres-backup.lock
if bash /source/install/backup.sh "$revision" >/dev/null 2>&1; then exit 92; fi
test "$(cat /tmp/must-stay)" = keep-me
rm /run/lock/eth-postgres-backup.lock

# Refuse a symlinked destination rather than installing through it.
mv /etc/eth-release/database-backup-policy.json /tmp/preserved-policy
ln -s /tmp/preserved-policy /etc/eth-release/database-backup-policy.json
if bash /source/install/backup.sh "$revision" >/dev/null 2>&1; then exit 93; fi
python3 -c "import json; assert json.load(open('/tmp/preserved-policy'))['keep_last'] == 3"
cmp /tmp/config-original /etc/eth-release/backup-healthchecks.json
cmp /tmp/flag-original /etc/eth-release/backup-healthchecks-enabled
test "$(find /var/backups/eth-cms/production/scheduled -mindepth 1 -print)" = /var/backups/eth-cms/production/scheduled/fixture-data
test "$(cat /var/backups/eth-cms/production/scheduled/fixture-data)" = 'data sentinel'
printf 'PASS isolated installer; timer never activated, no database accessed\n'
'''
        result = subprocess.run(
            ["docker", "run", "--rm", "--pull", "never", "--network", "none", "--interactive",
             "--memory", "512m", "--cpus", "1", "--pids-limit", "128", "--mount",
             f"type=bind,source={SOURCE.parents[2]},target=/source,readonly", "python:3.12-slim", "sh", "-s"],
            input=fixture, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("PASS isolated installer", result.stdout)


if __name__ == "__main__":
    unittest.main()

"""Disposable age keys, synthetic dumps, and fake Spaces only."""

import contextlib
import datetime as dt
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
from xml.sax.saxutils import escape

from test_database_backup import FakeCommands, SOURCE, backup as legacy

spec = importlib.util.spec_from_file_location('fixture_offsite', SOURCE.with_name('offsite.py'))
offsite = importlib.util.module_from_spec(spec)
spec.loader.exec_module(offsite)
core = offsite.core
Stop = offsite.Stop
AGE = shutil.which('age')
KEYGEN = shutil.which('age-keygen')


class FakeSpaces(offsite.Spaces):
    def __init__(self):
        self.objects = {}
        self.calls = []
        self.owner_key = b'fixture ownership only'
        self.binding = 'a' * 64
        self.clock = offsite.now()
        self.failure = None
        self.anonymous_status = lambda key, host: 403 if host == offsite.ORIGIN else 404
        self.pages = None

    def request(self, key, *, method='GET', upload=None, headers=(), result='body', anonymous=None, **kwargs):
        self.calls.append((method, key, anonymous))
        if anonymous:
            assert key in self.objects
            value = self.anonymous_status(key, anonymous)
            if isinstance(value, Exception):
                raise value
            return value
        if key.startswith('?'):
            if self.pages is not None:
                return self.pages.pop(0)
            return page(sorted(self.objects), self.clock)
        if method == 'PUT':
            if self.failure == 'put':
                raise Stop('REMOTE_TIMEOUT')
            assert 'If-None-Match: *' in headers and 'x-amz-acl: private' in headers
            self.objects[key] = (upload.read_bytes(), {line.split(': ', 1)[0]: line.split(': ', 1)[1]
                                                      for line in headers})
            if self.failure == 'ambiguous':
                raise Stop('REMOTE_TIMEOUT')
            return b''
        if key not in self.objects:
            raise offsite.HttpFailure(404)
        data, meta = self.objects[key]
        if method == 'HEAD':
            return ('HTTP/1.1 200 OK\r\netag: "0123456789abcdef"\r\n' + '\r\n'.join(
                f'{k}: {v}' for k, v in meta.items())).encode()
        if method == 'DELETE':
            if self.failure == 'delete':
                raise Stop('DELETE_FAILED')
            del self.objects[key]
            return b''
        if self.failure == 'get':
            raise Stop('REMOTE_TIMEOUT')
        if self.failure == 'hash':
            return len(data), '0' * 64
        if self.failure == 'size':
            return len(data) - 1, '0' * 64
        return len(data), hashlib.sha256(data).hexdigest()


def page(keys, clock, token=None):
    parts = [f'<Prefix>{offsite.PREFIX}</Prefix>', f'<IsTruncated>{str(token is not None).lower()}</IsTruncated>']
    if token is not None:
        parts.append(f'<NextMarker>{escape(token)}</NextMarker>')
    for key in keys:
        parts.append(f'<Contents><Key>{escape(key)}</Key><LastModified>{clock.isoformat()}</LastModified></Contents>')
    return ('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' + ''.join(parts) + '</ListBucketResult>').encode()


def identifier(when, suffix='a'):
    return f"age-v1-{when.strftime('%Y%m%dT%H%M%S%fZ')}-{suffix * 12}"


class SyntheticAge:
    fingerprint = 'f' * 64

    def encrypt(self, source, target):
        with offsite.private_output(target) as out:
            out.write(b'age-encryption.org/v1\nsynthetic-ciphertext')
        return target.stat().st_size, offsite.digest(target)


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=str(Path(tempfile.gettempdir()).resolve()))
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for name in ('scheduled', 'locks', 'config'):
            (self.root / name).mkdir(mode=0o700)
        self.paths = core.Paths(self.root / 'policy.json', self.root / 'scheduled', self.root / 'locks')
        self.config = self.root / 'config'
        self.output = self.paths.output / 'encrypted-v1'
        self.uid = os.geteuid()
        self.spaces = FakeSpaces()
        self.age = SyntheticAge()
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.capacity = stack.enter_context(patch.object(core, 'capacity'))
        self.log = stack.enter_context(contextlib.redirect_stdout(io.StringIO()))

    def private(self, file, data):
        with offsite.private_output(file) as out:
            out.write(data)

    def enable(self):
        self.private(self.config / 'backup-remote-enabled', b'enabled\n')

    def gate(self):
        offsite.probe(self.config, self.age, self.spaces, self.uid)

    def job(self, commands=None, age=None):
        return offsite.EncryptedBackup(self.paths, core.Policy(max_dump_mib=1), commands or FakeCommands(),
                                       self.config, self.uid, encryption=lambda *a, **k: age or self.age,
                                       remote=lambda job, age: offsite.RemoteBackup(job, age, lambda *a: self.spaces))

    def status(self, kind):
        return json.loads((self.output / f'{kind}-status.json').read_bytes())

    def seed_object(self, ident, *, kind=offsite.BACKUP_KIND, owner=True):
        data = b'dummy'
        sha = hashlib.sha256(data).hexdigest()
        key = self.spaces.object_key(ident)
        self.spaces.objects[key] = (data, {'x-amz-meta-owner': self.spaces.owner_tag(ident, sha, kind) if owner else '0' * 64,
                                          'x-amz-meta-backup-id': ident, 'x-amz-meta-sha256': sha,
                                          'x-amz-meta-kind': kind})
        return key

    def test_monitor_success_requires_full_current_run_and_remote_off_does_not_ping(self):
        monitor = offsite.healthchecks
        self.gate()
        self.enable()
        self.private(self.config / monitor.FLAG, b'enabled\n')
        url = 'https://hc-ping.com/12345678-1234-4123-8123-123456789abc'
        self.private(self.config / monitor.CONFIG_FILE, json.dumps({'ping_url': url}).encode())
        self.job().run()
        old = self.status('remote')['last_success']

        def deliver(endpoint):
            self.assertEqual(endpoint, url)
            local, remote = self.status('local'), self.status('remote')
            self.assertEqual((local['outcome'], remote['outcome']), ('success', 'success'))
            self.assertEqual(local['last_success'], remote['last_success'])
            self.assertNotEqual(remote['last_success'], old)
            for name in ('eth-release-deploy.lock', 'eth-cms-production-deploy.lock'):
                with core.lock(self.paths.locks / name, self.uid):
                    pass
            return 'TIMEOUT'  # Backup results do not become failures.

        curl = self.root / 'curl-fixture'
        curl.touch(mode=0o700)
        with patch.object(monitor, 'CURL', curl), \
                patch.object(monitor, 'deliver', side_effect=deliver) as send, \
                contextlib.redirect_stderr(io.StringIO()) as journal:
            offsite.scheduled_backup(self.paths, self.config, self.uid, self.job)
            send.assert_called_once_with(url)
            self.assertIn('event=success outcome=failed reason=TIMEOUT', journal.getvalue())
            (self.config / 'backup-remote-enabled').unlink()
            offsite.scheduled_backup(self.paths, self.config, self.uid, self.job)
            send.assert_called_once()
            self.assertIn('event=local-only outcome=skipped reason=REMOTE_DISABLED', journal.getvalue())
            self.assertEqual(self.status('remote')['outcome'], 'disabled')

    def test_monitor_transport_error_does_not_replace_backup_error(self):
        monitor = offsite.healthchecks
        url = 'https://hc-ping.com/12345678-1234-4123-8123-123456789abc'
        self.private(self.config / monitor.FLAG, b'enabled\n')
        self.private(self.config / monitor.CONFIG_FILE, json.dumps({'ping_url': url}).encode())
        curl = self.root / 'curl-fixture'
        curl.touch(mode=0o700)
        commands = FakeCommands()
        commands.dump = Mock(side_effect=Stop('DUMP_FAILED'))
        with patch.object(monitor, 'CURL', curl), \
                patch.object(monitor, 'deliver', side_effect=RuntimeError(url)) as send, \
                contextlib.redirect_stderr(io.StringIO()) as journal:
            with self.assertRaisesRegex(Stop, '^DUMP_FAILED$'):
                offsite.scheduled_backup(self.paths, self.config, self.uid, lambda: self.job(commands))
        send.assert_called_once_with(url + '/fail')
        self.assertIn('event=failure outcome=failed reason=MONITOR_ERROR', journal.getvalue())
        self.assertNotIn(url.rsplit('/', 1)[1], journal.getvalue())
        self.assertEqual(self.status('local')['outcome'], 'failed')

    def test_monitor_reports_failure_including_policy_dump_lock_retry_and_remote_failures(self):
        self.gate()
        self.enable()
        self.job().run()  # Seed successful historical status before any failure.
        scheduled = self.paths, self.config, self.uid
        with patch.object(offsite.healthchecks, 'notify') as notify:
            with self.assertRaises(FileNotFoundError):
                offsite.scheduled_backup(*scheduled)
            commands = FakeCommands()
            commands.dump = Mock(side_effect=Stop('DUMP_FAILED'))
            with self.assertRaisesRegex(Stop, 'DUMP_FAILED'):
                offsite.scheduled_backup(*scheduled, lambda: self.job(commands))
            with core.lock(self.paths.locks / 'eth-release-deploy.lock', self.uid), \
                    patch.object(core.time, 'sleep') as sleep:
                with self.assertRaisesRegex(Stop, 'DEPLOY_LOCK_RETRIES_EXHAUSTED'):
                    offsite.scheduled_backup(*scheduled, self.job)
                self.assertEqual(sleep.call_count, 2)
            self.assertEqual(self.status('local')['outcome'], 'failed')
            self.assertIsNotNone(self.status('local')['last_success'])
            job = self.job()
            with patch.object(job, 'rotate_local', side_effect=Stop('RETENTION_FAILED')):
                with self.assertRaisesRegex(Stop, 'RETENTION_FAILED'):
                    offsite.scheduled_backup(*scheduled, lambda: job)
            for failure in ('put', 'hash'):
                self.spaces.failure = failure
                with self.assertRaises(Stop):
                    offsite.scheduled_backup(*scheduled, self.job)
                self.assertEqual(self.status('remote')['outcome'], 'failed')
            self.spaces.failure = None
            with patch.object(self.spaces, 'rotate', side_effect=Stop('REMOTE_RETENTION_FAILED')):
                with self.assertRaisesRegex(Stop, 'REMOTE_RETENTION_FAILED'):
                    offsite.scheduled_backup(*scheduled, self.job)
            self.assertEqual(self.status('local')['outcome'], 'success')
            self.assertEqual(self.status('remote')['outcome'], 'failed')
            self.assertEqual(notify.call_count, 7)
            for call in notify.call_args_list:
                self.assertEqual(call.args, (self.config, self.uid, 'failure'))

    def test_monitor_not_called_by_probe_cli(self):
        with patch.object(offsite.healthchecks, 'notify') as notify, \
                patch.object(offsite, 'CONFIG', self.config), patch.object(core, 'Paths', return_value=self.paths), \
                patch.object(core.os, 'geteuid', return_value=0), patch.object(core.os, 'umask'), \
                patch.object(core, 'lock', return_value=contextlib.nullcontext()), \
                patch.object(offsite, 'Encryption', return_value=self.age), \
                patch.object(offsite, 'Spaces', return_value=self.spaces), \
                patch.object(offsite, 'probe') as probe, patch.object(offsite, 'delete_probe') as cleanup:
            with patch.object(offsite.sys, 'argv', ['offsite.py', '--probe']):
                offsite.main()
            with patch.object(offsite.sys, 'argv', ['offsite.py', '--delete-probe', identifier(offsite.now())]):
                offsite.main()
        probe.assert_called_once()
        cleanup.assert_called_once()
        notify.assert_not_called()

    def test_default_disabled_and_old_plaintext_untouched(self):
        self.private(self.paths.output / 'status.json', b'legacy sentinel')
        self.job().run()
        self.assertEqual(self.spaces.calls, [])
        self.assertEqual(self.status('remote')['outcome'], 'disabled')
        point = self.status('local')['last_success']
        folder = self.output / point['backup_id']
        self.assertEqual({x.name for x in folder.iterdir()}, {'database.dump.age', 'backup.json'})
        self.assertEqual(offsite.digest(folder / 'database.dump.age'), point['sha256'])
        self.assertEqual((self.paths.output / 'status.json').read_bytes(), b'legacy sentinel')

    def test_failure_keeps_last_point_and_removes_partial(self):
        self.job().run()
        previous = self.status('local')['last_success']
        for commands, error in [(FakeCommands(failure='dump'), 'DUMP_FAILED'),
                                (FakeCommands(b'PGDMP' + b'0' * 1024**2), 'INVALID_DUMP_SIZE'),
                                (FakeCommands(failure='list'), 'ARCHIVE_LIST_FAILED')]:
            def adapt(method):
                def call(*args):
                    try:
                        return method(*args)
                    except legacy.Stop as exc:
                        raise Stop(str(exc)) from None
                return call
            commands.dump, commands.validate = adapt(commands.dump), adapt(commands.validate)
            with self.subTest(error=error), self.assertRaisesRegex(Stop, error):
                self.job(commands).run()
            self.assertEqual(self.status('local')['last_success'], previous)
            self.assertFalse(list(self.output.glob('.partial-*')))

    def test_stale_partial_safe_cleanup_and_capacity_failure(self):
        self.job().run()
        folder = self.output / ('.partial-' + identifier(offsite.now()))
        folder.mkdir(mode=0o700)
        self.private(folder / 'database.dump', b'fixture')
        self.capacity.side_effect = Stop('LOW_CAPACITY')
        with self.assertRaisesRegex(Stop, 'LOW_CAPACITY'):
            self.job().run()
        self.assertFalse(list(self.output.glob('.partial-*')))
        self.assertEqual(self.status('local')['outcome'], 'failed')

    def test_deployment_locks_released_before_encryption_and_remote(self):
        self.gate()
        self.enable()
        def check_locks():
            for name in ('eth-release-deploy.lock', 'eth-cms-production-deploy.lock'):
                with core.lock(self.paths.locks / name, self.uid):
                    pass
            with self.assertRaises(core.LockBusy), core.lock(self.paths.locks / 'eth-postgres-backup.lock', self.uid):
                self.fail('backup mutex unexpectedly free')
        age = Mock(wraps=self.age)
        age.fingerprint = self.age.fingerprint
        age.encrypt.side_effect = lambda *args: (check_locks(), self.age.encrypt(*args))[1]
        original = self.spaces.upload
        self.spaces.upload = lambda *args: (check_locks(), original(*args))[1]
        self.job(age=age).run()
        self.assertEqual(self.status('remote')['outcome'], 'success')

    def test_gate_missing_changed_and_future_deny_production(self):
        self.gate()
        self.enable()
        self.spaces.calls.clear()
        gate = self.config / 'backup-spaces-probe.json'
        before = json.loads(gate.read_bytes())
        gate.unlink()
        with self.assertRaisesRegex(Stop, 'REMOTE_GATE_REQUIRED'):
            self.job().run()
        self.assertEqual(self.status('local')['outcome'], 'success')
        for changes, error in [({'binding': 'b' * 64}, 'REMOTE_GATE_INVALID'),
                               ({'object_key': offsite.PREFIX + 'probe/foreign.age'}, 'REMOTE_GATE_INVALID'),
                               ({'scope': {'prefix': offsite.PREFIX + 'probe/'}}, 'REMOTE_GATE_INVALID'),
                               ({'checked_at_utc': (offsite.now() + dt.timedelta(days=1)).isoformat()}, 'REMOTE_GATE_INVALID_TIME')]:
            offsite.write_json(gate, before | changes)
            with self.assertRaisesRegex(Stop, error):
                self.job().run()
        self.assertFalse(self.spaces.calls)

    def test_curl_boundary_keeps_auth_out_of_args_and_sanitizes_failure(self):
        config = self.config / 'backup-spaces.json'
        secret = 'disposable-secret-123456'
        self.private(config, json.dumps({'access_key': 'fixtureAccess12345', 'secret_key': secret,
                                         'owner_id': 'a' * 64}).encode())
        binary = self.root / 'curl-fixture'
        self.private(binary, ('''#!''' + os.sys.executable + '''
import sys
args = sys.argv[1:]
if args == ['-q', '--version']:
    print('curl 8.4.0'); sys.exit(0)
assert args[0] == '-q' and '--location' not in args and '--noproxy' in args
assert 'disposable-secret-123456' not in ' '.join(args)
auth = sys.stdin.buffer.read()
if '--aws-sigv4' in args:
    assert b'disposable-secret-123456' in auth
    assert 'aws:amz:sgp1:s3' in args
    if args[-1].endswith('/timeout'):
        sys.stderr.write('000'); sys.exit(28)
    sys.stdout.buffer.write(b'fixture'); sys.stderr.write('200')
else:
    assert not auth
    sys.stderr.write('403')
''').encode())
        binary.chmod(0o700)
        spaces = offsite.Spaces(self.config, self.age, self.uid, binary)
        probe_id = offsite.new_id(offsite.now())
        self.private(self.config / 'backup-spaces-probe.json', json.dumps({
            'schema': 2, 'binding': spaces.binding, 'kind': 'probe', 'scope': offsite.privacy_scope(),
            'probe_id': probe_id, 'object_key': offsite.object_key(probe_id), 'sha256': 'b' * 64,
            'checked_at_utc': offsite.now().isoformat(), 'readback_verified': True, 'origin': 403, 'cdn': 404,
        }).encode())
        offsite.gate_at(self.config, spaces, self.uid)
        with patch.object(self.age, 'fingerprint', '0' * 64):
            with self.assertRaisesRegex(Stop, 'REMOTE_GATE_INVALID'):
                offsite.gate_at(self.config, offsite.Spaces(self.config, self.age, self.uid, binary), self.uid)
        config.write_bytes(config.read_bytes() + b'\n')
        with self.assertRaisesRegex(Stop, 'REMOTE_GATE_INVALID'):
            offsite.gate_at(self.config, offsite.Spaces(self.config, self.age, self.uid, binary), self.uid)
        self.assertEqual(spaces.request('fixture', result='digest'), (7, hashlib.sha256(b'fixture').hexdigest()))
        self.assertEqual(spaces.request('fixture', anonymous=offsite.ORIGIN), 403)
        with self.assertRaisesRegex(Stop, '^REMOTE_TIMEOUT$'):
            spaces.request('timeout')
        self.assertNotIn(secret, self.log.getvalue())

    def test_probe_does_not_treat_transport_failure_as_denial(self):
        for statuses in ([206, 403], [403, 200], [403, Stop('REMOTE_TIMEOUT')], [404, 403]):
            self.spaces.anonymous_status = lambda key, host: statuses[host == offsite.CDN]
            with self.subTest(statuses=statuses), self.assertRaises(Stop):
                self.gate()
            self.assertFalse((self.config / 'backup-spaces-probe.json').exists())
    def test_private_legacy_subfolder_cannot_authorize_public_backup_path(self):
        self.gate()  # A failed reprobe must also invalidate an earlier receipt.
        self.spaces.calls.clear()
        self.spaces.anonymous_status = lambda key, host: 403 if key.startswith(offsite.PREFIX + 'probe/') else 206
        with self.assertRaisesRegex(Stop, 'ANONYMOUS_ACCESS_NOT_DENIED'):
            self.gate()
        key, = [key for method, key, host in self.spaces.calls if method == 'PUT']
        self.assertEqual([(method, k, host) for method, k, host in self.spaces.calls if host],
                         [('GET', key, offsite.ORIGIN), ('GET', key, offsite.CDN)])
        self.assertIn(('GET', key, None), self.spaces.calls)
        self.assertFalse((self.config / 'backup-spaces-probe.json').exists())
        self.enable()
        self.spaces.calls.clear()
        with self.assertRaisesRegex(Stop, 'REMOTE_GATE_REQUIRED'):
            self.job().run()
        self.assertEqual(self.spaces.calls, [])
        self.assertEqual(self.status('local')['outcome'], 'success')
        self.assertEqual(self.status('remote')['outcome'], 'failed')

    def test_probe_uses_same_key_builder_and_checks_exact_uploaded_key(self):
        self.gate()
        receipt = offsite.gate_at(self.config, self.spaces, self.uid)
        key, = self.spaces.objects
        self.assertEqual(receipt['schema'], 2)
        self.assertEqual(key, offsite.object_key(receipt['probe_id']))
        self.assertEqual(key, receipt['object_key'])
        self.assertEqual([call for call in self.spaces.calls if call[2]],
                         [('GET', key, offsite.ORIGIN), ('GET', key, offsite.CDN)])
        self.assertTrue(self.spaces.owned(self.spaces.head(key), receipt['probe_id'], offsite.PROBE_KIND))
        self.enable()
        self.job().run()
        backup_id = self.status('remote')['last_success']['backup_id']
        backup_key = offsite.object_key(backup_id)
        self.assertNotEqual(key, backup_key)
        self.assertTrue(self.spaces.owned(self.spaces.head(backup_key), backup_id, offsite.BACKUP_KIND))

    def test_old_receipt_rejected_before_production_network_access(self):
        self.private(self.config / 'backup-spaces-probe.json', json.dumps({
            'schema': 1, 'binding': self.spaces.binding, 'probe_id': 'probe-' + 'a' * 32,
            'checked_at_utc': offsite.now().isoformat(), 'origin': 403, 'cdn': 404, 'readback_verified': True,
        }).encode())
        self.enable()
        with self.assertRaisesRegex(Stop, 'REMOTE_GATE_INVALID'):
            self.job().run()
        self.assertEqual(self.spaces.calls, [])

    def test_cleanup_requires_local_record_and_signed_probe_kind(self):
        self.gate()
        receipt = offsite.gate_at(self.config, self.spaces, self.uid)
        probe_id = receipt['probe_id']
        key = receipt['object_key']
        backup_id = offsite.new_id(offsite.now())
        backup_key = self.seed_object(backup_id)
        self.spaces.calls.clear()
        with self.assertRaisesRegex(Stop, 'PROBE_RECORD_REQUIRED'):
            offsite.delete_probe(self.config, backup_id, self.spaces, self.uid)
        self.assertFalse(self.spaces.calls)
        with self.assertRaisesRegex(Stop, 'INVALID_BACKUP_ID'):
            offsite.delete_probe(self.config, '../' + probe_id, self.spaces, self.uid)
        offsite.write_json(offsite.probe_record(self.config, backup_id),
                           receipt | {'probe_id': backup_id, 'object_key': backup_key})
        with self.assertRaisesRegex(Stop, 'REMOTE_OWNERSHIP_MISMATCH'):
            offsite.delete_probe(self.config, backup_id, self.spaces, self.uid)
        data, metadata = self.spaces.objects[key]
        for changes in ({'x-amz-meta-owner': '0' * 64}, {'x-amz-meta-sha256': '0' * 64},
                        {'x-amz-meta-backup-id': backup_id}, {'x-amz-meta-kind': 'backup'}):
            self.spaces.objects[key] = (data, metadata | changes)
            with self.subTest(changes=changes), self.assertRaisesRegex(Stop, 'REMOTE_OWNERSHIP_MISMATCH'):
                offsite.delete_probe(self.config, probe_id, self.spaces, self.uid)
        self.assertFalse(any(method == 'DELETE' for method, _, _ in self.spaces.calls))
        self.spaces.objects[key] = data, metadata
        offsite.delete_probe(self.config, probe_id, self.spaces, self.uid)
        self.assertEqual(set(self.spaces.objects), {backup_key})
        self.assertFalse(offsite.probe_record(self.config, probe_id).exists())
        self.assertEqual(offsite.gate_at(self.config, self.spaces, self.uid), receipt)

    def test_failed_probe_keeps_record_for_explicit_cleanup(self):
        self.spaces.failure = 'ambiguous'
        self.spaces.anonymous_status = lambda key, host: 206
        with self.assertRaisesRegex(Stop, 'ANONYMOUS_ACCESS_NOT_DENIED'):
            self.gate()
        record, = self.config.glob('backup-spaces-probe-*.json')
        probe_id = json.loads(record.read_bytes())['probe_id']
        self.spaces.failure = 'delete'
        with self.assertRaisesRegex(Stop, 'DELETE_FAILED'):
            offsite.delete_probe(self.config, probe_id, self.spaces, self.uid)
        self.assertTrue(record.exists())
        self.spaces.failure = None
        offsite.delete_probe(self.config, probe_id, self.spaces, self.uid)
        self.assertFalse(self.spaces.objects)
        self.assertFalse(record.exists())

    def test_put_failure_spool_retry_and_ambiguous_success(self):
        self.gate()
        self.enable()
        self.spaces.failure = 'put'
        with self.assertRaisesRegex(Stop, 'REMOTE_PUT_UNVERIFIED'):
            self.job().run()
        failed = self.status('remote')
        self.assertIsNone(failed['last_success'])
        self.assertEqual(failed['retry'], self.status('local')['last_success']['backup_id'])
        self.spaces.failure = 'ambiguous'
        self.job().run()
        self.assertEqual(self.status('remote')['outcome'], 'success')
        self.assertIsNone(self.status('remote')['retry'])
        self.assertIn(self.spaces.object_key(failed['retry']), self.spaces.objects)

    def test_readback_mismatch_or_timeout_never_overwrites_success(self):
        self.gate()
        self.enable()
        self.job().run()
        previous = self.status('remote')['last_success']
        for failure in ('hash', 'size', 'get'):
            with self.subTest(failure=failure):
                self.spaces.failure = failure
                with self.assertRaises(Stop):
                    self.job().run()
                self.assertEqual(self.status('remote')['last_success'], previous)
                self.assertEqual(self.status('remote')['outcome'], 'failed')

    def test_local_age_retention_clock_skew_and_invalid_metadata(self):
        fixed = offsite.now() - dt.timedelta(days=8)
        with patch.object(offsite, 'now', return_value=fixed):
            self.job().run()
        old = self.status('local')['last_success']['backup_id']
        self.job().run()
        self.assertFalse((self.output / old).exists())
        latest = self.status('local')['last_success']['backup_id']
        with patch.object(offsite, 'now', return_value=fixed), self.assertRaisesRegex(Stop, 'LOCAL_CLOCK_SKEW'):
            self.job().run()
        self.assertTrue((self.output / latest).exists())
        offsite.write_json(self.output / latest / 'backup.json', {'point': {'backup_id': 'bad'}})
        with self.assertRaisesRegex(Stop, 'INVALID_POINT'):
            self.job().run()
        self.assertTrue((self.output / latest).exists())

    def test_remote_pagination_and_ownership_guard(self):
        clock = offsite.now()
        old = clock - dt.timedelta(days=8)
        prior = identifier(old)
        foreign = identifier(old, 'b')
        current = identifier(clock)
        keys = [self.seed_object(prior), self.seed_object(foreign, owner=False),
                self.seed_object(identifier(old, 'c'), kind=offsite.PROBE_KIND),
                self.seed_object(identifier(old, 'd'), kind=offsite.PROBE_KIND), self.seed_object(current)]
        # Relabeling a probe still cannot turn its tag into a backup tag.
        self.spaces.objects[keys[3]][1]['x-amz-meta-kind'] = offsite.BACKUP_KIND
        self.spaces.objects['media/image.png'] = (b'dummy', {})
        self.spaces.pages = [page(keys[:-1], old, keys[-2]), page(keys[-1:], clock)]
        self.spaces.rotate(current, clock)
        self.assertEqual(set(self.spaces.objects), {*keys[1:], 'media/image.png'})
        self.assertTrue(any('marker=backups%2Fpostgres%2Fproduction%2F' in key for _, key, _ in self.spaces.calls))

    def test_remote_retention_rejects_escape_and_protects_last_on_delete_failure(self):
        self.gate()
        self.enable()
        self.job().run()
        previous = self.status('remote')['last_success']['backup_id']
        self.spaces.pages = [page(['media/image.png'], offsite.now())]
        with self.assertRaisesRegex(Stop, 'INVALID_REMOTE_LIST'):
            self.job().run()
        self.assertIn(self.spaces.object_key(previous), self.spaces.objects)
        self.assertEqual(self.status('remote')['outcome'], 'failed')
        self.assertNotEqual(self.status('remote')['last_success']['backup_id'], previous)
        old_clock = offsite.now() - dt.timedelta(days=8)
        old_id = identifier(old_clock)
        key = self.seed_object(old_id)
        current = self.status('remote')['last_success']['backup_id']
        self.spaces.pages = [page([key], old_clock, key), page([self.spaces.object_key(current)], offsite.now())]
        self.spaces.failure = 'delete'
        with self.assertRaisesRegex(Stop, 'DELETE_FAILED'):
            self.spaces.rotate(current, offsite.now())
        self.assertIn(key, self.spaces.objects)
        self.assertIn(self.spaces.object_key(current), self.spaces.objects)

    def test_remote_skew_and_missing_replacement_do_not_delete(self):
        clock = offsite.now()
        prior = identifier(clock - dt.timedelta(days=8))
        current = identifier(clock)
        key = self.seed_object(prior)
        for pages, reason in [([page([key], clock - dt.timedelta(days=8))], 'REMOTE_REPLACEMENT_NOT_LISTED'),
                              ([page([key], clock + dt.timedelta(minutes=6))], 'REMOTE_CLOCK_SKEW')]:
            self.spaces.pages = pages
            with self.subTest(reason=reason), self.assertRaisesRegex(Stop, reason):
                self.spaces.rotate(current, clock)
            self.assertIn(key, self.spaces.objects)
        self.assertFalse(any(method == 'DELETE' for method, _, _ in self.spaces.calls))

    @unittest.skipUnless(AGE and KEYGEN, 'age and age-keygen required for crypto integration')
    def test_native_pq_age_and_disposable_decrypt(self):
        identity = self.root / 'fixture-identity'
        subprocess.run([KEYGEN, '-o', str(identity)], env=core.ENV, check=True, capture_output=True)
        recipient = subprocess.check_output([KEYGEN, '-y', str(identity)], env=core.ENV)
        self.assertTrue(recipient.startswith(b'age1pq1'))
        self.private(self.config / 'backup-recipient.txt', recipient)
        binary = self.root / 'age-fixture'
        shutil.copyfile(AGE, binary)
        binary.chmod(0o700)
        age = offsite.Encryption(self.config, binary, self.uid)
        self.job(age=age).run()
        point = self.status('local')['last_success']
        data = subprocess.check_output([AGE, '-d', '-i', str(identity),
                                        str(self.output / point['backup_id'] / 'database.dump.age')], env=core.ENV)
        self.assertEqual(data, b'PGDMPdummy-fixture')

    def test_age_permissions_failure_and_timeout(self):
        recipient = self.config / 'backup-recipient.txt'
        self.private(recipient, b'age1pq1qqq\n')
        binary = self.root / 'age'
        self.private(binary, b'#!/bin/sh\nexit 1\n')
        with self.assertRaisesRegex(Stop, 'UNSAFE_EXECUTABLE'):
            offsite.Encryption(self.config, binary, self.uid)
        binary.chmod(0o700)
        recipient.chmod(0o644)
        with self.assertRaisesRegex(Stop, 'UNSAFE_MODE'):
            offsite.Encryption(self.config, binary, self.uid)
        recipient.chmod(0o600)
        with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout=b'v1.4.0\n')):
            age = offsite.Encryption(self.config, binary, self.uid)
        for side_effect, reason in [(subprocess.TimeoutExpired(['fixture'], 60), 'ENCRYPTION_TIMEOUT'),
                                    (None, 'ENCRYPTION_FAILED')]:
            with patch.object(subprocess, 'run', side_effect=side_effect, return_value=subprocess.CompletedProcess([], 1)):
                with self.assertRaisesRegex(Stop, reason):
                    self.job(age=age).run()
            self.assertFalse(list(self.output.glob('.partial-*')))


if __name__ == '__main__':
    unittest.main()
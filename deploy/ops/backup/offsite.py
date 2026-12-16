#!/usr/bin/env python3
"""Encrypted scheduled PostgreSQL backups and a separately invoked dummy probe."""

import datetime as dt
import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlencode
import uuid
import xml.etree.ElementTree as ET

# -I excludes the script directory. Import only the sibling pinned by the installer.
spec = importlib.util.spec_from_file_location('eth_backup_core', Path(__file__).with_name('backup.py'))
core = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = core
sys.dont_write_bytecode = True
spec.loader.exec_module(core)
from eth_backup_core import Stop, checked, digest, read_json, sync_directory, write_json

spec = importlib.util.spec_from_file_location('eth_backup_healthchecks', Path(__file__).with_name('healthchecks.py'))
healthchecks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(healthchecks)

CONFIG = Path('/etc/eth-release')
AGE = Path('/usr/local/bin/age')
CURL = Path('/usr/bin/curl')
ORIGIN = 'https://cargoindo.sgp1.digitaloceanspaces.com'
CDN = 'https://cargoindo.sgp1.cdn.digitaloceanspaces.com'
PREFIX = 'backups/postgres/production/'
SIGV4 = 'aws:amz:sgp1:s3'
GATE_SCHEMA = 2
BACKUP_KIND = 'backup'
PROBE_KIND = 'probe'
OWNER = re.compile(r'[0-9a-f]{64}')
MAX_OVERHEAD = 4 * 1024**2
RETENTION = dt.timedelta(days=7)
ID = re.compile(r'age-v1-([0-9]{8}T[0-9]{12}Z)-[0-9a-f]{12}')
ERRORS = (Stop, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError)


def now():
    return dt.datetime.now(dt.timezone.utc)


def timestamp(backup_id):
    if not isinstance(backup_id, str) or not (match := ID.fullmatch(backup_id)):
        raise Stop('INVALID_BACKUP_ID')
    return dt.datetime.strptime(match[1], '%Y%m%dT%H%M%S%fZ').replace(tzinfo=dt.timezone.utc)


def new_id(started):
    return f"age-v1-{started.strftime('%Y%m%dT%H%M%S%fZ')}-{uuid.uuid4().hex[:12]}"


def object_key(backup_id):
    timestamp(backup_id)
    return PREFIX + backup_id + '.age'


def privacy_scope():
    return {'origin': ORIGIN, 'cdn': CDN, 'sigv4': SIGV4, 'prefix': PREFIX,
            'key_pattern': ID.pattern + r'\.age'}


def optional(path):
    return path.exists() or path.is_symlink()


def private_file(path, uid, bound):
    info = checked(path, uid, 0o600)
    if info.st_gid != 0 and uid == 0:
        raise Stop('UNSAFE_GROUP')
    if not 0 < info.st_size <= bound:
        raise Stop('INVALID_FILE_SIZE')
    return path.read_bytes()


def executable(path, uid):
    info = checked(path, uid)
    if not info.st_mode & 0o100 or (uid == 0 and info.st_gid != 0):
        raise Stop('UNSAFE_EXECUTABLE')


class Encryption:
    def __init__(self, config, binary=AGE, uid=0):
        self.recipient = config / 'backup-recipient.txt'
        self.binary = binary
        data = private_file(self.recipient, uid, 4096)
        if not re.fullmatch(rb'age1(?:pq1)?[023456789acdefghjklmnpqrstuvwxyz]+\n?', data):
            raise Stop('INVALID_AGE_RECIPIENT')
        self.fingerprint = hashlib.sha256(data).hexdigest()
        executable(binary, uid)
        result = subprocess.run([str(binary), '--version'], env=core.ENV, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5)
        if result.returncode or result.stdout.strip() != b'v1.4.0':
            raise Stop('UNEXPECTED_AGE_VERSION')

    def encrypt(self, source, destination):
        with source.open('rb') as plain, private_output(destination) as encrypted:
            try:
                result = subprocess.run([str(self.binary), '--encrypt', '-R', str(self.recipient)],
                                        env=core.ENV, stdin=plain, stdout=encrypted,
                                        stderr=subprocess.DEVNULL, timeout=60)
            except subprocess.TimeoutExpired:
                raise Stop('ENCRYPTION_TIMEOUT') from None
            if result.returncode:
                raise Stop('ENCRYPTION_FAILED')
            encrypted.flush()
            os.fsync(encrypted.fileno())
        with destination.open('rb') as encrypted:
            if encrypted.readline(64) != b'age-encryption.org/v1\n':
                raise Stop('INVALID_CIPHERTEXT_HEADER')
        size = destination.stat().st_size
        if not source.stat().st_size < size <= source.stat().st_size + MAX_OVERHEAD:
            raise Stop('INVALID_CIPHERTEXT_SIZE')
        return size, digest(destination)


def safe_reason(error, fallback):
    if isinstance(error, Stop) and re.fullmatch(r'[A-Z0-9_]+', str(error)):
        return str(error)
    return fallback


def private_output(path):
    return os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb')


class EncryptedBackup(core.Backup):
    def __init__(self, paths, policy, commands, config=CONFIG, uid=0, encryption=Encryption, remote=None):
        super().__init__(core.dataclasses.replace(paths, output=paths.output / 'encrypted-v1'), policy, commands, uid)
        self.config, self.encryption, self.remote = config, encryption, remote
        self.remote_success = None

    def status(self, outcome, reason=None):
        self.write_status('local', outcome, self.last_success, reason)

    def write_status(self, kind, outcome, success, reason=None, retry=None):
        status = {'schema': 2, 'storage': kind, 'outcome': outcome, 'reason': reason,
                  'checked_at_utc': now().isoformat(), 'last_success': success}
        if kind == 'remote':
            status['retry'] = retry
        write_json(self.paths.output / f'{kind}-status.json', status)

    def previous(self, kind):
        path = self.paths.output / f'{kind}-status.json'
        if not optional(path):
            return None
        value = read_json(path, self.uid)
        if value.get('schema') != 2 or value.get('storage') != kind or 'last_success' not in value:
            raise Stop('INVALID_STATUS')
        point = value['last_success']
        if point is not None:
            self.validate_point(point)
        return point

    def validate_point(self, point):
        if not isinstance(point, dict) or set(point) != {'backup_id', 'size_bytes', 'sha256', 'recipient_sha256'}:
            raise Stop('INVALID_POINT')
        timestamp(point['backup_id'])
        if (type(point['size_bytes']) is not int or not 0 < point['size_bytes'] <= 4096 * 1024**2 + MAX_OVERHEAD
                or any(not isinstance(point[key], str) or not core.SHA.fullmatch(point[key])
                       for key in ('sha256', 'recipient_sha256'))):
            raise Stop('INVALID_POINT')
        return point

    def inventory(self):
        points = {}
        for folder in self.paths.output.iterdir():
            if not ID.fullmatch(folder.name):
                continue
            checked(folder, self.uid, 0o700, directory=True)
            if {p.name for p in folder.iterdir()} != {'database.dump.age', 'backup.json'}:
                raise Stop('INVALID_ENCRYPTED_BUNDLE')
            metadata = read_json(folder / 'backup.json', self.uid)
            point = self.validate_point(metadata['point'])
            info = checked(folder / 'database.dump.age', self.uid, 0o600)
            if (metadata.get('schema') != 2 or metadata.get('kind') != 'eth-scheduled-age-v1'
                    or metadata.get('database') != core.DATABASE or metadata.get('project') != core.PROJECT
                    or point['backup_id'] != folder.name or point['size_bytes'] != info.st_size):
                raise Stop('INVALID_ENCRYPTED_BUNDLE')
            points[folder.name] = point
        return points

    def remove_encrypted(self, folder, partial=False):
        checked(folder, self.uid, 0o700, directory=True)
        entries = list(folder.iterdir())
        allowed = {'database.dump.age', 'backup.json'}
        names = {p.name for p in entries}
        if partial:
            allowed = allowed | {'database.dump'}
            # An interrupted atomic metadata write may leave its private temporary file.
            names = {name for name in names if not re.fullmatch(r'\.backup\.json\.tmp-[0-9a-f]{32}', name)}
        if (partial and not names <= allowed) or (not partial and names != allowed):
            raise Stop('INVALID_ENCRYPTED_BUNDLE')
        for path in entries:
            checked(path, self.uid, 0o600)
        for path in entries:
            path.unlink()
        folder.rmdir()
        sync_directory(folder.parent)

    def publish(self, age):
        # Only the database work runs under deployment locks. No encryption or
        # remote IO keeps those locks; the backup mutex covers the whole job.
        root = self.paths.output
        for folder in root.iterdir():
            if folder.name.startswith('.partial-') and ID.fullmatch(folder.name[9:]):
                self.remove_encrypted(folder, partial=True)
        started = now()
        backup_id = new_id(started)
        candidate = root / ('.partial-' + backup_id)
        candidate.mkdir(mode=0o700)
        try:
            dump = candidate / 'database.dump'
            with self.deployment_locks():
                core.capacity(root, self.policy, reserve_dump=True)
                record = self.commands.postgres()
                with private_output(dump) as target:
                    self.commands.dump(record['id'], target, self.policy, root)
                    target.flush()
                    os.fsync(target.fileno())
                size = checked(dump, self.uid, 0o600).st_size
                if not 0 < size <= self.policy.max_dump_mib * 1024**2:
                    raise Stop('INVALID_DUMP_SIZE')
                with dump.open('rb') as source:
                    if source.read(5) != b'PGDMP':
                        raise Stop('INVALID_ARCHIVE_HEADER')
                self.commands.validate(record['id'], dump)
            # Plaintext and ciphertext coexist only inside the private partial.
            extra_mib = (size + MAX_OVERHEAD + 1024**2 - 1) // 1024**2
            core.capacity(root, core.dataclasses.replace(self.policy, max_dump_mib=extra_mib), reserve_dump=True)
            size, sha = age.encrypt(dump, candidate / 'database.dump.age')
            dump.unlink()
            point = {'backup_id': backup_id, 'size_bytes': size, 'sha256': sha,
                     'recipient_sha256': age.fingerprint}
            write_json(candidate / 'backup.json', {
                'schema': 2, 'kind': 'eth-scheduled-age-v1', 'project': core.PROJECT, 'database': core.DATABASE,
                'encrypted': True, 'validation': 'archive-list-only', 'dump_started_at_utc': started.isoformat(),
                'created_at_utc': now().isoformat(), 'point': point,
            })
            sync_directory(candidate)
            destination = root / backup_id
            if optional(destination):
                raise Stop('BACKUP_ID_ALREADY_EXISTS')
            candidate.rename(destination)
            sync_directory(root)
            return point
        finally:
            if candidate.exists():
                self.remove_encrypted(candidate, partial=True)

    def rotate_local(self, points, current, clock):
        if any(timestamp(key) > clock for key in points):
            raise Stop('LOCAL_CLOCK_SKEW')
        for key in sorted(points):
            if key != current and timestamp(key) < clock - RETENTION:
                self.remove_encrypted(self.paths.output / key)

    def run(self):
        with core.lock(self.paths.locks / 'eth-postgres-backup.lock', self.uid):
            root = self.paths.output
            checked(root.parent, self.uid, 0o700, directory=True)
            root.mkdir(mode=0o700, exist_ok=True)
            checked(root, self.uid, 0o700, directory=True)
            self.last_success = self.previous('local')
            self.remote_success = self.previous('remote')
            remote_status = root / 'remote-status.json'
            self.retry = read_json(remote_status, self.uid).get('retry') if optional(remote_status) else None
            if self.retry is not None:
                timestamp(self.retry)
            enable = self.config / 'backup-remote-enabled'
            enabled = optional(enable)
            self.write_status('remote', 'not-attempted' if enabled else 'disabled', self.remote_success, retry=self.retry)
            try:
                age = self.encryption(self.config, uid=self.uid)
                current = self.publish(age)
                self.last_success = current
                self.status('backup-complete-retention-pending')
                points = self.inventory()
                clock = now()
                self.rotate_local(points, current['backup_id'], clock)
                self.status('success')
                print(f"[eth-backup] local success backup={current['backup_id']} bytes={current['size_bytes']}", flush=True)
            except ERRORS as error:
                reason = safe_reason(error, 'LOCAL_BACKUP_FAILED')
                self.status('failed', reason)
                raise Stop(reason) from None
            if enabled:
                try:
                    if private_file(enable, self.uid, 16) != b'enabled\n':
                        raise Stop('INVALID_REMOTE_ENABLE')
                    completed_id = self.remote(self, age).run(current, points, clock)
                    if completed_id != current['backup_id']:
                        raise Stop('REMOTE_RUN_ID_MISMATCH')
                    return completed_id
                except ERRORS as error:
                    reason = safe_reason(error, 'REMOTE_BACKUP_FAILED')
                    self.write_status('remote', 'failed', self.remote_success, reason, self.retry)
                    raise Stop(reason) from None


class HttpFailure(Stop):
    def __init__(self, status):
        super().__init__('REMOTE_HTTP_FAILED')
        self.status = status


class Spaces:
    """Fixed-host, single PUT/stream GET. curl supplies TLS and SigV4."""

    def __init__(self, config, age, uid, binary=CURL):
        executable(binary, uid)
        self.binary = binary
        version = subprocess.run([str(binary), '-q', '--version'], env=core.ENV,
                                 stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5, check=True).stdout
        match = re.match(rb'curl (\d+)\.(\d+)\.(\d+)', version)
        if not match or tuple(map(int, match.groups())) < (8, 4, 0):
            raise Stop('CURL_VERSION_UNSUPPORTED')
        raw = private_file(config / 'backup-spaces.json', uid, 4096)
        data = json.loads(raw)
        if (not isinstance(data, dict) or set(data) != {'access_key', 'secret_key', 'owner_id'}
                or not all(isinstance(v, str) for v in data.values())
                or not OWNER.fullmatch(data['owner_id'])
                or not re.fullmatch(r'[A-Za-z0-9]{12,128}', data['access_key'])
                or not re.fullmatch(r'[A-Za-z0-9+/=_-]{16,256}', data['secret_key'])):
            raise Stop('INVALID_SPACES_CONFIG')
        self.owner_key = bytes.fromhex(data['owner_id'])
        self.auth = f'user = "{data["access_key"]}:{data["secret_key"]}"\n'.encode('ascii')
        self.binding = hmac.digest(self.owner_key, b'\0'.join([
            b'eth-spaces-backup-gate-v2', raw, age.fingerprint.encode(),
            json.dumps(privacy_scope(), sort_keys=True).encode('ascii'),
        ]), 'sha256').hex()
        self.deadline = time.monotonic() + 900

    def request(self, path, *, method='GET', upload=None, headers=(), limit=262144,
                result='body', anonymous=None):
        budget = min(180 if upload or result == 'digest' else 20, int(self.deadline - time.monotonic()))
        if budget <= 0:
            raise Stop('REMOTE_BUDGET_EXHAUSTED')
        authenticated = anonymous is None
        base = ORIGIN if authenticated else anonymous
        args = [str(self.binary), '-q', '--silent', '--proto', '=https', '--noproxy', '*',
                '--globoff', '--connect-timeout', '10', '--max-time', str(budget),
                '--write-out', '%{stderr}%{http_code}']
        if method != 'HEAD':
            args += ['--max-filesize', str(limit)]
        if authenticated:
            args += ['--config', '-', '--aws-sigv4', SIGV4, '--fail']
        if method == 'HEAD':
            args += ['--head']
        else:
            args += ['--request', method]
        if upload:
            args += ['--upload-file', str(upload)]
        for header in headers:
            args += ['--header', header]
        if anonymous:
            args += ['--output', '/dev/null', '--range', '0-0']
        args += ['--url', base + '/' + path]
        with subprocess.Popen(args, env=core.ENV, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE) as process:
            try:
                with process.stdin as stdin:
                    if authenticated:
                        stdin.write(self.auth)
                size = 0
                body = bytearray()
                sha = hashlib.sha256()
                for chunk in iter(lambda: process.stdout.read(65536), b''):
                    size += len(chunk)
                    if size > limit:
                        raise Stop('REMOTE_RESPONSE_TOO_LARGE')
                    if result == 'digest':
                        sha.update(chunk)
                    else:
                        body.extend(chunk)
                status = process.stderr.read(4)
                code = process.wait(timeout=3)
                http = int(status) if re.fullmatch(rb'[0-9]{3}', status) else 0
                if authenticated and code == 22 and http >= 400:
                    raise HttpFailure(http)
                if code or http == 0:
                    if code == 63 and result == 'digest':
                        raise Stop('REMOTE_READBACK_MISMATCH')
                    raise Stop('REMOTE_TIMEOUT' if code == 28 else 'REMOTE_TRANSPORT_FAILED')
                if anonymous:
                    return http
                if http != (204 if method == 'DELETE' else 200):
                    raise HttpFailure(http)
                return (size, sha.hexdigest()) if result == 'digest' else bytes(body)
            finally:
                if process.poll() is None:
                    process.kill()

    object_key = staticmethod(object_key)

    def upload(self, point, source, *, kind=BACKUP_KIND):
        key = self.object_key(point['backup_id'])
        expected = point['size_bytes'], point['sha256']
        def verify():
            if self.request(key, limit=expected[0], result='digest') != expected:
                raise Stop('REMOTE_READBACK_MISMATCH')
            meta = self.head(key)
            if not self.owned(meta, point['backup_id'], kind) or meta.get('x-amz-meta-sha256') != expected[1]:
                raise Stop('REMOTE_OWNERSHIP_MISMATCH')
        try:
            verify()
            return
        except HttpFailure as error:
            if error.status != 404:
                raise
        try:
            self.request(key, method='PUT', upload=source, headers=(
                'If-None-Match: *', 'x-amz-acl: private', 'Content-Type: application/octet-stream',
                'Cache-Control: no-store', 'x-amz-content-sha256: ' + expected[1],
                'x-amz-meta-owner: ' + self.owner_tag(point['backup_id'], expected[1], kind),
                'x-amz-meta-backup-id: ' + point['backup_id'],
                'x-amz-meta-kind: ' + kind,
                'x-amz-meta-sha256: ' + expected[1],
            ))
        except (Stop, OSError, subprocess.SubprocessError):
            # A timed-out or rejected PUT may already have created the object.
            try:
                verify()
            except (Stop, OSError, subprocess.SubprocessError):
                raise Stop('REMOTE_PUT_UNVERIFIED') from None
        else:
            verify()

    def head(self, key):
        data = self.request(key, method='HEAD').decode('ascii')
        headers = {}
        for line in data.splitlines():
            if line.startswith('HTTP/'):
                headers.clear()
            elif ':' in line:
                key, val = line.split(':', 1)
                key = key.lower()
                if key in headers and (key.startswith('x-amz-meta-') or key == 'etag'):
                    raise Stop('INVALID_REMOTE_HEADERS')
                headers[key] = val.strip()
        return headers

    def owned(self, meta, backup_id, kind):
        sha = meta.get('x-amz-meta-sha256', '')
        tag = meta.get('x-amz-meta-owner', '')
        return (meta.get('x-amz-meta-kind') == kind and meta.get('x-amz-meta-backup-id') == backup_id
                and core.SHA.fullmatch(sha) and core.SHA.fullmatch(tag)
                and hmac.compare_digest(tag, self.owner_tag(backup_id, sha, kind)))

    def owner_tag(self, backup_id, sha, kind):
        if kind not in (BACKUP_KIND, PROBE_KIND):
            raise Stop('INVALID_REMOTE_KIND')
        message = f'eth-spaces-object-v2\0{kind}\0{self.object_key(backup_id)}\0{sha}'
        return hmac.digest(self.owner_key, message.encode('ascii'), 'sha256').hex()

    def listing(self):
        seen = set()
        cursor = None
        for _ in range(32):
            # Use legacy ListObjects markers: Spaces documents a V2 pagination limit.
            params = {'max-keys': 100, 'prefix': PREFIX}
            if cursor:
                params['marker'] = cursor
            data = self.request('?' + urlencode(params))
            if b'<!' in data:
                raise Stop('INVALID_REMOTE_LIST')
            try:
                root = ET.fromstring(data)
                ns = '{http://s3.amazonaws.com/doc/2006-03-01/}'
                if root.tag != ns + 'ListBucketResult' or root.findtext(ns + 'Prefix') != PREFIX:
                    raise ValueError()
                last = cursor or ''
                for row in root.findall(ns + 'Contents'):
                    key = row.findtext(ns + 'Key')
                    if not key or len(key.encode()) > 1024 or not key.startswith(PREFIX) or key <= last:
                        raise ValueError()
                    last = key
                    modified = dt.datetime.fromisoformat(row.findtext(ns + 'LastModified').replace('Z', '+00:00'))
                    if modified.utcoffset() is None:
                        raise ValueError()
                    yield key, modified
                truncated = root.findtext(ns + 'IsTruncated')
                if truncated == 'false':
                    return
                previous = cursor
                cursor = root.findtext(ns + 'NextMarker') or last
                if (truncated != 'true' or not cursor.startswith(PREFIX) or cursor != last
                        or cursor == previous or cursor in seen):
                    raise ValueError()
                seen.add(cursor)
            except (AttributeError, ValueError, ET.ParseError):
                raise Stop('INVALID_REMOTE_LIST') from None
        raise Stop('REMOTE_PAGE_LIMIT')

    def delete(self, key, meta):
        etag = meta.get('etag', '')
        if not re.fullmatch(r'"[0-9a-fA-F-]{16,80}"', etag):
            raise Stop('INVALID_REMOTE_ETAG')
        # Spaces does not document conditional DELETE. Recheck immediately and
        # require an operator-controlled single-writer prefix (see runbook).
        current = self.head(key)
        fields = ('etag', 'x-amz-meta-owner', 'x-amz-meta-backup-id', 'x-amz-meta-sha256', 'x-amz-meta-kind')
        if any(current.get(field) != meta.get(field) for field in fields):
            raise Stop('REMOTE_CHANGED_BEFORE_DELETE')
        self.request(key, method='DELETE', headers=('If-Match: ' + etag,))

    def rotate(self, current, clock):
        expired = []
        found_current = False
        for key, modified in self.listing():
            backup_id = key[len(PREFIX):-4]
            if not key.endswith('.age') or not ID.fullmatch(backup_id):
                continue
            created = timestamp(backup_id)
            skew = created > clock or modified > clock + dt.timedelta(minutes=5)
            if backup_id == current:
                if skew or abs(modified - clock) > dt.timedelta(minutes=20):
                    raise Stop('REMOTE_CLOCK_SKEW')
                found_current = True
                continue
            if skew or max(created, modified) < clock - RETENTION:
                meta = self.head(key)
                if self.owned(meta, backup_id, BACKUP_KIND):
                    if skew:
                        raise Stop('REMOTE_CLOCK_SKEW')
                    expired.append((key, meta))
        if not found_current:
            raise Stop('REMOTE_REPLACEMENT_NOT_LISTED')
        for key, meta in expired:
            self.delete(key, meta)


def valid_probe_evidence(data, probe_id):
    return (isinstance(data, dict) and data.get('schema') == GATE_SCHEMA
            and data.get('kind') == PROBE_KIND and data.get('probe_id') == probe_id
            and isinstance(probe_id, str) and ID.fullmatch(probe_id)
            and data.get('object_key') == object_key(probe_id) and data.get('scope') == privacy_scope()
            and isinstance(data.get('sha256'), str) and core.SHA.fullmatch(data['sha256']))


def gate_at(config, storage, uid):
    file = config / 'backup-spaces-probe.json'
    if not optional(file):
        raise Stop('REMOTE_GATE_REQUIRED')
    data = json.loads(private_file(file, uid, 4096))
    probe_id = data.get('probe_id') if isinstance(data, dict) else None
    if (not valid_probe_evidence(data, probe_id) or data.get('binding') != storage.binding
            or data.get('origin') != 403 or data.get('cdn') not in (403, 404)
            or data.get('readback_verified') is not True):
        raise Stop('REMOTE_GATE_INVALID')
    checked_at = dt.datetime.fromisoformat(data['checked_at_utc'])
    if checked_at.utcoffset() is None or checked_at > now():
        raise Stop('REMOTE_GATE_INVALID_TIME')
    return data


class RemoteBackup:
    def __init__(self, job, age, storage=Spaces):
        self.job, self.age, self.storage = job, age, storage

    def run(self, current, points, clock):
        job = self.job
        retry, job.retry = job.retry, current['backup_id']
        storage = self.storage(job.config, self.age, job.uid)
        gate_at(job.config, storage, job.uid)

        def upload(point):
            file = job.paths.output / point['backup_id'] / 'database.dump.age'
            if (point['recipient_sha256'] != self.age.fingerprint
                    or checked(file, job.uid, 0o600).st_size != point['size_bytes'] or digest(file) != point['sha256']):
                raise Stop('LOCAL_CIPHERTEXT_MISMATCH')
            storage.upload(point, file)

        # Persist the retry pointer before network IO, including hard termination.
        job.write_status('remote', 'upload-pending', job.remote_success, retry=job.retry)
        upload(current)
        job.remote_success, job.retry = current, None
        if retry in points and retry != current['backup_id'] and timestamp(retry) >= clock - RETENTION:
            if points[retry]['recipient_sha256'] == self.age.fingerprint:
                job.retry = retry
                job.write_status('remote', 'verified-retry-pending', current, retry=retry)
                upload(points[retry])
                job.retry = None
        job.write_status('remote', 'verified-retention-pending', current)
        storage.rotate(current['backup_id'], now())
        job.write_status('remote', 'success', current)
        print(f"[eth-backup] remote success backup={current['backup_id']} bytes={current['size_bytes']}", flush=True)
        return current['backup_id']


def invalidate_gate(config, uid):
    # Invalidate the previous receipt before attempting a new probe.
    gate = config / 'backup-spaces-probe.json'
    if optional(gate):
        private_file(gate, uid, 4096)
        gate.unlink()
        sync_directory(config)
    return gate


def probe_record(config, probe_id):
    timestamp(probe_id)
    return config / f'backup-spaces-probe-{probe_id}.json'


def probe(config, age, storage, uid):
    gate = invalidate_gate(config, uid)
    probe_id = new_id(now())
    key = object_key(probe_id)
    record = probe_record(config, probe_id)
    if optional(record):
        raise Stop('PROBE_ID_ALREADY_EXISTS')
    with tempfile.TemporaryDirectory(prefix='eth-backup-probe-') as tmp:
        source = Path(tmp) / 'dummy'
        encrypted = source.with_suffix('.age')
        source.write_bytes(b'ETH backup privacy probe; no production data.\n')
        size, sha = age.encrypt(source, encrypted)
        # Persist cleanup identity before PUT, including failed/ambiguous PUTs.
        evidence = {'schema': GATE_SCHEMA, 'kind': PROBE_KIND, 'scope': privacy_scope(),
                    'probe_id': probe_id, 'object_key': key, 'sha256': sha}
        write_json(record, evidence)
        print(f'[eth-backup] probe id={probe_id}', flush=True)
        storage.upload({'backup_id': probe_id, 'size_bytes': size, 'sha256': sha}, encrypted, kind=PROBE_KIND)
        origin = storage.request(key, anonymous=ORIGIN)
        cdn = storage.request(key, anonymous=CDN)
        if origin != 403 or cdn not in (403, 404):
            raise Stop('ANONYMOUS_ACCESS_NOT_DENIED')
        write_json(gate, {**evidence, 'binding': storage.binding,
                          'checked_at_utc': now().isoformat(), 'readback_verified': True, 'origin': origin, 'cdn': cdn})
        print('[eth-backup] probe passed; activation remains separate', flush=True)


def delete_probe(config, probe_id, storage, uid):
    record = probe_record(config, probe_id)
    if not optional(record):
        raise Stop('PROBE_RECORD_REQUIRED')
    evidence = json.loads(private_file(record, uid, 4096))
    key = object_key(probe_id)
    if not valid_probe_evidence(evidence, probe_id):
        raise Stop('INVALID_PROBE_RECORD')
    meta = storage.head(key)
    if not storage.owned(meta, probe_id, PROBE_KIND) or meta.get('x-amz-meta-sha256') != evidence['sha256']:
        raise Stop('REMOTE_OWNERSHIP_MISMATCH')
    storage.delete(key, meta)
    record.unlink()
    sync_directory(config)
    print(f'[eth-backup] probe deleted id={probe_id}', flush=True)


def scheduled_backup(paths, config=CONFIG, uid=0, build_job=None):
    if build_job is None:
        def build_job():
            return EncryptedBackup(paths, core.policy_at(paths.policy, uid), core.Commands(),
                                   config, uid, remote=RemoteBackup)
    # run() returns the current verified remote ID only after both phases and
    # their retention finish. It holds the backup mutex for all status writes;
    # this hook uses only its return value, never historical on-disk status.
    try:
        completed_id = build_job().run()
    except Exception:
        healthchecks.notify(config, uid, 'failure')
        raise
    healthchecks.notify(config, uid, 'success' if completed_id is not None else 'local-only')


def main():
    args = sys.argv[1:]
    if os.geteuid() != 0 or not (args in ([], ['--probe']) or
                                len(args) == 2 and args[0] == '--delete-probe' and ID.fullmatch(args[1])):
        raise Stop('INVALID_OPERATOR_INVOCATION')
    os.umask(0o077)
    paths = core.Paths()
    if len(sys.argv) == 1:
        scheduled_backup(paths)
        return
    with core.lock(paths.locks / 'eth-postgres-backup.lock', 0):
        if optional(CONFIG / 'backup-remote-enabled'):
            raise Stop('DISABLE_REMOTE_BEFORE_PROBE_OPERATION')
        if args == ['--probe']:
            # Also revoke a prior receipt if tool/config initialization fails.
            invalidate_gate(CONFIG, 0)
        age = Encryption(CONFIG)
        storage = Spaces(CONFIG, age, 0)
        if args == ['--probe']:
            probe(CONFIG, age, storage, 0)
        else:
            delete_probe(CONFIG, args[1], storage, 0)


if __name__ == '__main__':
    try:
        main()
    except ERRORS as error:
        print('[eth-backup] failed reason=' + safe_reason(error, 'BACKUP_FAILED'), file=sys.stderr)
        sys.exit(1)
"""Optional, journal-only heartbeat for the scheduled production backup."""

import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import time

from eth_backup_core import Stop, checked

CURL = Path('/usr/bin/curl')
FLAG = 'backup-healthchecks-enabled'
CONFIG_FILE = 'backup-healthchecks.json'
BASE_URL = re.compile(r'https://hc-ping\.com/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-'
                      r'[89ab][0-9a-f]{3}-[0-9a-f]{12}')
# Leave two seconds of the 20-second envelope for curl spawn/kill/reap.
DISPATCH_BUDGET = 18
ATTEMPT_TIMEOUT = 8
RETRY_DELAY = 1
TEMPORARY_CURL_ERRORS = {5, 6, 7, 18, 28, 52, 55, 56, 92}


def private_bytes(path, uid, limit):
    checked(path, uid, 0o600)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as source:
        info = os.fstat(source.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != uid or (uid == 0 and info.st_gid != 0)
                or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1
                or not 0 < info.st_size <= limit):
            raise Stop('INVALID_MONITOR_FILE')
        data = source.read(limit + 1)
        if len(data) != info.st_size:
            raise Stop('INVALID_MONITOR_FILE')
        return data


def unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate monitoring config key')
    return result


def load_url(config, uid):
    data = json.loads(private_bytes(config / CONFIG_FILE, uid, 1024), object_pairs_hook=unique_object)
    if (not isinstance(data, dict) or set(data) != {'ping_url'}
            or not isinstance(data['ping_url'], str) or not BASE_URL.fullmatch(data['ping_url'])):
        raise Stop('INVALID_MONITOR_CONFIG')
    return data['ping_url']


def attempt(url, remaining):
    timeout = min(ATTEMPT_TIMEOUT, remaining)
    try:
        result = subprocess.run(
            [str(CURL), '--disable', '--config', '-', '--silent', '--proto', '=https',
             '--noproxy', '*', '--request', 'POST', '--connect-timeout', '4',
             '--max-time', f'{timeout:.3f}', '--max-filesize', '128', '--write-out', '\n%{http_code}'],
            input=f'url = "{url}"\n'.encode('ascii'), env={'LC_ALL': 'C'},
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout)
    except subprocess.TimeoutExpired:
        return 'TIMEOUT', True
    except OSError:
        return 'CURL_UNAVAILABLE', False
    body, _, status = result.stdout.rpartition(b'\n')
    if status in (b'408', b'429') or re.fullmatch(rb'5[0-9]{2}', status):
        return 'HTTP_TEMPORARY', True
    if re.fullmatch(rb'[34][0-9]{2}', status):
        return 'HTTP_REJECTED', False
    if result.returncode:
        if result.returncode in (35, 51, 58, 59, 60, 77, 83, 90, 91):
            return 'TLS_ERROR', False
        if result.returncode == 28:
            return 'TIMEOUT', True
        return 'TRANSPORT_ERROR', result.returncode in TEMPORARY_CURL_ERRORS
    if status == b'200' and body == b'OK':
        return 'ACKNOWLEDGED', False
    if status == b'200' and body == b'OK (rate limited)':
        return 'HTTP_TEMPORARY', True
    # Healthchecks can return HTTP 200 for an ignored or unknown check.
    return 'HTTP_REJECTED', False


def deliver(url):
    deadline = time.monotonic() + DISPATCH_BUDGET
    for number in range(2):
        remaining = deadline - time.monotonic()
        if remaining < 0.01:
            return 'DEADLINE'
        reason, retry = attempt(url, remaining)
        if not retry or number == 1:
            return reason
        if deadline - time.monotonic() <= RETRY_DELAY:
            return 'DEADLINE'
        time.sleep(RETRY_DELAY)


def report(event, outcome, reason):
    print(f'[eth-backup-monitor] event={event} outcome={outcome} reason={reason}',
          file=sys.stderr, flush=True)


def notify(config, uid, event):
    """Never expose raw config, curl output or transport exceptions to the caller."""
    try:
        _notify(config, uid, event)
    except Exception:
        # Notification must not replace either outcome of the backup. Even
        # an unexpected transport error may carry private request details.
        report(event, 'failed', 'MONITOR_ERROR')


def _notify(config, uid, event):
    try:
        try:
            (config / FLAG).lstat()
        except FileNotFoundError:
            return  # Default off, including no read of the URL file.
        checked(config, uid, directory=True)
        if private_bytes(config / FLAG, uid, 16) != b'enabled\n':
            raise Stop('INVALID_MONITOR_FLAG')
    except (Stop, OSError):
        report(event, 'failed', 'INVALID_FLAG')
        return
    try:
        url = load_url(config, uid)
    except (Stop, OSError, ValueError, RecursionError):
        report(event, 'failed', 'INVALID_CONFIG')
        return
    if event == 'local-only':
        report(event, 'skipped', 'REMOTE_DISABLED')
        return
    try:
        binary = checked(CURL, uid)
        if not binary.st_mode & stat.S_IXUSR or (uid == 0 and binary.st_gid != 0):
            raise Stop('UNSAFE_CURL')
    except (Stop, OSError):
        report(event, 'failed', 'CURL_UNAVAILABLE')
        return
    reason = deliver(url + ('/fail' if event == 'failure' else ''))
    report(event, 'sent' if reason == 'ACKNOWLEDGED' else 'failed', reason)

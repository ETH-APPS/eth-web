"""Local config and curl fixtures; never ping an external service."""

import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from test_database_backup_offsite import offsite

monitor = offsite.healthchecks
URL = 'https://hc-ping.com/12345678-1234-4123-8123-123456789abc'


class HealthchecksTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=Path(tempfile.gettempdir()).resolve())
        self.addCleanup(folder.cleanup)
        self.config = Path(folder.name) / 'config'
        self.config.mkdir(mode=0o700)
        self.flag = self.config / monitor.FLAG
        self.file = self.config / monitor.CONFIG_FILE
        self.uid = os.geteuid()
        self.set_url(URL)
        self.curl = Path(folder.name) / 'curl-fixture'
        self.curl.touch(mode=0o700)
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.object(monitor, 'CURL', self.curl))
        self.run_curl = stack.enter_context(patch.object(monitor.subprocess, 'run'))
        self.sleep = stack.enter_context(patch.object(monitor.time, 'sleep'))
        self.journal = io.StringIO()
        stack.enter_context(contextlib.redirect_stderr(self.journal))

    def set_url(self, url):
        self.file.write_text(json.dumps({'ping_url': url}))
        self.file.chmod(0o600)

    def enable(self, content=b'enabled\n', mode=0o600):
        self.flag.write_bytes(content)
        self.flag.chmod(mode)

    def notify(self, event='success'):
        monitor.notify(self.config, self.uid, event)
        self.assertNotIn(URL.rsplit('/', 1)[1], self.journal.getvalue())

    def test_default_off_does_not_even_load_url(self):
        with patch.object(monitor, 'load_url') as load:
            self.notify()
            self.notify('failure')
        load.assert_not_called()
        self.run_curl.assert_not_called()
        self.assertEqual(self.journal.getvalue(), '')

    def test_rejects_invalid_flag_without_reading_config(self):
        with patch.object(monitor, 'load_url') as load:
            for content, mode in [(b'enabled', 0o600), (b'enabled\n', 0o644), (b'x' * 17, 0o600)]:
                self.enable(content, mode)
                self.notify()
            self.flag.unlink()
            self.flag.symlink_to(self.file)
            self.notify()
        load.assert_not_called()
        self.run_curl.assert_not_called()
        self.assertEqual(self.journal.getvalue().count('reason=INVALID_FLAG'), 4)

    def test_rejects_invalid_config_and_unsafe_parent(self):
        self.enable()
        rejected = [URL.replace('hc-ping.com', 'example.invalid'), URL.replace('https:', 'http:'),
                    URL.replace('hc-ping.com', 'hc-ping.com:443'), URL.replace('//', '//user@'),
                    'https://healthchecks.io/projects/', 'https://hc-ping.com/<uuid>',
                    'https://hc-ping.com/key/slug', 'https://hc-ping.com/00000000-0000-0000-0000-000000000000']
        rejected += [URL + suffix for suffix in ('/start', '/fail', '/log', '/1', '?create=1', '#fragment', '\n')]
        for url in rejected:
            with self.subTest(url=url):
                self.set_url(url)
                self.notify()
        for contents in ('not-json', '{"ping_url":0}', '{"ping_url":"x","ping_url":"x"}',
                         '{"ping_url":"x","extra":true}', ' ' * 1025):
            self.file.write_text(contents)
            self.notify()
        self.set_url(URL)
        self.file.chmod(0o644)
        self.notify()
        self.file.chmod(0o600)
        extra = self.config / 'second-link'
        os.link(self.file, extra)
        self.notify()
        self.file.unlink()
        self.file.symlink_to(extra)
        self.notify()
        self.assertEqual(self.journal.getvalue().count('reason=INVALID_CONFIG'), len(rejected) + 8)
        self.config.chmod(0o777)
        self.notify()
        self.assertIn('reason=INVALID_FLAG', self.journal.getvalue())
        self.run_curl.assert_not_called()

    def test_post_success_and_failure_keep_secret_only_in_stdin(self):
        self.enable()
        self.run_curl.return_value = subprocess.CompletedProcess([], 0, b'OK\n200')
        for event, suffix in [('success', ''), ('failure', '/fail')]:
            with self.subTest(event=event):
                self.notify(event)
                args, kwargs = self.run_curl.call_args
                argv = args[0]
                self.assertEqual(argv[1:4], ['--disable', '--config', '-'])
                self.assertIn('POST', argv)
                self.assertIn('=https', argv)
                for forbidden in ('--location', '--insecure', '--data', '--user', URL):
                    self.assertNotIn(forbidden, argv)
                self.assertEqual(kwargs['input'], f'url = "{URL}{suffix}"\n'.encode())
                self.assertEqual(kwargs['env'], {'LC_ALL': 'C'})
                self.assertEqual(kwargs['stderr'], subprocess.DEVNULL)
                self.assertIn(f'event={event} outcome=sent reason=ACKNOWLEDGED', self.journal.getvalue())
        self.sleep.assert_not_called()

    def test_transport_mapping_retry_limit_and_redaction(self):
        self.enable()
        for code, output, reason, count in [
            (0, b'OK\n302', 'HTTP_REJECTED', 1), (0, b'bad\n400', 'HTTP_REJECTED', 1),
            (0, b'OK (not found)\n200', 'HTTP_REJECTED', 1),
            (0, b'OK (rate limited)\n200', 'HTTP_TEMPORARY', 2),
            (0, b'bad\n429', 'HTTP_TEMPORARY', 2), (0, b'bad\n503', 'HTTP_TEMPORARY', 2),
            (63, b'\n503', 'HTTP_TEMPORARY', 2), (18, b'\n403', 'HTTP_REJECTED', 1),
            (60, URL.encode(), 'TLS_ERROR', 1), (28, URL.encode(), 'TIMEOUT', 2),
            (6, URL.encode(), 'TRANSPORT_ERROR', 2), (2, URL.encode(), 'TRANSPORT_ERROR', 1),
        ]:
            with self.subTest(reason=reason, code=code, output=output):
                self.run_curl.reset_mock()
                self.sleep.reset_mock()
                self.journal.truncate(0)
                self.journal.seek(0)
                self.run_curl.return_value = subprocess.CompletedProcess([], code, output)
                self.notify()
                self.assertEqual(self.run_curl.call_count, count)
                self.assertEqual(self.sleep.call_count, count - 1)
                self.assertIn(f'outcome=failed reason={reason}', self.journal.getvalue())
        for error, reason in [(subprocess.TimeoutExpired(URL, 8, output=URL), 'TIMEOUT'),
                              (RuntimeError(URL), 'MONITOR_ERROR')]:
            self.run_curl.side_effect = error
            self.notify('failure')
            self.assertIn(f'event=failure outcome=failed reason={reason}', self.journal.getvalue())

    def test_retry_uses_remaining_deadline_and_can_recover(self):
        self.run_curl.side_effect = [subprocess.CompletedProcess([], 0, b'\n429'),
                                     subprocess.CompletedProcess([], 0, b'OK\n200')]
        with patch.object(monitor.time, 'monotonic', side_effect=[0, 0, 12, 13]):
            self.assertEqual(monitor.deliver(URL), 'ACKNOWLEDGED')
        self.assertEqual([call.kwargs['timeout'] for call in self.run_curl.call_args_list], [8, 5])
        self.run_curl.reset_mock(side_effect=True)
        self.run_curl.return_value = subprocess.CompletedProcess([], 28, b'')
        with patch.object(monitor.time, 'monotonic', side_effect=[0, 0, 17.5]):
            self.assertEqual(monitor.deliver(URL), 'DEADLINE')
        self.run_curl.assert_called_once()

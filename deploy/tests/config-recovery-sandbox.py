"""Package rejection checks in the Linux sandbox; literal roundtrip on local Compose."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


def storage_history():
    """Read real helper outputs in the Docker/Git-stub Linux sandbox only."""
    assert os.geteuid() == 0 and not Path('/var/run/docker.sock').exists()
    source = Path(__file__).parents[1] / 'ops/storage/lifecycle.py'
    spec = importlib.util.spec_from_file_location('storage_history_check', source)
    storage = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = storage
    spec.loader.exec_module(storage)
    terminal, held = 0, 0
    root = Path('/var/lib/eth-release/config-recovery')
    for scope in ('staging', 'production'):
        for component in ('cms', 'web', 'crm'):
            base = root / scope / component
            if not base.exists():
                continue
            for folder in base.iterdir():
                if not storage.RECOVERY_ATTEMPT.fullmatch(folder.name):
                    continue
                with storage.recovery_dir(None, str(base)) as parent, \
                     storage.recovery_dir(parent, folder.name, private=True) as descriptor:
                    records, _, _ = storage.historical_attempt(
                        descriptor, folder.name, scope, component, set(os.listdir(descriptor)), {})
                    if (folder / 'result.json').exists():
                        assert records is not None
                        terminal += 1
                    else:
                        assert records is None
                        held += 1
    print(f'PASS storage classification of actual helper output terminal={terminal} held={held}')


def compose_roundtrip(project):
    docker = ['docker', '--host', 'unix:///var/run/docker.sock']
    subprocess.run([*docker, 'compose', 'version'], check=True)
    assert project.startswith('eth-config-test-') and project.replace('-', '').isalnum()
    literal = ' $X ${Y} $$ $$Z # = "quotes" \'single\' \\slash 水\nnext\n '
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'compose.json'
        image_id = subprocess.check_output([*docker, 'image', 'inspect', '--format', '{{.Id}}', 'node:24-slim'], text=True).strip()
        path.write_text(json.dumps({'services': {'probe': {
            'image': image_id, 'network_mode': 'none', 'command': ['node', '-e', 'setInterval(()=>{},1000)'],
            'environment': {'SYNTHETIC_LITERAL': literal.replace('$', '$$')},
        }}}))
        cmd = [*docker, 'compose', '--project-name', project, '--env-file', '/dev/null', '--file', str(path)]
        def run(*args):
            return subprocess.check_output([*cmd, *args], stderr=subprocess.DEVNULL)
        try:
            resolved = json.loads(run('config', '--format', 'json'))
            assert resolved['services']['probe']['environment']['SYNTHETIC_LITERAL'] == literal.replace('$', '$$')
            for _ in range(2):
                run('up', '--detach', '--no-build', '--pull', 'never', '--no-deps', '--force-recreate', 'probe')
                assert run('exec', '-T', 'probe', 'node', '-p', 'JSON.stringify(process.env.SYNTHETIC_LITERAL)').strip() == json.dumps(literal, ensure_ascii=False).encode()
                item = json.loads(subprocess.check_output([*docker, 'inspect', f'{project}-probe-1']))[0]
                assert item['Image'] == image_id and item['HostConfig']['NetworkMode'] == 'none'
                assert 'SYNTHETIC_LITERAL=' + literal in item['Config']['Env']
        finally:
            run('rm', '--force', '--stop', 'probe')
        assert not subprocess.check_output([*docker, 'ps', '-aq', '--filter', 'label=com.docker.compose.project=' + project]).strip()
    print('PASS real Compose literal env/config/image roundtrip and cleanup')


class PackageTests(unittest.TestCase):
    def setUp(self):
        assert not Path('/var/run/docker.sock').exists()
        import shutil
        self.root = Path('/var/lib/eth-release')
        shutil.rmtree(self.root, ignore_errors=True)
        self.root.mkdir(mode=0o750)
        self.base = self.root / 'config-recovery/staging/crm'
        result = self.invoke('allocate')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.attempt = result.stdout.strip()
        self.assertRegex(self.attempt, r'^[0-9a-f]{32}$')
        self.folder = self.base / self.attempt
        self.snapshot = self.folder / 'snapshot'
        self.snapshot.mkdir(mode=0o700)
        self.write(self.folder / 'candidate.json', {})
        self.model = self.snapshot / 'compose.json'
        self.write(self.model, {'services': {}, 'networks': {}, 'name': 'eth-crm-staging'})
        self.manifest = self.snapshot / 'manifest.json'
        self.write(self.manifest, {
            'version': 1, 'scope': 'staging', 'component': 'crm', 'project': 'eth-crm-staging',
            'services': ['crm-staging'], 'attempt': self.attempt, 'role': 'snapshot', 'status': 'captured',
            'sourceSha': 'a' * 40, 'baseline': {}, 'checksum': hashlib.sha256(self.model.read_bytes()).hexdigest(),
        })

    def write(self, path, obj):
        path.write_text(json.dumps(obj))
        path.chmod(0o600)

    def invoke(self, *args, body='recovery_engine "$@"', component='crm', stub_path=None):
        script = '''set -euo pipefail
source "$1"
STATE_ROOT=/var/lib/eth-release SCOPE=staging component="$2" PROJECT_NAME="eth-$2-staging" TARGET_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
shift 2
ln -sf /usr/local/bin/python3 /usr/bin/python3
''' + body + '\n'
        path = '/usr/local/bin:/usr/bin:/bin'
        if stub_path is not None:
            path = f'{stub_path}:{path}'
        common = os.environ.get('RECOVERY_TEST_COMMON', '/work/deploy/release/lib/common.sh')
        result = subprocess.run(['/usr/bin/env', '-i', f'PATH={path}', '/bin/bash', '-s', '--',
                                 common, component, *args], input=script, capture_output=True, text=True, timeout=30)
        self.assertNotIn('SECRET_SENTINEL', result.stderr + result.stdout)
        return result

    capture = 'result="$(recovery_engine "$@")" || exit "$?"\nprintf "%s\\n" "$result"'

    def test_allocate_command_substitution(self):
        result = self.invoke('allocate', body=self.capture)
        self.assertEqual(result.returncode, 0, result.stderr)
        attempt = result.stdout.strip()
        self.assertRegex(attempt, r'^[0-9a-f]{32}$')
        self.assertNotEqual(attempt, self.attempt)
        self.assertEqual((self.base / attempt).stat().st_mode & 0o777, 0o700)

    def test_origin_command_substitution(self):
        for expected in ('template', 'current'):
            if expected == 'current':
                self.write(self.base / 'current.json', {'role': 'snapshot', 'attempt': self.attempt})
            result = self.invoke('origin', self.attempt, body=self.capture)
            self.assertEqual((result.returncode, result.stdout, result.stderr), (0, expected + '\n', ''))

    def test_predecessor_command_substitution(self):
        # Successful empty predecessor is bootstrap, not a lost error/status.
        # The launcher scenarios exercise populated CMS and CRM predecessors.
        with tempfile.TemporaryDirectory() as tmp:
            docker = Path(tmp) / 'docker'
            docker.write_text('#!/bin/sh\n[ "$1" = ps ] && [ "$2" = --all ]\n')
            docker.chmod(0o700)
            for component, services in (('cms', ['api', 'cms']), ('crm', ['crm-staging'])):
                with self.subTest(component=component):
                    project = f'eth-{component}-staging'
                    folder = self.root / 'config-recovery/staging' / component / self.attempt
                    if component == 'cms':
                        folder.mkdir(parents=True, mode=0o700)
                        (folder / 'snapshot').mkdir(mode=0o700)
                        self.write(folder / 'candidate.json', {})
                        model = folder / 'snapshot/compose.json'
                        self.write(model, {'services': {}, 'networks': {}, 'name': project})
                        manifest = json.loads(self.manifest.read_bytes())
                        self.write(folder / 'snapshot/manifest.json', dict(manifest, component=component,
                                   project=project, services=services, checksum=hashlib.sha256(model.read_bytes()).hexdigest()))
                    body = '''declare -A RECOVERY_ATTEMPTS=([$component]="$1")
result="$(recovery_predecessor)" || exit "$?"
printf '%s\\n' "$result"'''
                    result = self.invoke(self.attempt, body=body, component=component, stub_path=tmp)
                    self.assertEqual((result.returncode, result.stdout, result.stderr), (0, '\n', ''))

    def test_json_pipe_and_engine_failure_status(self):
        body = '''result="$(cat <<'JSON' | recovery_engine "$@"
{"name":"eth-crm-staging","services":{"crm-staging":{"environment":{"SYNTHETIC":"SECRET_SENTINEL"},"networks":{"gateway":{"aliases":["crm-staging"]}}}},"networks":{"gateway":{"name":"eth-web_default"}}}
JSON
)" || exit "$?"
printf '%s' "$result"'''
        result = self.invoke('inputs', body=body)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, '', ''))
        result = self.invoke('inputs', body=body.replace('eth-crm-staging', 'wrong-project'))
        self.assertEqual((result.returncode, result.stdout), (1, ''))
        self.assertIn('configuration recovery:', result.stderr)
        result = self.invoke('origin', '../SECRET_SENTINEL', body=self.capture)
        self.assertEqual((result.returncode, result.stdout), (1, ''))
        self.assertIn('invalid recovery identity', result.stderr)

    def rejects(self, message, *args):
        result = self.invoke(*args)
        self.assertEqual(result.returncode, 1)
        self.assertIn(message, result.stderr)

    def test_checksum(self):
        self.model.write_text('SECRET_SENTINEL')
        self.rejects('checksum differs', 'replay', self.attempt)

    def test_incomplete(self):
        self.manifest.unlink()
        self.rejects('incomplete recovery package', 'replay', self.attempt)

    def test_symlink(self):
        self.model.unlink()
        self.model.symlink_to('/dev/null')
        self.rejects('unsafe recovery path', 'replay', self.attempt)

    def test_hardlink(self):
        os.link(self.model, self.folder / 'linked.json')
        self.rejects('unsafe recovery path', 'replay', self.attempt)

    def test_wrong_scope(self):
        content = json.loads(self.manifest.read_text())
        content['scope'] = 'production'
        self.write(self.manifest, content)
        self.rejects('scope or identity differs', 'replay', self.attempt)

    def test_path_traversal(self):
        self.rejects('invalid recovery identity', 'replay', '../production')

    def test_interrupted_swap(self):
        self.write(self.base / 'in-flight.json', {'attempt': self.attempt, 'status': 'rollback-incomplete'})
        self.rejects('incomplete previous swap', 'allocate')

    def test_parent_symlink(self):
        self.base.rename(self.base.with_name('moved'))
        self.base.symlink_to('moved', target_is_directory=True)
        self.rejects('unsafe recovery path', 'allocate')


if __name__ == '__main__':
    os.umask(0o077)
    if len(sys.argv) == 3 and sys.argv[1] == '--compose':
        compose_roundtrip(sys.argv[2])
    elif sys.argv[1:] == ['--storage-history']:
        storage_history()
    else:
        unittest.main(verbosity=2)

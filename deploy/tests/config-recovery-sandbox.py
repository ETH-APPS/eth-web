"""Package rejection checks in the Linux sandbox; literal roundtrip on local Compose."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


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
        self.attempt = self.invoke('allocate').stdout.strip()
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

    def invoke(self, *args):
        result = subprocess.run(['bash', '-c', '''source /work/deploy/release/lib/common.sh
STATE_ROOT=/var/lib/eth-release SCOPE=staging component=crm PROJECT_NAME=eth-crm-staging TARGET_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
ln -sf /usr/local/bin/python3 /usr/bin/python3
recovery_engine "$@"''', '_', *args], capture_output=True, text=True)
        self.assertNotIn('SECRET_SENTINEL', result.stderr + result.stdout)
        return result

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
    else:
        unittest.main(verbosity=2)
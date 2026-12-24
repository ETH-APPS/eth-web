"""Real Compose name/replay and DNS fixture; never uses deployment names on Docker."""
from contextlib import ExitStack
import json
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
import uuid


class ContainerNameRuntime(unittest.TestCase):
    def test_compose_names_and_routes_across_recreate_and_replay(self):
        prefix = 'eth-name-test-' + uuid.uuid4().hex[:12]
        docker = ['docker', '--host', 'unix:///var/run/docker.sock']
        label = 'eth.fixture.run=' + prefix

        def run(*args):
            return subprocess.check_output([*docker, *args], timeout=45, text=True).strip()

        def inspect(name):
            return json.loads(run('inspect', '--type', 'container', name))[0]

        image = run('image', 'inspect', '--format', '{{.Id}}', 'node:24-slim')
        with ExitStack() as cleanup, tempfile.TemporaryDirectory() as directory:
            for kind in ('volume', 'network'):
                cleanup.callback(lambda kind=kind: self.assertFalse(run(kind, 'ls', '-q', '--filter', 'label=' + label)))
            cleanup.callback(lambda: self.assertFalse(run('ps', '-aq', '--filter', 'label=' + label)))
            nets = {key: prefix + '-' + key for key in ('gateway', 'egress', 'internal')}
            for net in nets.values():
                ident = run('network', 'create', '--internal', '--label', label, net)
                cleanup.callback(run, 'network', 'rm', ident)

            def listener(port, message):
                return ['node', '-e', f"require('http').createServer((q,r)=>r.end('{message}')).listen({port})"]

            # These protected fixtures are deliberately outside the app project.
            fixed = {}
            for service, network, command in (
                ('postgres', nets['internal'], listener(5432, 'postgres-fixture')),
                ('cloudflared', nets['gateway'], ['node', '-e', 'setInterval(()=>{},1000)']),
            ):
                ident = run('run', '-d', '--rm', '--pull', 'never', '--label', label,
                            '--name', prefix + '-old-' + service, '--network', network, '--network-alias', service,
                            image, *command)
                cleanup.callback(run, 'rm', '-f', ident)
                fixed[service] = inspect(ident)

            project = prefix + '-apps'
            file = Path(directory) / 'compose.json'
            compose = ('compose', '--project-name', project, '--env-file', '/dev/null', '--file', str(file))
            routes = {'web': 'web', 'staging-web': 'web-staging', 'cms-prod': 'cms-production',
                      'cms-stage': 'cms-staging', 'crm-production': 'crm-production', 'crm-staging': 'crm-staging'}
            services = {
                svc: dict(image=image, command=listener(3000, route), labels=[label],
                          networks={'gateway': {'aliases': [route]}})
                for svc, route in routes.items()
            }
            services['web']['networks']['egress'] = {}
            services['api'] = dict(image=image, command=listener(3001, 'api-fixture'), labels=[label],
                                   networks={'internal': {}, 'egress': {}})
            legacy = dict(name=project, services=services,
                          networks={key: dict(name=net, external=True) for key, net in nets.items()})
            named = json.loads(json.dumps(legacy))
            for service, data in named['services'].items():
                data['container_name'] = f'{prefix}-new-{service}-1'

            def remove_apps():
                ids = run('ps', '-aq', '--filter', 'label=' + label,
                          '--filter', 'label=com.docker.compose.project=' + project).splitlines()
                if ids:
                    run('rm', '-f', *ids)

            cleanup.callback(remove_apps)

            def probe(container, host, port, expected):
                script = ('fetch(process.argv[1],{signal:AbortSignal.timeout(1000)})'
                          '.then(r=>r.text()).then(t=>process.exit(t===process.argv[2]?0:1))'
                          '.catch(()=>process.exit(1))')
                for _ in range(24):
                    result = subprocess.run([*docker, 'exec', container, 'node', '-e', script,
                                             f'http://{host}:{port}', expected], timeout=5)
                    if result.returncode == 0:
                        return
                    time.sleep(.25)
                self.fail(f'fixture route {host}:{port} did not return {expected}')

            previous = {}
            for model in (legacy, named, legacy, named, named):
                file.write_text(json.dumps(model))
                resolved = json.loads(run(*compose, 'config', '--format', 'json'))
                self.assertEqual(resolved['name'], project)
                run(*compose, 'up', '-d', '--no-build', '--pull', 'never', '--no-deps',
                    '--force-recreate', *services)
                for service, data in model['services'].items():
                    name = data.get('container_name', f'{project}-{service}-1')
                    current = inspect(name)
                    self.assertNotEqual(current['Id'], previous.get(service))
                    previous[service] = current['Id']
                    self.assertEqual(current['Image'], image)
                    self.assertEqual(current['Config']['Labels']['com.docker.compose.project'], project)
                    self.assertEqual(current['Config']['Labels']['com.docker.compose.service'], service)
                    self.assertIn(current['Config']['Hostname'], (name, current['Id'][:12]))
                    for key, endpoint in data['networks'].items():
                        aliases = current['NetworkSettings']['Networks'][nets[key]]['Aliases']
                        self.assertEqual(set(aliases), {service, name, *endpoint.get('aliases', [])})
                for service, protected in fixed.items():
                    self.assertEqual(inspect(protected['Name'].lstrip('/'))['Id'], protected['Id'], service)
                for route in routes.values():
                    probe(fixed['cloudflared']['Id'], route, 3000, route)
                probe(previous['web'], 'api', 3001, 'api-fixture')
                probe(previous['api'], 'postgres', 5432, 'postgres-fixture')


if __name__ == '__main__':
    unittest.main(verbosity=2)
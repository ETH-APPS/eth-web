"""Resolve dummy configurations only; do not contact the Docker daemon."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
BASELINE = 'ca986495bacf9709ac8afc24260f84301a9c8223'
BEFORE_NAMES = '674e5f13f2f0879f6443b3a885105b2e932bfa38'


def old_source(name):
    return subprocess.check_output(['git', 'show', f'{BASELINE}:deploy/{name}'], cwd=ROOT, text=True)


class ComposeParity(unittest.TestCase):
    def test_resolved_projects_and_tunnel(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / '.env').write_text('IMAGE_TAG=wrong\nCOMPOSE_PROFILES=*\n')
            (folder / 'ducking.env').write_text('NUXT_DUCKING_SIGNING_SECRET=fixture-web\n')
            (folder / 'recaptcha-production.env').write_text('NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY=fixture-production-site-key\n')
            for name in ('postgres', 'api', 'cms'):
                (folder / f'{name}.env').write_text(f'DUMMY={name}\n')

            def resolved(project, env, files, profile=None, quiet=False, unresolved=False):
                standalone = shutil.which('docker-compose')
                args = ([standalone] if standalone else ['docker', 'compose']) + [
                    '--project-name', project, '--env-file', '/dev/null']
                if profile:
                    args += ['--profile', profile]
                for file in files:
                    args += ['--file', str(file)]
                result = subprocess.check_output(args + ['config'] + (['--no-env-resolution'] if unresolved else []) + ['--format', 'json'], cwd=folder,
                                                 env={'PATH': os.environ['PATH'], 'HOME': os.environ['HOME'], **env},
                                                 stderr=subprocess.DEVNULL if quiet else None)
                return json.loads(result)

            def effective(model):
                # Compare only resources attached to active services, not inert top-level declarations.
                networks, volumes = set(), set()
                for service in model['services'].values():
                    service.pop('profiles', None)
                    networks.update(service.get('networks', {}))
                    volumes.update(v['source'] for v in service.get('volumes', []) if v['type'] == 'volume')
                for key, used in [('networks', networks), ('volumes', volumes)]:
                    model[key] = {k: v for k, v in model.get(key, {}).items() if k in used}
                return model

            config = ROOT / 'deploy/compose/apps.compose.yaml'
            before = folder / 'apps-before-names.yaml'
            before.write_bytes(subprocess.check_output(['git', 'show', f'{BEFORE_NAMES}:deploy/compose/apps.compose.yaml'], cwd=ROOT))
            for scope in ('staging', 'production'):
                for app in ('cms', 'web', 'crm'):
                    with self.subTest(app=app, scope=scope):
                        profile = app if app == 'cms' else f'{app}-{scope}'
                        legacy_name = 'web' if profile == 'web-production' else profile
                        project = f'eth-{legacy_name}' if app != 'cms' else f'eth-cms-{scope}'
                        legacy = folder / f'{legacy_name}.yaml'
                        text = old_source(f'{legacy_name}.compose.yaml')
                        legacy.write_text(text.replace('/etc/eth-web/staging/ducking.env', str(folder / 'ducking.env')))
                        env = {'IMAGE_TAG': '0123456789ab'}
                        prefix = 'eth-prod' if scope == 'production' else 'eth-staging'
                        if app == 'cms':
                            env.update({f'{name.upper()}_ENV_FILE': str(folder / f'{name}.env') for name in ('postgres', 'api', 'cms')})
                            env['CMS_NETWORK_ALIAS'] = f'cms-{scope}'
                            env['CMS_CONTAINER_PREFIX'] = prefix
                        if app == 'web':
                            env['ARTICLE_NETWORK'] = f'eth-cms-{scope}_egress'
                            if scope == 'staging':
                                env['WEB_STAGING_ENV_FILE'] = str(folder / 'ducking.env')
                                env['WEB_STAGING_CAPTCHA_ENV_FILE'] = str(folder / 'recaptcha.env')
                            else:
                                env.update(NUXT_PUBLIC_SITE_URL='https://fixture.example', NUXT_DUCKING_SIGNING_SECRET='dummy')
                                env['WEB_PRODUCTION_CAPTCHA_ENV_FILE'] = str(folder / 'recaptcha-production.env')
                        if app == 'crm':
                            host = 'crm' if scope == 'production' else profile
                            crm_env = {'NUXT_API_BASE_URL': 'http://api:3001',
                                       'NUXT_CRM_ORIGIN': f'https://{host}.ethcargoindo.com',
                                       'NUXT_APP_SECRET': f'synthetic-{scope}-' + 'x' * 32}
                            path = folder / f'{profile}.env'
                            default = resolved(project, env, [config], profile, unresolved=True)
                            self.assertEqual(default['services'][profile]['env_file'][0]['path'], f'/etc/eth-crm/{scope}/crm.env')
                            path.write_text(''.join(f'{key}={value}\n' for key, value in crm_env.items()))
                            env[f'CRM_{scope.upper()}_ENV_FILE'] = str(path)
                        expected = resolved(project, env, [legacy])
                        actual = resolved(project, env, [config], profile)
                        self.assertEqual(actual['name'], project)
                        names = ({'api': 'api', 'cms': 'cms', 'postgres': 'postgres'} if app == 'cms'
                                 else {'staging-web' if profile == 'web-staging' else legacy_name: app})
                        self.assertEqual({name: svc.pop('container_name') for name, svc in actual['services'].items()
                                          if 'container_name' in svc},
                                         {service: f'{prefix}-{suffix}-1' for service, suffix in names.items()})
                        if app == 'crm':
                            self.assertEqual(actual['services'][profile].pop('environment'), crm_env)
                            net = f'{profile}-api'
                            self.assertEqual(set(actual['services'][profile]['networks']), {'gateway', net})
                            self.assertEqual(actual['networks'][net]['name'], f'eth-cms-{scope}_egress')
                            self.assertTrue(actual['networks'].pop(net)['external'])
                            actual['services'][profile]['networks'].pop(net)
                            path.unlink()
                            with self.assertRaises(subprocess.CalledProcessError):
                                resolved(project, env, [config], profile, quiet=True)
                        self.assertEqual(actual, resolved(project, env, [before], profile))
                        if app == 'web' and scope == 'production':
                            production = actual['services']['web']
                            self.assertEqual(production['environment'].pop('NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY'), 'fixture-production-site-key')
                        self.assertEqual(effective(actual), effective(expected))
                        if app == 'web' and scope == 'production':
                            (folder / 'recaptcha-production.env').unlink()
                            with self.assertRaises(subprocess.CalledProcessError):
                                resolved(project, env, [config], profile, quiet=True)
                        if app == 'web' and scope == 'staging':
                            production_captcha = folder / 'recaptcha-production.env'
                            production_captcha.unlink()
                            resolved(project, env, [config], profile)
                            production_captcha.write_text('NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY=fixture-production-site-key\n')
                            captcha_file = folder / 'recaptcha.env'
                            captcha_file.write_text('NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY=fixture-site-key\n')
                            staging = resolved(project, env, [config], profile)['services']['staging-web']
                            self.assertEqual(staging['environment']['NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY'], 'fixture-site-key')
                            self.assertEqual(staging['environment']['NUXT_DUCKING_SIGNING_SECRET'], 'fixture-web')
                            captcha_file.unlink()
                        if app == 'cms':
                            self.assertEqual(actual['volumes']['postgres_data']['name'], f'{project}_postgres_data')

            old = []
            for name in ('named-tunnel.compose.yaml', 'named-tunnel.http2.compose.yaml'):
                path = folder / name
                path.write_text(old_source(name))
                old.append(path)
            project = 'eth-web-named-tunnel'
            actual = resolved(project, {}, [ROOT / 'deploy/compose/tunnel.compose.yaml'])
            self.assertEqual(actual['services']['cloudflared'].pop('container_name'), 'eth-shared-cloudflared-1')
            expected = resolved(project, {}, old)
            command = expected['services']['cloudflared']['command']
            self.assertEqual(command.count('--protocol'), 1)
            protocol = command.index('--protocol') + 1
            self.assertEqual(command[protocol], 'http2')
            self.assertEqual(actual['services']['cloudflared']['command'][protocol], 'quic')
            # Only transport differs from the historical HTTP/2 configuration;
            # the existing container-name assertion above remains separate.
            command[protocol] = 'quic'
            self.assertEqual(expected, actual)

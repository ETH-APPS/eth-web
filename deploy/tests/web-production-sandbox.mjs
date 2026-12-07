// Exercise the production Bash helper in isolated Linux with fake external
// boundaries. The sandbox has neither network nor access to the host Docker socket.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const sha = 'a'.repeat(40)
const tag = sha.slice(0, 12)
const oldTag = 'b'.repeat(12)
const sameImage = scenario.startsWith('same_') || scenario === 'already_deployed'
const secret = 'sandbox-gateway-signing-secret-never-log'
const oldSecret = 'sandbox-legacy-signing-secret-never-log'
const configHash = 'c'.repeat(64)
const helperPath = '/usr/local/sbin/deploy-eth-web'
const initial = {
  scenario, sha, tag, oldTag, secret, oldSecret, configHash, mutations: [], probes: [],
  images: { [`eth-web-web:${tag}`]: sha, [`eth-web-web:${oldTag}`]: 'b'.repeat(40) },
  containers: {
    web: { id: 'old-web', project: 'eth-web', service: 'web', healthy: true,
      image: `eth-web-web:${sameImage ? tag : oldTag}`,
      signingSecret: sameImage ? secret : oldSecret,
      api: scenario !== 'same_missing_api_url', network: scenario !== 'same_wrong_network', cross: false,
      configHash: scenario === 'same_config_changed' ? 'd'.repeat(64) : configHash },
    tunnel: { id: 'tunnel', project: 'eth-web-named-tunnel', service: 'cloudflared' },
  },
}
if (['build_upgrade', 'build_no_space'].includes(scenario)) delete initial.images[`eth-web-web:${tag}`]
fs.mkdirSync('/test/bin', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify(initial))
let helper = fs.readFileSync('/work/deploy/deploy-web.sh', 'utf8')
helper = helper.replace("export PATH='/usr/local/sbin:", "export PATH='/test/bin:/usr/local/sbin:")
  .replace("PATH='/usr/bin:/bin'", "PATH='/test/bin:/usr/local/bin:/usr/bin:/bin'")
fs.writeFileSync(helperPath, helper, { mode: 0o755 })
fs.mkdirSync('/etc/eth-web', { recursive: true })
fs.copyFileSync('/work/deploy/web.compose.yaml', '/etc/eth-web/web.compose.yaml')
fs.writeFileSync('/etc/eth-web/site-url', 'https://ethcargoindo.com\n', { mode: 0o600 })
fs.writeFileSync('/etc/eth-web/ducking-signing-secret', oldSecret + '\n', { mode: 0o600 })
const gatewaySecretPath = '/etc/eth-web/ducking-signing-secret-gateway'
fs.writeFileSync(gatewaySecretPath, secret + '\n', { mode: 0o600 })
if (scenario === 'missing_gateway_secret') fs.unlinkSync(gatewaySecretPath)
if (scenario === 'wrong_gateway_secret_mode') fs.chmodSync(gatewaySecretPath, 0o644)
fs.mkdirSync('/opt/eth-web/.git', { recursive: true })
assert.equal(spawnSync('/usr/sbin/useradd', ['--create-home', '--user-group', 'ethapps']).status, 0)
fs.mkdirSync('/home/ethapps/.ssh', { recursive: true })
for (const file of ['eth-web-deploy', 'known_hosts']) fs.writeFileSync(`/home/ethapps/.ssh/${file}`, 'fake')
fs.writeFileSync('/test/bin/runuser', '#!/bin/sh\nshift 3\nexec "$@"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/df', '#!/bin/sh\nfree=100000000\nif test "$SCENARIO:$1" = build_no_space:-Pk; then free=0; fi\nprintf "Filesystem blocks used available capacity mount\\nsandbox 200000000 100 %s 1%% /\\n" "$free"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/git', `#!/usr/local/bin/node
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'));
const args = process.argv.slice(4);
if (args[0] === 'fetch' || args[0] === 'status') process.exit(0);
if (args[0] === 'rev-parse') { console.log(args.includes('--short=12') ? state.tag : state.scenario === 'moved_revision' ? 'c'.repeat(40) : state.sha); process.exit(0); }
if (args[0] === 'worktree') {
  const dir = args.at(-2);
  fs.mkdirSync(dir + '/deploy', { recursive: true });
  fs.writeFileSync(dir + '/.git', 'fake worktree');
  process.exit(0);
}
throw new Error('Unexpected Git boundary: ' + args);
`, { mode: 0o755 })
fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const fs = require('node:fs');
const file = '/test/state.json';
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
const save = () => fs.writeFileSync(file, JSON.stringify(state));
if (args[0] === 'info') { console.log('/test'); process.exit(0); }
if (args[0] === 'builder' && args[1] === 'prune') {
  if (args.includes('--help')) console.log('--max-used-space --min-free-space --reserved-space');
  process.exit(0);
}
if (args[0] === 'build') {
  state.mutations.push('build'); state.images[value('--tag')] = state.sha; save(); process.exit(0);
}
if (args[0] === 'network' && args[1] === 'inspect') process.exit(state.scenario === 'missing_article_network' && args.at(-1) === 'eth-cms-production_egress' ? 1 : 0);
if (args[0] === 'ps') {
  const filters = args.filter((arg, i) => args[i - 1] === '--filter');
  const project = filters.find(arg => arg.startsWith('label=com.docker.compose.project=')).split('=').at(-1);
  const service = filters.find(arg => arg.startsWith('label=com.docker.compose.service=')).split('=').at(-1);
  for (const item of Object.values(state.containers)) if (item.project === project && item.service === service) console.log(item.id);
  process.exit(0);
}
if (args[0] === 'inspect') {
  const item = Object.values(state.containers).find(item => item.id === args.at(-1));
  if (!item) process.exit(1);
  const format = value('--format');
  if (format.includes('.State.Status')) console.log('running ' + (item.healthy ? 'healthy' : 'unhealthy'));
  else if (format.includes('.State.Health')) console.log(item.healthy ? 'healthy' : 'unhealthy');
  else if (format.includes('.Config.Image')) console.log(item.image);
  else if (format.includes('.Config.Env')) console.log('NUXT_PUBLIC_SITE_URL=https://ethcargoindo.com\\nNUXT_DUCKING_SIGNING_SECRET=' + item.signingSecret + (item.api ? '\\nNUXT_API_BASE_URL=http://api:3001' : ''));
  else if (format.includes('config-hash')) console.log(item.configHash);
  else if (format.includes('eth-cms-production_egress')) { if (item.network) console.log('connected'); }
  else if (format.includes('eth-cms-staging_egress')) { if (state.scenario === 'network_inspect_failure' && item.image.endsWith(state.tag)) process.exit(1); if (item.cross) console.log('connected'); }
  else throw new Error('Unexpected inspect format: ' + format);
  process.exit(0);
}
if (args[0] === 'exec') {
  if (args[1] !== state.containers.web.id || args[2] !== 'node') throw new Error('Wrong web probe target');
  const path = args.at(-1);
  if (path === '/favicon-eth.png') process.exit(0);
  if (!['/api/article-homepage', '/artikel'].includes(path)) throw new Error('Unexpected article probe');
  state.probes.push(path); save();
  const candidate = state.containers.web.image.endsWith(state.tag);
  const fail = candidate && ((path === '/api/article-homepage' && ['article_homepage_failure', 'same_articles_fail'].includes(state.scenario))
    || (path === '/artikel' && state.scenario === 'article_page_failure')
    || state.scenario === 'article_redirect');
  process.exit(fail ? 1 : 0);
}
if (args[0] === 'image' && args[1] === 'inspect') {
  const image = state.images[args.at(-1)]; if (!image) process.exit(1);
  if (args.includes('--format')) console.log(image);
  process.exit(0);
}
if (args[0] === 'compose') {
  if (value('--project-name') !== 'eth-web') throw new Error('Wrong project');
  const target = process.env.IMAGE_TAG;
  const signingSecret = process.env.NUXT_DUCKING_SIGNING_SECRET;
  if (signingSecret !== (target === state.tag ? state.secret : state.oldSecret)) throw new Error('Wrong signing secret for image');
  const command = args[args.indexOf('--file') + 2];
  if (command === 'config') { if (args.includes('--hash')) console.log('web ' + state.configHash); process.exit(0); }
  if (command === 'up' && args.at(-1) === 'web') {
    const candidate = target === state.tag;
    state.containers.web = { id: 'web-' + state.mutations.length, project: 'eth-web', service: 'web',
      image: 'eth-web-web:' + target, healthy: true, configHash: state.configHash,
      signingSecret,
      api: !(candidate && state.scenario === 'invalid_api_url'),
      network: !(candidate && state.scenario === 'wrong_api_network'),
      cross: candidate && state.scenario === 'cross_environment_network' };
    state.mutations.push('up-' + target); save(); process.exit(0);
  }
}
throw new Error('Unexpected Docker boundary: ' + args);
`, { mode: 0o755 })
const result = spawnSync('/bin/bash', [helperPath], { input: sha + '\n', encoding: 'utf8', timeout: 30_000 })
const output = result.stdout + result.stderr
const final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
assert(!output.includes(secret) && !output.includes(oldSecret), 'secret leaked to output')
assert.deepEqual(final.containers.tunnel, initial.containers.tunnel)
const success = ['upgrade', 'build_upgrade', 'already_deployed', 'same_missing_api_url', 'same_wrong_network', 'same_config_changed'].includes(scenario)
if (success) {
  assert.equal(result.status, 0, output)
  assert.deepEqual(final.probes, ['/api/article-homepage', '/artikel'])
  assert.equal(final.containers.web.image, `eth-web-web:${tag}`)
  assert.equal(final.containers.web.signingSecret, secret)
  assert.equal(final.containers.web.api, true)
  assert.equal(final.containers.web.network, true)
  assert.equal(final.containers.web.cross, false)
  assert.deepEqual(final.mutations, scenario === 'already_deployed' ? [] : scenario === 'build_upgrade' ? ['build', 'up-' + tag] : ['up-' + tag])
} else {
  assert.notEqual(result.status, 0, output)
  if (['same_articles_fail', 'missing_article_network', 'moved_revision', 'build_no_space', 'missing_gateway_secret', 'wrong_gateway_secret_mode'].includes(scenario)) {
    assert.deepEqual(final.mutations, [])
    assert.deepEqual(final.containers.web, initial.containers.web)
  } else {
    assert.equal(final.containers.web.image, `eth-web-web:${oldTag}`)
    assert.equal(final.containers.web.signingSecret, oldSecret)
    assert.deepEqual(final.mutations, ['up-' + tag, 'up-' + oldTag])
    assert(output.includes('rollback succeeded'), output)
  }
}
console.log(`PASS production ${scenario}`)

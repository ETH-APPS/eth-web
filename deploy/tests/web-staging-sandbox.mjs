// Run the real helper in Linux without a Docker socket or network. Only Git
// and Docker boundaries are simulated; no VM or production state is accessible.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const sha = 'a'.repeat(40)
const tag = sha.slice(0, 12)
const oldTag = 'b'.repeat(12)
const helperPath = scenario === 'managed_payload'
  ? `/var/lib/eth-release/web-staging/${sha}/helper.sh`
  : '/usr/local/sbin/deploy-eth-web-staging'
const composePath = '/etc/eth-web/staging/web.compose.yaml'
const containers = {
  production: { project: 'eth-web', service: 'web', running: true, healthy: true },
  tunnel: { project: 'eth-web-named-tunnel', service: 'cloudflared', running: true },
  cms: { project: 'eth-cms-production', service: 'cms', running: true },
  api: { project: 'eth-cms-production', service: 'api', running: true },
  postgres: { project: 'eth-cms-production', service: 'postgres', running: true },
}
if (scenario.startsWith('legacy_')) {
  containers.legacy = { project: 'eth-web-staging', service: 'web',
    running: scenario === 'legacy_running', healthy: true, aliases: [] }
}
if (['upgrade', 'rollback', 'article_rollback'].includes(scenario)) {
  containers.old = { project: 'eth-web-staging', service: 'staging-web',
    running: true, healthy: true, image: `eth-web-staging:${oldTag}`,
    aliases: ['staging-web', 'web-staging'] }
}
const initial = { scenario, sha, tag, oldTag, containers, mutations: [], images: {}, probes: [] }
fs.mkdirSync('/test/bin', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify(initial))
let helper = fs.readFileSync('/work/deploy/deploy-web-staging.sh', 'utf8')
helper = helper.replace("export PATH='/usr/local/sbin:", "export PATH='/test/bin:/usr/local/sbin:")
  .replace("PATH='/usr/bin:/bin'", "PATH='/test/bin:/usr/local/bin:/usr/bin:/bin'")
fs.mkdirSync(helperPath.slice(0, helperPath.lastIndexOf('/')), { recursive: true })
fs.writeFileSync(helperPath, helper, { mode: 0o755 })
fs.mkdirSync('/etc/eth-web/staging', { recursive: true })
fs.copyFileSync('/work/deploy/web-staging.compose.yaml', composePath)
fs.chmodSync(composePath, 0o644)
const duckingEnvPath = '/etc/eth-web/staging/ducking.env'
fs.writeFileSync(duckingEnvPath, 'NUXT_DUCKING_SIGNING_SECRET=sandbox-secret\n', { mode: 0o600 })
if (scenario === 'missing_ducking_env') fs.unlinkSync(duckingEnvPath)
if (scenario === 'unsafe_ducking_env_mode') fs.chmodSync(duckingEnvPath, 0o644)
if (scenario === 'invalid_ducking_env') fs.writeFileSync(duckingEnvPath, 'NUXT_DUCKING_SIGNING_SECRET=\n')
if (scenario === 'wrong_compose') fs.appendFileSync(composePath, '# stale installed copy\n')
fs.mkdirSync('/opt/eth-web/.git', { recursive: true })
assert.equal(spawnSync('/usr/sbin/useradd', ['--create-home', '--user-group', 'ethapps']).status, 0)
fs.mkdirSync('/home/ethapps/.ssh', { recursive: true })
for (const file of ['eth-web-deploy', 'known_hosts']) fs.writeFileSync(`/home/ethapps/.ssh/${file}`, 'fake')
fs.writeFileSync('/test/bin/runuser', '#!/bin/sh\nshift 3\nexec "$@"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/df', '#!/bin/sh\nfree=100000000\ncase "$SCENARIO:$1" in insufficient_disk:-Pk|insufficient_inodes:-Pi) free=0 ;; esac\nprintf "Filesystem blocks used available capacity mount\\nsandbox 200000000 100 %s 1%% /\\n" "$free"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/git', `#!/usr/local/bin/node
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'));
const args = process.argv.slice(4);
if (args[0] === 'fetch') process.exit(0);
if (args[0] === 'rev-parse') {
  console.log(args.includes('--short=12') ? state.tag : (state.scenario === 'moved_revision' ? 'c'.repeat(40) : state.sha));
  process.exit(0);
}
if (args[0] === 'worktree') {
  const directory = args.at(-2);
  fs.mkdirSync(directory + '/deploy', { recursive: true });
  fs.writeFileSync(directory + '/.git', 'fake worktree');
  fs.copyFileSync('${helperPath}', directory + '/deploy/deploy-web-staging.sh');
  if (state.scenario === 'wrong_helper') fs.appendFileSync(directory + '/deploy/deploy-web-staging.sh', '# candidate differs');
  fs.copyFileSync('/work/deploy/web-staging.compose.yaml', directory + '/deploy/web-staging.compose.yaml');
  process.exit(0);
}
throw new Error('Unexpected Git boundary: ' + args);
`, { mode: 0o755 })
fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const fs = require('node:fs');
const statePath = '/test/state.json';
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
const save = () => fs.writeFileSync(statePath, JSON.stringify(state));
if (args[0] === 'info') { console.log('/test'); process.exit(0); }
if (args[0] === 'builder' && args[1] === 'prune') {
  if (args.includes('--help')) console.log('--max-used-space --min-free-space --reserved-space');
  process.exit(state.scenario === 'cache_prune_failure' && !args.includes('--help') ? 1 : 0);
}
if (args[0] === 'network' && args[1] === 'inspect') process.exit(state.scenario === 'missing_article_network' && args.at(-1) === 'eth-cms-staging_egress' ? 1 : 0);
if (args[0] === 'ps') {
  const filters = args.filter((arg, index) => args[index - 1] === '--filter');
  const project = filters.find(arg => arg.startsWith('label=com.docker.compose.project=')).split('=').at(-1);
  const service = filters.find(arg => arg.startsWith('label=com.docker.compose.service=')).split('=').at(-1);
  const ids = Object.entries(state.containers).filter(([, item]) => item.project === project && item.service === service && (item.running || args.includes('--all'))).map(([id]) => id);
  if (ids.length) console.log(ids.join('\\n'));
  process.exit(0);
}
if (args[0] === 'inspect') {
  const item = state.containers[args.at(-1)];
  if (!item) process.exit(1);
  const format = value('--format');
  if (format.includes('.State.Status')) console.log('running ' + (item.healthy ? 'healthy' : 'unhealthy'));
  else if (format.includes('.Config.Image')) console.log(item.image);
  else if (format.includes('.Config.Env')) console.log('NUXT_API_BASE_URL=' + (state.scenario === 'missing_api_url' ? '' : 'http://api:3001'));
  else if (format.includes('eth-cms-staging_egress')) { if (state.scenario !== 'wrong_api_network') console.log('connected'); }
  else if (format.includes('eth-cms-production_egress')) { if (state.scenario === 'network_inspect_failure') process.exit(1); if (state.scenario === 'cross_environment_network') console.log('connected'); }
  else if (format.includes('.Aliases')) console.log(item.aliases.join('\\n'));
  else throw new Error('Unexpected inspect format: ' + format);
  process.exit(0);
}
if (args[0] === 'exec') {
  if (args[1] !== 'current' || args[2] !== 'node') throw new Error('Wrong staging probe target');
  const path = args.at(-1);
  if (!['/api/article-homepage', '/artikel'].includes(path)) throw new Error('Unexpected article probe');
  state.probes.push(path); save();
  const fail = (path === '/api/article-homepage' && ['article_homepage_failure', 'article_rollback'].includes(state.scenario))
    || (path === '/artikel' && state.scenario === 'article_page_failure')
    || state.scenario === 'article_redirect';
  process.exit(fail ? 1 : 0);
}
if (args[0] === 'image' && args[1] === 'inspect') {
  if (!state.images[args.at(-1)]) process.exit(1);
  if (args.includes('--format')) console.log(state.images[args.at(-1)]);
  process.exit(0);
}
if (args[0] === 'build') {
  if (value('--build-arg') !== 'NUXT_NOINDEX=true') throw new Error('Staging build must preserve noindex without Caddy');
  state.mutations.push('build'); save();
  if (state.scenario === 'build_failure') process.exit(1);
  state.images[value('--tag')] = state.sha; save(); process.exit(0);
}
if (args[0] === 'compose') {
  const project = value('--project-name');
  const start = args.indexOf('--file') + 2;
  const command = args[start];
  if (command === 'config') process.exit(0);
  if (project !== 'eth-web-staging' || args.at(-1) !== 'staging-web') throw new Error('Unsafe Compose mutation: ' + args);
  if (command === 'up') {
    const tag = process.env.IMAGE_TAG;
    for (const [id, item] of Object.entries(state.containers)) if (item.project === project && item.service === 'staging-web') delete state.containers[id];
    state.containers.current = { project, service: 'staging-web', running: true,
      image: 'eth-web-staging:' + tag,
      healthy: !(tag === state.tag && ['bootstrap_failure', 'rollback'].includes(state.scenario)),
      aliases: state.scenario === 'unsafe_alias' ? ['web', 'web-staging'] : state.scenario === 'missing_route' ? ['staging-web'] : ['staging-web', 'web-staging'] };
    state.mutations.push('up-' + tag); save(); process.exit(0);
  }
  if (command === 'stop' || command === 'rm') {
    if (command === 'stop') state.containers.current.running = false;
    else delete state.containers.current;
    state.mutations.push(command); save(); process.exit(0);
  }
}
throw new Error('Unexpected Docker boundary: ' + args);
`, { mode: 0o755 })

const result = spawnSync('/bin/bash', [helperPath], { input: sha + '\n', encoding: 'utf8', timeout: 30_000 })
const output = result.stdout + result.stderr
const final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
for (const id of ['production', 'tunnel', 'cms', 'api', 'postgres', 'legacy']) {
  assert.deepEqual(final.containers[id], initial.containers[id], `${id} changed`)
}
if (['bootstrap', 'upgrade', 'managed_payload'].includes(scenario)) {
  assert.equal(result.status, 0, output)
  assert.equal(final.containers.current.image, `eth-web-staging:${tag}`)
  assert(!final.containers.current.aliases.includes('web'))
  assert.deepEqual(final.probes, ['/api/article-homepage', '/artikel'])
} else {
  assert.notEqual(result.status, 0, output)
  if (['rollback', 'article_rollback'].includes(scenario)) {
    assert.equal(final.containers.current.image, `eth-web-staging:${oldTag}`)
    assert(output.includes('staging rollback succeeded'), output)
    assert(!final.containers.current.aliases.includes('web'))
  } else if (['bootstrap_failure', 'unsafe_alias', 'missing_route', 'article_homepage_failure', 'article_page_failure', 'article_redirect', 'missing_api_url', 'wrong_api_network', 'cross_environment_network', 'network_inspect_failure'].includes(scenario)) {
    assert.equal(final.containers.current, undefined)
    assert.deepEqual(final.mutations.slice(-2), ['stop', 'rm'])
  } else {
    assert(!final.mutations.some(action => action.startsWith('up-')), output)
    if (scenario !== 'build_failure') assert.deepEqual(final.mutations, [])
  }
  if (scenario.startsWith('legacy_')) assert(output.includes('remove legacy staging service web containers'), output)
  if (scenario === 'wrong_helper') assert(output.includes('installed helper differs from release'), output)
  if (scenario === 'wrong_compose') assert(output.includes('installed Compose differs from release'), output)
  if (scenario === 'missing_ducking_env') assert(output.includes('staging Ducking env file missing or unsafe'), output)
  if (scenario === 'unsafe_ducking_env_mode') assert(output.includes('staging Ducking env file must be root:root 600'), output)
  if (scenario === 'invalid_ducking_env') assert(output.includes('one nonempty signing secret entry'), output)
}
console.log(`PASS ${scenario}`)

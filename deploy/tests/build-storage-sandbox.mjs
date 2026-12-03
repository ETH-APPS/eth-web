// Run the actual self-contained storage policy in Linux without a host socket.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const helpers = ['deploy-cms-staging.sh', 'deploy-web-staging.sh', 'deploy-web.sh', 'deploy-crm.sh']
const policies = helpers.map(name => {
  const text = fs.readFileSync('/work/deploy/' + name, 'utf8')
  assert.equal((text.match(/^\s+docker build\b/gm) ?? []).length, 1, 'all image builds must use the capacity wrapper')
  return text.slice(text.indexOf('# Self-contained because launchers'), text.indexOf('git_as_ethapps() {'))
})
assert(policies[0].includes('build_with_capacity() {'))
for (const policy of policies) assert.equal(policy, policies[0], 'storage policy drift between standalone payloads')
fs.mkdirSync('/test/bin', { recursive: true })
fs.mkdirSync('/test/docker', { recursive: true })
fs.mkdirSync('/test/release', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify({ scenario, prunes: [], builds: [], reclaimed: false }))
fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const fs = require('node:fs');
const file = '/test/state.json';
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const save = () => fs.writeFileSync(file, JSON.stringify(state));
if (args[0] === 'builder' && args[1] === 'prune') {
 if (args.includes('--help')) {
  console.log(state.scenario === 'unsupported_cli' ? 'no budget support' : state.scenario.startsWith('legacy') ? '--keep-storage' : '--max-used-space --min-free-space --reserved-space');
  process.exit(0);
 }
 if (!args.includes('--all') || !args.includes('--force') || args.includes('--volumes')) throw new Error('Wrong cache-only scope');
 const value = flag => args[args.indexOf(flag) + 1];
 if (state.scenario.startsWith('legacy')) {
  if (value('--keep-storage') !== '10GB') throw new Error('Wrong legacy cache budget');
 } else if (value('--max-used-space') !== '10GB' || value('--min-free-space') !== '25GB' || value('--reserved-space') !== '0') throw new Error('Wrong cache/free-space budget');
 state.prunes.push(args);
 if (state.scenario === 'space_reclaimed') state.reclaimed = true;
 save();
 process.exit(state.scenario === 'cache_prune_failure' || (state.scenario === 'post_prune_failure' && state.prunes.length === 2) ? 1 : 0);
}
if (args[0] === 'info') { console.log(state.scenario === 'unknown_docker_dir' ? '/missing-docker-directory' : '/test/docker'); process.exit(0); }
if (args[0] === 'build') { state.builds.push(args); save(); process.exit(state.scenario === 'build_failure' ? 23 : 0); }
throw new Error('Unsafe or unexpected Docker operation: ' + args);
`, { mode: 0o755 })
fs.writeFileSync('/test/bin/df', `#!/usr/local/bin/node
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'));
const args = process.argv.slice(2);
if (!['-Pk', '-Pi'].includes(args[0]) || !['/opt/actions-runner', '/test/docker', '/test/release'].includes(args[1])) throw new Error('Unexpected filesystem probe');
if (state.scenario === 'df_failure') process.exit(1);
let free = args[0] === '-Pk' ? 50 * 1024 * 1024 : 4000000;
if ((['insufficient_disk', 'legacy_no_space'].includes(state.scenario) && args[1] === '/test/docker') || (state.scenario === 'runner_full' && args[1] === '/opt/actions-runner') || (state.scenario === 'checkout_full' && args[1] === '/test/release') || (state.scenario === 'space_reclaimed' && !state.reclaimed)) free = 0;
if (state.scenario === 'low_inodes' && args[0] === '-Pi') free = 100;
if (state.scenario === 'invalid_df') free = '-';
console.log('Filesystem blocks used available capacity mount');
console.log('sandbox 100000000 100 ' + free + ' 1% /');
`, { mode: 0o755 })
const buildArgs = ['--label', 'org.opencontainers.image.revision=test', '--tag', 'eth-cms-api:test', '--file', '/test/release/Dockerfile', '/test/release']
fs.writeFileSync('/test/policy.sh', 'set -euo pipefail\nexport PATH=/test/bin:/usr/local/bin:/usr/sbin:/usr/bin:/bin\nRELEASE_DIR=/test/release\nlog() { printf "%s\\n" "$*"; }\nfail() { printf "ERROR: %s\\n" "$*" >&2; exit 1; }\n' + policies[0] + '\nbuild_with_capacity "$@"\n')
const result = spawnSync('/bin/bash', ['/test/policy.sh', ...buildArgs], { encoding: 'utf8', timeout: 30_000 })
const output = result.stdout + result.stderr
const final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
const successful = ['enough_space', 'space_reclaimed', 'legacy_cli'].includes(scenario)
assert.equal(result.status === 0, successful, output)
const built = successful || ['post_prune_failure', 'build_failure'].includes(scenario)
assert.equal(final.builds.length, built ? 1 : 0, output)
if (built) {
  assert.deepEqual(final.builds[0], ['build', ...buildArgs])
  assert.equal(final.prunes.length, 2, 'failed and successful builds must both perform post-build cleanup')
}
if (scenario === 'build_failure') assert.equal(result.status, 23, output)
if (scenario === 'insufficient_disk') assert(output.includes('need 20GiB'))
if (scenario === 'low_inodes') assert(output.includes('need 500000'))
console.log('PASS storage ' + scenario)

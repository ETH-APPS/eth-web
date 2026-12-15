// Real root launcher/installer in disposable Linux; only Git and Docker are
// substituted. No network, host socket, production files, or secrets are used.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'

const scenario = process.env.SCENARIO
const sha = 'a'.repeat(40)
const nextSha = 'b'.repeat(40)
const secret = 'sandbox-private-runtime-secret'
const bootstrap = scenario.startsWith('bootstrap_')
const v2 = scenario.startsWith('v2_')
const stack = v2 && !scenario.includes('legacy')
const production = scenario.includes('production')
const cms = scenario.includes('cms')
const crm = scenario.includes('crm')
const app = crm ? 'crm' : cms ? 'cms' : 'web'
const scope = production ? 'production' : 'staging'
const branch = production ? 'main' : 'staging'
const entry = stack ? `deploy-eth-${scope}` : crm ? `deploy-eth-crm-${scope}` : cms ? `deploy-eth-cms-${scope}` : production ? 'deploy-eth-web' : 'deploy-eth-web-staging'
const sourceHelper = crm ? 'deploy-crm.sh' : cms ? `deploy-cms-${scope}.sh` : production ? 'deploy-web.sh' : 'deploy-web-staging.sh'
const sourceCompose = crm ? `crm-${scope}.compose.yaml` : cms ? 'cms.compose.yaml' : production ? 'web.compose.yaml' : 'web-staging.compose.yaml'
const destination = crm ? `/etc/eth-crm/${scope}/crm.compose.yaml` : cms ? `/etc/eth-cms/${scope}/cms.compose.yaml` : production ? '/etc/eth-web/web.compose.yaml' : '/etc/eth-web/staging/web.compose.yaml'
const entries = ['deploy-eth-crm-staging', 'deploy-eth-crm-production', 'deploy-eth-cms-staging', 'deploy-eth-web-staging', 'deploy-eth-cms-production', 'deploy-eth-web']
const oldHelper = '#!/bin/bash\necho previous-helper\n'
const state = { scenario, sha, branch, sourceHelper, sourceCompose, head: sha, calls: [], installCount: 0 }
fs.mkdirSync('/test/bin', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify(state))
assert.equal(spawnSync('/usr/sbin/useradd', ['--create-home', '--user-group', 'ethapps']).status, 0)
fs.mkdirSync('/opt/eth-web/.git', { recursive: true })
fs.mkdirSync('/home/ethapps/.ssh', { recursive: true })
for (const name of ['known_hosts', 'eth-web-deploy']) fs.writeFileSync('/home/ethapps/.ssh/' + name, 'fake')
const initialConfigs = {}
for (const environment of ['staging', 'production']) {
  fs.mkdirSync(`/etc/eth-cms/${environment}`, { recursive: true })
  for (const name of ['postgres', 'api', 'cms']) fs.writeFileSync(`/etc/eth-cms/${environment}/${name}.env`, '# fake\n', { mode: 0o600 })
  initialConfigs[`/etc/eth-cms/${environment}/cms.compose.yaml`] = `# previous ${environment} CMS\n`
}
fs.mkdirSync('/etc/eth-web/staging', { recursive: true })
for (const scope of ['staging', 'production']) {
  fs.mkdirSync(`/etc/eth-crm/${scope}`, { recursive: true })
  initialConfigs[`/etc/eth-crm/${scope}/crm.compose.yaml`] = '# previous CRM\n'
}
initialConfigs['/etc/eth-web/web.compose.yaml'] = '# previous production web\n'
initialConfigs['/etc/eth-web/staging/web.compose.yaml'] = '# previous staging web\n'
for (const [file, content] of Object.entries(initialConfigs)) fs.writeFileSync(file, content, { mode: 0o644 })
fs.mkdirSync('/etc/sudoers.d', { recursive: true })
fs.writeFileSync('/etc/sudoers.d/fixture', '# preserved\n', { mode: 0o440 })
fs.writeFileSync('/etc/eth-web/site-url', 'https://ethcargoindo.com\n', { mode: 0o644 })
fs.writeFileSync('/etc/eth-web/ducking-signing-secret', secret + '\n', { mode: 0o600 })

let launcher = fs.readFileSync('/work/deploy/release/launcher.sh', 'utf8')
assert(launcher.includes('readonly lock_wait_seconds=600'))
launcher = launcher.replace("export PATH='/usr/local/sbin:", "export PATH='/test/bin:/usr/local/sbin:")
  .replace('PATH=/usr/bin:/bin', 'PATH=/test/bin:/usr/local/bin:/usr/bin:/bin')
  .replace('readonly lock_wait_seconds=600', 'readonly lock_wait_seconds=2')
fs.writeFileSync('/test/launcher.sh', launcher)
const previous = name => oldHelper + `# previous ${name.includes('crm') ? 'CRM' : 'CMS/web'}\n`
for (const name of entries) fs.writeFileSync('/usr/local/sbin/' + name, bootstrap ? previous(name) : launcher, { mode: 0o755 })
if (stack) fs.writeFileSync('/usr/local/sbin/' + entry, launcher, { mode: 0o755 })
if (v2) {
  fs.writeFileSync('/test/v2-helper', `#!/bin/bash
# eth-release-launcher: v2
set -eu
read -r sha
[[ "$sha" == ${sha} && "$ETH_RELEASE_SCOPE" == ${scope} && "$ETH_RELEASE_TARGET" == ${stack ? 'stack' : app} ]]
if flock -n /run/lock/eth-release-deploy.lock true; then exit 19; fi
echo "$ETH_RELEASE_TARGET" >> /test/payload-calls
`)
}
fs.writeFileSync('/test/bin/runuser', '#!/bin/sh\nshift 3\nexec "$@"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/git', `#!/usr/local/bin/node
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'));
const args = process.argv.slice(4);
if (args[0] === 'fetch') {
 if (!args.at(-1).includes('refs/heads/' + state.branch + ':') && !(state.scenario.startsWith('v2_') && args.at(-1).includes('refs/heads/staging:'))) throw new Error('Wrong branch fetch');
 process.exit(0);
}
if (args[0] === 'rev-parse') {
 if (args.at(-1) !== 'refs/remotes/origin/' + state.branch + '^{commit}') throw new Error('Wrong branch resolution');
 console.log(state.scenario === 'moved_head' ? 'c'.repeat(40) : state.head); process.exit(0);
}
if (args[0] === 'ls-tree') {
 const name=args.at(-1);
 if(args[1]!==state.head)throw new Error('Unpinned tree');
 if(name.endsWith('/protocol') && !state.scenario.startsWith('v2_'))process.exit(0);
 const module=name.endsWith('/crm.sh');
 if(module && state.scenario==='v2_missing_module')process.exit(0);
 console.log((module && state.scenario==='v2_symlink'?'120000':'100644')+' blob '+'a'.repeat(40)+'\\t'+name); process.exit(0);
}
if (args[0] === 'show') {
 const ref = args[1];
 if (state.scenario.startsWith('bootstrap_')) {
  if (ref === state.sha + ':deploy/sudoers/github-runner-stack.sudoers') {
   process.stdout.write(fs.readFileSync('/work/deploy/sudoers/github-runner-stack.sudoers','utf8')); process.exit(0);
  }
  if (ref !== state.sha + ':deploy/release/launcher.sh') throw new Error('Unexpected bootstrap source');
  process.stdout.write(fs.readFileSync('/test/launcher.sh', 'utf8')); process.exit(0);
 }
 if (!ref.startsWith(state.head + ':deploy/')) throw new Error('Wrong source SHA');
 if (state.scenario.startsWith('v2_')) {
  const name=ref.split(':')[1];
   if(name==='deploy/release/protocol') {
     const invalid = {
       v2_unknown: 'eth-release-v99\\n',
       v2_no_newline: 'eth-release-v2',
       v2_extra_newline: 'eth-release-v2\\n\\n',
       v2_nul: 'eth-release-v2\\0\\n',
       v2_crlf: 'eth-release-v2\\r\\n',
     };
     process.stdout.write(invalid[state.scenario] ?? fs.readFileSync('/work/'+name));process.exit(0);
   }
  process.stdout.write(fs.readFileSync(name.endsWith('/deploy-stack.sh')?'/test/v2-helper':'/work/'+name));process.exit(0);
 }
 if (state.scenario === 'missing_source') process.exit(1);
 const name = ref.split('/').at(-1);
 if (name === state.sourceHelper) {
  if (state.scenario === 'invalid_helper') { console.log('# eth-release-launcher: v1\\nif broken'); process.exit(0); }
  if (state.scenario === 'old_protocol') { console.log('#!/bin/bash\\nexit 0'); process.exit(0); }
  console.log('#!/bin/bash\\n# eth-release-launcher: v1\\nset -euo pipefail\\nIFS= read -r sha\\n[[ "$sha" == "' + state.head + '" ]]\\n[[ "$(stat -c %U:%G \\"$0\\")" == root:root ]]\\nif flock -n /run/lock/eth-release-deploy.lock true; then echo "global lock was lost"; exit 1; fi\\nflock -n /run/lock/eth-web-deploy.lock true\\necho "' + state.head + '" >> /test/payload-calls\\n' + (state.scenario === 'payload_failure' ? 'exit 17' : 'exit 0'));
  process.exit(0);
 }
 if (name === state.sourceCompose) { console.log('# candidate ' + state.head + '\\nservices: {}'); process.exit(0); }
}
throw new Error('Unexpected Git boundary: ' + args);
`, { mode: 0o755 })
fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const fs = require('node:fs');
const file = '/test/state.json';
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
if (args[0] !== 'compose' || args.at(-2) !== 'config' || args.at(-1) !== '--quiet') throw new Error('Unexpected Docker boundary: ' + args);
if (args[args.indexOf('--project-name') + 1] !== '${crm ? `eth-crm-${scope}` : cms ? `eth-cms-${scope}` : production ? 'eth-web' : 'eth-web-staging'}') throw new Error('Wrong Compose project');
if (process.env.IMAGE_TAG !== state.head) throw new Error('Wrong Compose SHA');
if ('${scope}' === 'production' && '${cms || crm}' === 'false' && process.env.NUXT_DUCKING_SIGNING_SECRET !== '${secret}') throw new Error('Missing runtime configuration');
state.calls.push('validate-compose'); fs.writeFileSync(file, JSON.stringify(state));
process.exit(state.scenario === 'invalid_compose' ? 1 : 0);
`, { mode: 0o755 })

let installer = fs.readFileSync('/work/deploy/install/release.sh', 'utf8')
installer = installer.replace("export PATH='/usr/local/sbin:", "export PATH='/test/bin:/usr/local/sbin:")
  .replace('PATH=/usr/bin:/bin', 'PATH=/test/bin:/usr/local/bin:/usr/bin:/bin')
fs.writeFileSync('/test/installer.sh', installer)
fs.writeFileSync('/test/bin/visudo', '#!/bin/sh\ntest "$1" = -cf && cmp -s "$2" /work/deploy/sudoers/github-runner-stack.sudoers\n', { mode: 0o755 })
if (scenario === 'bootstrap_install_failure') {
  fs.writeFileSync('/test/bin/mv', `#!/usr/local/bin/node
const fs = require('node:fs'); const {spawnSync} = require('node:child_process');
const file='/test/state.json'; const state=JSON.parse(fs.readFileSync(file,'utf8'));
const args=process.argv.slice(2);
if(args.at(-2).includes('/.eth-release-install.') && state.installCount<9) {
 state.installCount++; fs.writeFileSync(file,JSON.stringify(state)); if(state.installCount===9)process.exit(1);
}
const result=spawnSync('/usr/bin/mv',args,{stdio:'inherit'}); process.exit(result.status??1);
`, { mode: 0o755 })
}
if (scenario === 'unsafe_compose') {
  fs.unlinkSync(destination); fs.symlinkSync('/test/other-file', destination)
}
if (scenario === 'bootstrap_unsafe_entry') fs.chmodSync('/usr/local/sbin/deploy-eth-web', 0o777)
if (scenario === 'tampered_bundle' || scenario === 'unsafe_bundle') {
  const root = `/var/lib/eth-release/web-staging`
  fs.mkdirSync('/var/lib/eth-release', { mode: 0o750 })
  fs.mkdirSync(root, { mode: 0o750 })
  if (scenario === 'unsafe_bundle') fs.symlinkSync('/test', `${root}/${sha}`)
  else {
    fs.mkdirSync(`${root}/${sha}`, { mode: 0o700 })
    fs.writeFileSync(`${root}/${sha}/helper.sh`, '# tampered\n', { mode: 0o755 })
    fs.writeFileSync(`${root}/${sha}/compose.yaml`, '# tampered\n', { mode: 0o644 })
  }
}
const invoke = () => {
  const lock = ['lock_busy', 'bootstrap_lock_busy', 'bootstrap_crm_lock_busy'].includes(scenario)
  const script = bootstrap ? '/test/installer.sh' : '/usr/local/sbin/' + entry
  return spawnSync(lock ? '/usr/bin/flock' : '/bin/bash',
    [...(lock ? ['--exclusive', scenario === 'bootstrap_crm_lock_busy' ? '/run/lock/eth-crm-production-deploy.lock' : '/run/lock/eth-release-deploy.lock', '/bin/bash'] : []), script,
      ...(bootstrap ? [sha] : scenario === 'arguments' ? ['unexpected'] : [])],
    { input: scenario === 'invalid_sha' ? 'main\n' : scenario === 'extra_input' ? sha + '\nextra' : (JSON.parse(fs.readFileSync('/test/state.json', 'utf8')).head + '\n'), encoding: 'utf8', timeout: 30_000 })
}
async function queued() {
  const stateFile = '/test/state.json'
  const holder = spawn('/usr/bin/flock', ['/run/lock/eth-release-deploy.lock', '/bin/sh', '-c', 'echo held; read release'])
  const holderExit = once(holder, 'close')
  await once(holder.stdout, 'data')
  const child = spawn('/bin/bash', ['/usr/local/sbin/' + entry], { timeout: 10_000 })
  const childExit = once(child, 'close')
  let stdout = '', stderr = '', released = false
  child.stdout.setEncoding('utf8').on('data', chunk => {
    stdout += chunk
    if (!released && stdout.includes('waiting for global lock')) {
      if (scenario === 'queued_moved_head') {
        const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
        state.head = nextSha
        fs.writeFileSync(stateFile, JSON.stringify(state))
      }
      holder.stdin.end('\n')
      released = true
    }
  })
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  child.stdin.end(sha + '\n')
  const [status] = await childExit
  if (!released) holder.stdin.end('\n')
  await holderExit
  assert(released, stdout + stderr)
  return { status, stdout, stderr }
}
const outputs = []
let result = scenario.startsWith('queued_') ? await queued() : invoke()
if (v2) {
  const bundle = `/var/lib/eth-release/stack-${scope}/v2-${sha}`
  if (scenario === 'v2_tampered' || scenario === 'v2_extra_entry') {
    assert.equal(result.status, 0, result.stdout + result.stderr)
    fs.writeFileSync(`${bundle}/${scenario === 'v2_tampered' ? 'common.sh' : 'extra'}`, 'altered')
    result = invoke()
  }
  const expected = ['v2_staging', 'v2_production', 'v2_legacy_web'].includes(scenario)
  assert.equal(result.status === 0, expected, result.stdout + result.stderr)
  if (['v2_unknown', 'v2_crlf', 'v2_no_newline', 'v2_extra_newline', 'v2_nul'].includes(scenario)) {
    assert.equal(result.status, 1)
    assert.match(result.stderr, ['v2_unknown', 'v2_crlf'].includes(scenario)
      ? /unknown release protocol/ : /invalid protocol marker bytes/)
    assert(!fs.existsSync(bundle), 'published an invalid bundle')
  }
  if (expected || scenario === 'v2_tampered' || scenario === 'v2_extra_entry') {
    assert.equal(fs.readFileSync('/test/payload-calls','utf8').trim(), stack ? 'stack' : app)
  } else assert(!fs.existsSync('/test/payload-calls'))
  console.log('PASS launcher ' + scenario)
  process.exit(0)
}
outputs.push(result.stdout + result.stderr)
if (scenario === 'second_release' || scenario === 'rerun') {
  assert.equal(result.status, 0, outputs.join('\n'))
  const current = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
  if (scenario === 'second_release') current.head = nextSha
  fs.writeFileSync('/test/state.json', JSON.stringify(current))
  result = invoke(); outputs.push(result.stdout + result.stderr)
}
const output = outputs.join('\n')
assert(!output.includes(secret), 'runtime secret leaked to output')
const success = ['staging_web', 'production_web', 'staging_cms', 'production_cms', 'staging_crm', 'production_crm', 'second_release', 'rerun', 'queued_release', 'bootstrap_success'].includes(scenario)
assert.equal(result.status === 0, success, output)
if (scenario === 'lock_busy') {
  assert.match(output, /waiting for global lock/)
  assert.match(output, /global lock timeout after 2s/)
  assert.doesNotMatch(output, /fetching|acquired/)
} else if (scenario === 'queued_moved_head') {
  assert.match(output, /acquired global lock/)
  assert.match(output, /branch head moved/)
} else if (scenario === 'payload_failure') assert.equal(result.status, 17)
if (scenario === 'staging_web') {
  assert.match(output, /acquired global lock/)
  assert.doesNotMatch(output, /waiting for global lock/)
}
if (bootstrap) {
  for (const name of entries) assert.equal(fs.readFileSync('/usr/local/sbin/' + name, 'utf8'), success ? launcher : previous(name))
  if (scenario === 'bootstrap_install_failure') {
    assert.match(output, /all previous entry points restored/)
    assert.equal(JSON.parse(fs.readFileSync('/test/state.json', 'utf8')).installCount, 9)
  }
  if (success) {
    for (const scope of ['staging', 'production']) assert.equal(fs.readFileSync(`/usr/local/sbin/deploy-eth-${scope}`, 'utf8'), launcher)
    assert.equal(fs.statSync('/etc/sudoers.d/github-runner-deploy-eth-stack').mode & 0o777, 0o440)
    const snapshot = output.match(/Pre-update snapshot: ([^\n]+)/)[1]
    const id = snapshot.split('/').at(-1)
    const file = `${snapshot}/${entries[0]}`
    fs.appendFileSync(file, '# damaged\n')
    const rejected = spawnSync('/bin/bash', ['/test/installer.sh', '--restore', id], { encoding: 'utf8' })
    assert.notEqual(rejected.status, 0)
    assert.match(rejected.stderr, /snapshot checksum mismatch/)
    for (const name of entries) assert.equal(fs.readFileSync('/usr/local/sbin/' + name, 'utf8'), launcher)
    fs.writeFileSync(file, previous(entries[0]))
    const restore = spawnSync('/bin/bash', ['/test/installer.sh', '--restore', id], { encoding: 'utf8' })
    assert.equal(restore.status, 0, restore.stdout + restore.stderr)
    for (const name of entries) assert.equal(fs.readFileSync('/usr/local/sbin/' + name, 'utf8'), previous(name))
  }
  for (const scope of ['staging', 'production']) assert(!fs.existsSync(`/usr/local/sbin/deploy-eth-${scope}`))
  assert(!fs.existsSync('/etc/sudoers.d/github-runner-deploy-eth-stack'))
  assert.equal(fs.readFileSync('/etc/sudoers.d/fixture', 'utf8'), '# preserved\n')
  assert(!fs.existsSync('/test/payload-calls'), 'bootstrap deployed an application')
  for (const [file, content] of Object.entries(initialConfigs)) assert.equal(fs.readFileSync(file, 'utf8'), content)
} else {
  for (const name of entries) assert.equal(fs.readFileSync('/usr/local/sbin/' + name, 'utf8'), launcher, 'launcher was overwritten')
  for (const [file, content] of Object.entries(initialConfigs)) {
    if (file === destination && (success || scenario === 'payload_failure')) {
      assert(fs.readFileSync(file, 'utf8').includes(scenario === 'second_release' ? nextSha : sha))
      assert.equal(fs.statSync(file).mode & 0o777, 0o644)
    } else if (scenario !== 'unsafe_compose' || file !== destination) assert.equal(fs.readFileSync(file, 'utf8'), content)
  }
  const calls = fs.existsSync('/test/payload-calls') ? fs.readFileSync('/test/payload-calls', 'utf8').trim().split('\n') : []
  assert.equal(calls.length, scenario === 'second_release' || scenario === 'rerun' ? 2 : success || scenario === 'payload_failure' ? 1 : 0, output)
  const marker = `/var/lib/eth-release/${app}-${scope}/last-successful-sha`
  assert.equal(fs.existsSync(marker), success)
  if (success) assert.equal(fs.readFileSync(marker, 'utf8').trim(), scenario === 'second_release' ? nextSha : sha)
}
console.log('PASS launcher ' + scenario)

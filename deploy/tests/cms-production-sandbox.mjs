// Exercise the real Bash helper in an isolated Linux container. Docker/Git are
// external boundaries here; no host Docker socket, network, or VM is available.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const sha = 'a'.repeat(40)
const merged = ['merge_commit', 'merge_upgrade', 'merge_rollback', 'staging_advanced_same_tree',
  'source_tree_mismatch', 'tree_lookup_failure', 'not_in_production_history'].includes(scenario)
const productionSha = merged ? 'd'.repeat(40) : sha
const sourceTree = '8'.repeat(40)
const tag = sha.slice(0, 12)
const oldTag = 'b'.repeat(12)
const images = {
  [`eth-cms-api:${tag}`]: { id: `sha256:${'1'.repeat(64)}`, revision: sha },
  [`eth-cms-api-migrate:${tag}`]: { id: `sha256:${'2'.repeat(64)}`, revision: sha },
  [`eth-cms-web:${tag}`]: { id: `sha256:${'3'.repeat(64)}`, revision: sha },
}
const containers = {}
function add(id, project, service, image, imageId = id, healthy = true) {
  containers[id] = { id, project, service, image, imageId, healthy, running: true }
}
add('web', 'eth-web', 'web', 'web:live')
add('gateway', 'eth-web', 'gateway', 'caddy:2')
add('tunnel', 'eth-web-named-tunnel', 'cloudflared', 'cloudflared:live')
add('staging-api', 'eth-cms-staging', 'api', `eth-cms-api:${tag}`, images[`eth-cms-api:${tag}`].id)
add('staging-cms', 'eth-cms-staging', 'cms', `eth-cms-web:${tag}`, images[`eth-cms-web:${tag}`].id)
if (['upgrade', 'merge_upgrade', 'rollback', 'merge_rollback', 'backup_failure', 'migration_failure', 'missing_rollback_artifact'].includes(scenario)) {
  images[`eth-cms-api:${oldTag}`] = { id: 'previous-api-image', revision: 'b'.repeat(40) }
  images[`eth-cms-web:${oldTag}`] = { id: 'previous-cms-image', revision: 'b'.repeat(40) }
  add('old-api', 'eth-cms-production', 'api', `eth-cms-api:${oldTag}`, 'previous-api-image')
  add('old-cms', 'eth-cms-production', 'cms', `eth-cms-web:${oldTag}`, 'previous-cms-image')
  add('existing-postgres', 'eth-cms-production', 'postgres', 'postgres:17-bookworm')
}
if (scenario === 'missing_rollback_artifact') delete images[`eth-cms-web:${oldTag}`]
if (scenario === 'missing_artifact') delete images[`eth-cms-api-migrate:${tag}`]
if (scenario === 'wrong_revision') images[`eth-cms-api:${tag}`].revision = 'c'.repeat(40)
if (scenario === 'invalid_artifact_revision') images[`eth-cms-api:${tag}`].revision = '<no value>'
if (scenario === 'mixed_staging_revision') images[`eth-cms-web:${tag}`].revision = 'c'.repeat(40)
if (scenario === 'wrong_migration_revision') images[`eth-cms-api-migrate:${tag}`].revision = 'c'.repeat(40)
if (scenario === 'wrong_staging_tag') containers['staging-api'].image = 'eth-cms-api:unexpected'
if (scenario === 'different_staging_artifact') containers['staging-api'].imageId = 'untested-image'
if (scenario === 'staging_unhealthy') containers['staging-api'].healthy = false

const prodPassword = 'production-database-password-for-tests-only'
const stagePassword = 'staging-database-password-for-tests-only'
const configuration = production => ({ services: {
  postgres: { environment: {
    POSTGRES_DB: production ? 'eth_apps_production' : 'eth_apps_staging',
    POSTGRES_USER: production ? 'production_user' : 'staging_user',
    POSTGRES_PASSWORD: production ? prodPassword : stagePassword,
  } },
  api: { environment: {
    DATABASE_URL: `postgresql://production_user:${prodPassword}@postgres:5432/eth_apps_production`,
    JWT_ACCESS_SECRET: (production ? 'p' : 's').repeat(40),
    SPACES_ARTICLE_PREFIX: production ? 'articles/production' : 'articles/staging',
    SPACES_REGION: 'sgp1', SPACES_BUCKET: 'test-bucket',
    SPACES_ACCESS_KEY_ID: 'fake-key', SPACES_SECRET_ACCESS_KEY: 'fake-secret',
    SPACES_ENDPOINT: 'https://sgp1.digitaloceanspaces.com',
    SPACES_CDN_BASE_URL: 'https://example.test',
  } },
  cms: { environment: {
    NUXT_APP_SECRET: (production ? 'P' : 'S').repeat(40),
    NUXT_CMS_ORIGIN: production ? 'https://cms.ethcargoindo.com' : 'https://cms-staging.ethcargoindo.com',
    NUXT_API_BASE_URL: 'http://api:3001',
  } },
} })
const production = configuration(true)
if (scenario === 'invalid_environment') production.services.api.environment.SPACES_ARTICLE_PREFIX = 'articles/staging'
if (scenario === 'shared_secret') production.services.api.environment.JWT_ACCESS_SECRET = 's'.repeat(40)
const initial = { scenario, sha, productionSha, sourceTree, tag, oldTag, images, containers, production,
  staging: configuration(false), mutations: [], counter: 0 }

fs.mkdirSync('/test/bin', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify(initial))
const helperPath = scenario === 'managed_payload'
  ? `/var/lib/eth-release/cms-production/${productionSha}/helper.sh`
  : '/usr/local/sbin/deploy-eth-cms-production'
let helper = fs.readFileSync('/work/deploy/deploy-cms-production.sh', 'utf8')
// Only command search paths change in the sandbox copy; the helper logic and
// fixed operational paths remain intact and cannot touch the host filesystem.
helper = helper.replace("export PATH='/usr/local/sbin:", "export PATH='/test/bin:/usr/local/sbin:")
  .replace("PATH='/usr/bin:/bin'", "PATH='/test/bin:/usr/local/bin:/usr/bin:/bin'")
fs.mkdirSync(path.dirname(helperPath), { recursive: true })
fs.writeFileSync(helperPath, helper, { mode: 0o755 })
fs.mkdirSync('/opt/eth-web/.git', { recursive: true })
for (const scope of ['staging', 'production']) {
  const root = `/etc/eth-cms/${scope}`
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const compose = fs.readFileSync('/work/deploy/cms.compose.yaml', 'utf8')
  fs.writeFileSync(`${root}/cms.compose.yaml`, compose + (scope === 'production' && scenario === 'wrong_compose' ? '# not installed from candidate\n' : ''), { mode: 0o644 })
  for (const name of ['api', 'cms', 'postgres']) fs.writeFileSync(`${root}/${name}.env`, '# fake values supplied by boundary\n', { mode: 0o600 })
}
assert.equal(spawnSync('/usr/sbin/useradd', ['--create-home', '--user-group', 'ethapps']).status, 0)
fs.mkdirSync('/home/ethapps/.ssh', { recursive: true })
fs.writeFileSync('/home/ethapps/.ssh/eth-web-deploy', 'fake-key')
fs.writeFileSync('/home/ethapps/.ssh/known_hosts', 'fake-host')
fs.writeFileSync('/test/bin/runuser', '#!/bin/sh\nshift 3\nexec "$@"\n', { mode: 0o755 })
fs.writeFileSync('/test/bin/git', `#!/usr/local/bin/node
const fs=require('node:fs');const path=require('node:path');
const state=JSON.parse(fs.readFileSync('/test/state.json','utf8'));
let args=process.argv.slice(2);let cwd='';if(args[0]==='-C'){cwd=args[1];args=args.slice(2);}
if(args[0]==='fetch')process.exit(0);
if(args[0]==='merge-base'){
 // A production merge is NOT an ancestor of staging. Only the running artifact
 // source may satisfy both ancestry checks, even if staging HEAD has advanced.
 if(args[1]!=='--is-ancestor'||args[2]!==state.sha)process.exit(1);
 if(args[3]==='refs/remotes/origin/staging')process.exit(state.scenario==='not_in_staging_history'?1:0);
 if(args[3]===state.productionSha)process.exit(state.scenario==='not_in_production_history'?1:0);
 throw new Error('Unexpected ancestry target: '+args[3]);
}
if(args[0]==='status')process.exit(0);
if(args[0]==='rev-parse'){
  const ref=args[args.length-1];
  if(args.includes('--short=12')){if(ref!==state.sha)process.exit(1);console.log(state.tag);}
  else if(ref==='refs/remotes/origin/main^{commit}')console.log(state.scenario==='moved_revision'?'c'.repeat(40):state.productionSha);
  else if(ref==='refs/remotes/origin/staging^{commit}')console.log(state.scenario==='staging_advanced_same_tree'?'e'.repeat(40):state.sha);
  else if(ref===state.sha+'^{commit}'){if(state.scenario==='missing_artifact_commit')process.exit(1);console.log(state.sha);}
  else if(ref.endsWith('^{tree}')){
    if(state.scenario==='tree_lookup_failure')process.exit(1);
    if(![state.sha+'^{tree}',state.productionSha+'^{tree}'].includes(ref))throw new Error('Unexpected tree ref');
    console.log(state.scenario==='source_tree_mismatch'&&ref===state.productionSha+'^{tree}'?'9'.repeat(40):state.sourceTree);
  }
  else throw new Error('Unexpected revision ref: '+ref);
  process.exit(0);
}
if(args[0]==='worktree'){
  const dir=args[args.length-2];fs.mkdirSync(path.join(dir,'deploy'),{recursive:true});
  fs.writeFileSync(path.join(dir,'.git'),'fake worktree');
  fs.copyFileSync('${helperPath}',path.join(dir,'deploy/deploy-cms-production.sh'));
  if(state.scenario==='wrong_helper')fs.appendFileSync(path.join(dir,'deploy/deploy-cms-production.sh'),'# different release helper\\n');
  fs.copyFileSync('/work/deploy/cms.compose.yaml',path.join(dir,'deploy/cms.compose.yaml'));
  process.exit(0);
}
throw new Error('Unexpected Git boundary: '+args[0]);
`, { mode: 0o755 })

fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const fs=require('node:fs');const {spawnSync}=require('node:child_process');
const statePath='/test/state.json';const state=JSON.parse(fs.readFileSync(statePath,'utf8'));
const args=process.argv.slice(2);const save=()=>fs.writeFileSync(statePath,JSON.stringify(state));
const value=flag=>args[args.indexOf(flag)+1];const last=args[args.length-1];
const lookup=(project,service)=>Object.values(state.containers).filter(item=>item.project===project&&item.service===service&&item.running);
const mutate=action=>{state.mutations.push(action);save();};
if(args[0]==='network'&&args[1]==='inspect')process.exit(0);
if(args[0]==='ps'){
 const filters=args.filter((arg,index)=>args[index-1]==='--filter');
 const project=filters.find(arg=>arg.startsWith('label=com.docker.compose.project=')).split('=').pop();
 const service=filters.find(arg=>arg.startsWith('label=com.docker.compose.service=')).split('=').pop();
 const ids=lookup(project,service).map(item=>item.id);if(ids.length)console.log(ids.join('\\n'));process.exit(0);
}
if(args[0]==='image'&&args[1]==='inspect'){
 const image=state.images[last]??Object.values(state.images).find(image=>image.id===last);if(!image)process.exit(1);
 if(args.includes('--format'))console.log(value('--format').includes('.Id')?image.id:image.revision);
 process.exit(0);
}
if(args[0]==='inspect'){
 const item=state.containers[last];if(!item)process.exit(1);const format=value('--format');
 if(format.includes('.State.Status'))console.log((item.running?'running':'exited')+' '+(item.healthy?'healthy':'unhealthy'));
 else if(format.includes('.Config.Image'))console.log(item.image);
 else if(format.includes('.Image'))console.log(item.imageId);
 else throw new Error('Unexpected inspect format');process.exit(0);
}
if(args[0]==='run'){
 const index=args.indexOf('--input-type=module');
 if(index<0)throw new Error('Unexpected Docker run boundary');
 const result=spawnSync('/usr/local/bin/node',args.slice(index),{input:fs.readFileSync(0),encoding:'utf8'});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);process.exit(result.status??1);
}
if(args[0]==='exec'){
 if(args.some(arg=>arg.includes('pg_isready')))process.exit(0);
 if(args.includes('pg_restore')){const data=fs.readFileSync(0,'utf8');process.exit(data.startsWith('PGDMP')?0:1);}
 if(args.some(arg=>arg.includes('pg_dump'))){mutate('backup');if(state.scenario==='backup_failure')process.exit(1);process.stdout.write('PGDMP-test-backup');process.exit(0);}
 throw new Error('Unexpected exec boundary');
}
if(args[0]==='compose'){
 const project=value('--project-name');const start=args.indexOf('--file')+2;const command=args[start];
 if(command==='config'){if(args.includes('json'))console.log(JSON.stringify(project==='eth-cms-staging'?state.staging:state.production));process.exit(0);}
 if(command==='run'){mutate('migration');process.exit(state.scenario==='migration_failure'?1:0);}
 if(command==='up'){
  const services=args.slice(start+1).filter(arg=>['postgres','api','cms'].includes(arg));
  for(const service of services){
   for(const item of lookup(project,service))delete state.containers[item.id];
   const tag=process.env.IMAGE_TAG;const image=service==='postgres'?'postgres:17-bookworm':(service==='api'?'eth-cms-api:':'eth-cms-web:')+tag;
   const id='new-'+service+'-'+(++state.counter);
   const healthy=!(service==='cms'&&tag===state.tag&&['bootstrap_failure','rollback','merge_rollback'].includes(state.scenario));
   state.containers[id]={id,project,service,image,imageId:state.images[image]?.id??id,healthy,running:true};
   state.mutations.push('start-'+service+'-'+tag);
  }save();process.exit(0);
 }
 if(command==='stop'||command==='rm'){
  for(const service of ['api','cms'])for(const item of lookup(project,service)){if(command==='rm')delete state.containers[item.id];else item.running=false;}
  if(command==='rm')for(const item of Object.values(state.containers))if(item.project===project&&['api','cms'].includes(item.service))delete state.containers[item.id];
  mutate(command+'-applications');process.exit(0);
 }
 throw new Error('Unexpected Compose boundary: '+command);
}
throw new Error('Unexpected Docker boundary: '+args[0]);
`, { mode: 0o755 })

const runner = scenario === 'staging_lock' ? '/usr/bin/flock' : '/bin/bash'
const arguments_ = scenario === 'staging_lock'
  ? ['--exclusive', '/run/lock/eth-cms-staging-deploy.lock', '/bin/bash', helperPath]
  : [helperPath, ...(scenario === 'arguments' ? ['unexpected'] : [])]
const result = spawnSync(runner, arguments_, {
  input: scenario === 'invalid_revision' ? 'not-a-commit\n' : productionSha + '\n',
  encoding: 'utf8', timeout: 30_000,
})
const final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
const output = result.stdout + result.stderr
assert(!output.includes(prodPassword) && !output.includes(stagePassword), 'credentials leaked to output')
for (const id of ['web', 'gateway', 'tunnel', 'staging-api', 'staging-cms']) assert.deepEqual(final.containers[id], initial.containers[id])
const applications = Object.values(final.containers).filter(item => item.project === 'eth-cms-production' && ['api', 'cms'].includes(item.service))
const postgres = Object.values(final.containers).filter(item => item.project === 'eth-cms-production' && item.service === 'postgres')
if (['bootstrap', 'upgrade', 'merge_commit', 'merge_upgrade', 'staging_advanced_same_tree', 'managed_payload'].includes(scenario)) {
  assert.equal(result.status, 0, output)
  assert.equal(applications.length, 2)
  assert(applications.every(item => item.image.endsWith(tag) && item.healthy))
  assert.equal(postgres.length, 1)
  const manifests = fs.readdirSync('/var/lib/eth-cms-deploy/production/manifests')
  assert.equal(manifests.length, 1)
  const manifest = JSON.parse(fs.readFileSync(path.join('/var/lib/eth-cms-deploy/production/manifests', manifests[0]), 'utf8'))
  assert.equal(manifest.sourceSha, productionSha)
  assert.equal(manifest.artifactSourceSha, sha)
  assert.equal(manifest.sourceTree, sourceTree)
  assert.equal(manifest.imageTag, tag)
  assert.equal(manifest.apiImageId, initial.images[`eth-cms-api:${tag}`].id)
  assert.equal(manifest.migrationImageId, initial.images[`eth-cms-api-migrate:${tag}`].id)
  assert.equal(manifest.cmsImageId, initial.images[`eth-cms-web:${tag}`].id)
  assert(fs.readFileSync(manifest.databaseBackup, 'utf8').startsWith('PGDMP'))
  assert.equal(fs.statSync(manifest.databaseBackup).mode & 0o777, 0o600)
  assert(final.mutations.indexOf('backup') < final.mutations.indexOf('migration'))
  if (['upgrade', 'merge_upgrade'].includes(scenario)) assert.equal(postgres[0].id, 'existing-postgres')
} else {
  assert.notEqual(result.status, 0, output)
  if (['rollback', 'merge_rollback'].includes(scenario)) {
    assert.equal(applications.length, 2)
    assert(applications.every(item => item.image.endsWith(oldTag) && item.healthy))
    assert(output.includes('rollback succeeded'))
  } else if (scenario === 'bootstrap_failure') {
    assert.equal(applications.length, 0)
    assert.equal(postgres.length, 1)
    assert.equal(fs.readdirSync('/var/backups/eth-cms/production').filter(name => name.endsWith('.dump')).length, 1)
  } else if (['backup_failure', 'migration_failure', 'missing_rollback_artifact'].includes(scenario)) {
    assert.equal(applications.length, 2)
    assert(applications.every(item => item.image.endsWith(oldTag)))
    assert(!final.mutations.some(action => action.startsWith('start-api') || action.startsWith('start-cms')))
    if (scenario === 'backup_failure') assert(!final.mutations.includes('migration'))
    if (scenario === 'missing_rollback_artifact') assert.equal(final.mutations.length, 0)
  } else {
    assert.equal(final.mutations.length, 0, output)
    assert.equal(applications.length, 0)
  }
}
console.log(`PASS ${scenario}`)

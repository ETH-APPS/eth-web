// Exercise the real Bash helper in an isolated Linux container. Docker/Git are
// external boundaries here; no host Docker socket, network, or VM is available.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const v2 = process.env.V2 === '1'
const stagingTransition = scenario === 'mixed_staging_v2'
const stagingStack = v2 && scenario.startsWith('staging_')
const stack = scenario.startsWith('stack_') || stagingStack
const scope = stagingStack || stagingTransition ? 'staging' : 'production'
const sha = 'a'.repeat(40)
const merged = ['merge_commit', 'merge_upgrade', 'merge_rollback', 'staging_advanced_same_tree',
  'source_tree_mismatch', 'tree_lookup_failure', 'not_in_production_history'].includes(scenario) || (stack && !stagingStack)
const productionSha = merged ? 'd'.repeat(40) : sha
const requestedSha = scope === 'production' ? productionSha : sha
const sourceTree = '8'.repeat(40)
const tag = sha.slice(0, 12)
const oldTag = 'b'.repeat(12)
const oldSha = 'b'.repeat(40)
const digest = digit => `sha256:${digit.repeat(64)}`
const stagingArtifacts = {
  'eth-cms-api': ['1', 'a'], 'eth-cms-api-migrate': ['2', 'b'], 'eth-cms-web': ['3', 'c'],
  'eth-web-staging': ['5', 'd'], 'eth-crm': ['6', 'e'],
}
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
add('tunnel', 'eth-web-named-tunnel', 'cloudflared', 'cloudflared:live')
add('staging-api', 'eth-cms-staging', 'api', `eth-cms-api:${tag}`, images[`eth-cms-api:${tag}`].id)
add('staging-cms', 'eth-cms-staging', 'cms', `eth-cms-web:${tag}`, images[`eth-cms-web:${tag}`].id)
if (stack && !stagingStack) {
  const id = digit => `sha256:${digit.repeat(64)}`
  images['eth-web-web:old'] = { id: id('4'), revision: 'b'.repeat(40) }
  if (scenario !== 'stack_build_web') images[`eth-web-web:${productionSha.slice(0,12)}`] = { id: id('5'), revision: productionSha }
  images[`eth-crm:${tag}`] = { id: id('6'), revision: sha }
  add('web', 'eth-web', 'web', 'eth-web-web:old', id('4'))
  add('staging-crm', 'eth-crm-staging', 'crm-staging', `eth-crm:${tag}`, id('6'))
}
if (stagingStack) {
  for (const [repo, [digit, previous]] of Object.entries(stagingArtifacts)) {
    images[`${repo}:${oldTag}`] = { id: digest(previous), revision: oldSha }
    if (!['staging_build', 'staging_build_failure'].includes(scenario)) images[`${repo}:${tag}`] = { id: digest(digit), revision: sha }
    else delete images[`${repo}:${tag}`]
  }
  for (const [project, service, repo] of [
    ['eth-cms-staging', 'api', 'eth-cms-api'], ['eth-cms-staging', 'cms', 'eth-cms-web'],
    ['eth-web-staging', 'staging-web', 'eth-web-staging'], ['eth-crm-staging', 'crm-staging', 'eth-crm'],
  ]) {
    const image = `${repo}:${oldTag}`
    add(`staging-${service}`, project, service, image, images[image].id)
  }
  for (const [project, service] of [
    ['eth-cms-production', 'api'], ['eth-cms-production', 'cms'], ['eth-crm-production', 'crm-production'],
  ]) add(`production-${service}`, project, service, `fixture-${service}:live`)
  for (const env of ['staging', 'production']) {
    const project = `eth-cms-${env}`
    const id = `${env}-postgres`
    add(id, project, 'postgres', 'postgres:17-bookworm')
    containers[id].mounts = { '/var/lib/postgresql/data': `${project}_postgres_data` }
  }
}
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
  staging: configuration(false), stagingArtifacts, scope, requestedSha, v2, mutations: [], probes: [], fetches: [], counter: 0,
  volumes: Object.fromEntries(['staging', 'production'].map(env => [`eth-cms-${env}_postgres_data`, `sentinel-${env}`])) }

fs.mkdirSync('/test/bin', { recursive: true })
fs.writeFileSync('/test/state.json', JSON.stringify(initial))
const helperPath = scenario === 'managed_payload'
  ? `/var/lib/eth-release/cms-production/${productionSha}/helper.sh`
  : '/usr/local/sbin/deploy-eth-cms-production'
let helper = fs.readFileSync('/baseline/deploy-cms-production.sh', 'utf8')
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
  const compose = fs.readFileSync('/baseline/cms.compose.yaml', 'utf8')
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
const file='/test/state.json';const state=JSON.parse(fs.readFileSync(file,'utf8'));
let args=process.argv.slice(2);let cwd='';if(args[0]==='-C'){cwd=args[1];args=args.slice(2);}
if(args[0]==='fetch'){
 if(state.v2){
   const branch=state.fetches.length===0?(state.scope==='staging'?'staging':'main'):'staging';
   if(args.at(-1)!=='+refs/heads/'+branch+':refs/remotes/origin/'+branch)throw new Error('Wrong fetch refspec');
   state.fetches.push(branch);fs.writeFileSync(file,JSON.stringify(state));
 }
 process.exit(0);
}
if(args[0]==='ls-tree'||args[0]==='show'){
 const allowed=['deploy/release/protocol','deploy/release/deploy-stack.sh','deploy/compose/apps.compose.yaml',
   ...['common','cms','web','crm'].map(mod=>'deploy/release/lib/'+mod+'.sh')];
 const name=args[0]==='ls-tree'?args[3]:args[1].split(':')[1];
 if(!state.v2||cwd!=='/opt/eth-web'||!allowed.includes(name)||JSON.stringify(args)!==JSON.stringify(
   args[0]==='ls-tree'?['ls-tree',state.requestedSha,'--',name]:['show',state.requestedSha+':'+name]))throw new Error('Unpinned or unexpected bundle source: '+args);
 if(args[0]==='ls-tree')console.log('100644 blob '+'a'.repeat(40)+'\\t'+name);
 else process.stdout.write(fs.readFileSync('/work/'+name));
 process.exit(0);
}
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
  if(args.includes('--short=12')){if(ref!==state.sha&&ref!==state.productionSha)process.exit(1);console.log(ref.slice(0,12));}
  else if(ref==='refs/remotes/origin/main^{commit}')console.log(state.scenario==='moved_revision'?'c'.repeat(40):state.productionSha);
  else if(ref==='refs/remotes/origin/staging^{commit}')console.log(state.scenario==='staging_advanced_same_tree'?'e'.repeat(40):state.sha);
  else if(ref==='HEAD')console.log(state.v2?state.requestedSha:state.productionSha);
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
  if(state.v2 && args.at(-1)!==state.requestedSha)throw new Error('Unpinned worktree');
  fs.writeFileSync(path.join(dir,'.git'),'fake worktree');
  fs.copyFileSync('${helperPath}',path.join(dir,'deploy/deploy-cms-production.sh'));
  if(state.scenario==='wrong_helper')fs.appendFileSync(path.join(dir,'deploy/deploy-cms-production.sh'),'# different release helper\\n');
  fs.copyFileSync('/baseline/cms.compose.yaml',path.join(dir,'deploy/cms.compose.yaml'));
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
if(args[0]==='builder'){if(args.includes('--help'))console.log('--keep-storage');process.exit(0);}
if(args[0]==='info'){console.log('/test');process.exit(0);}
if(args[0]==='build'){
 const repo=value('--tag').split(':')[0];
 const builds={
   'eth-cms-api':['eth-cms-deploy/staging','api','runtime'], 'eth-cms-api-migrate':['eth-cms-deploy/staging','api','migration'],
   'eth-cms-web':['eth-cms-deploy/staging','cms','runtime'], 'eth-web-staging':['eth-web-staging-deploy','web'],
   'eth-crm':['eth-crm-deploy/staging','crm','runtime'], 'eth-web-web':['eth-web-deploy','web'],
 };
 const [root,app,target]=builds[repo]??[];
 const digit=state.scope==='staging'?state.stagingArtifacts[repo]?.[0]:repo==='eth-web-web'?'5':null;
 if(!digit||last!=='/var/lib/'+root+'/releases/'+state.requestedSha||value('--file')!==last+'/apps/'+app+'/Dockerfile'||
    value('--tag')!==repo+':'+state.requestedSha.slice(0,12)||value('--label')!=='org.opencontainers.image.revision='+state.requestedSha||
    (args.includes('--target')?value('--target'):undefined)!==target||
    (args.includes('--build-arg')?value('--build-arg'):undefined)!==(repo==='eth-web-staging'?'NUXT_NOINDEX=true':undefined))throw new Error('Unexpected build: '+args);
 if(state.scenario==='staging_build_failure'&&repo==='eth-cms-api-migrate'){mutate('failed-build-'+repo);process.exit(23);}
 state.images[value('--tag')]={id:'sha256:'+digit.repeat(64),revision:state.requestedSha};
 mutate(state.scope==='production'?'build-web':'build-'+repo);process.exit(0);
}
if(args[0]==='ps'){
 if(args.includes('--format')){for(const item of Object.values(state.containers))console.log(item.id+' '+item.project);process.exit(0);}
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
 else if(format.includes('.Config.Env'))console.log('NUXT_API_BASE_URL='+(item.apiUrl??'http://api:3001')+'\\nNUXT_DUCKING_SIGNING_SECRET=old-fixture\\nNUXT_PUBLIC_SITE_URL=https://old.example');
 else if(format.includes('len .NetworkSettings.Networks'))console.log(Object.keys(item.networks??{}).length);
 else if(format.includes('.Aliases'))console.log((item.networks?.['eth-web_default']??[]).join('\\n'));
 else if(format.includes('_egress'))console.log(Object.keys(item.networks??{}).some(network=>format.includes('"'+network+'"'))?'connected':'');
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
 if(args.includes('node')){
   const item=state.containers[args[1]];if(!item)throw new Error('Unexpected probe container');
   const failed=last==='/artikel' && (state.scenario==='stack_partial'&&item.image==='eth-web-web:'+state.productionSha.slice(0,12)||state.scenario==='staging_web_probe'&&item.image==='eth-web-staging:'+state.tag)
     || last==='/login'&&state.scenario==='staging_crm_probe'&&item.image==='eth-crm:'+state.tag;
   state.probes.push([item.project,item.image,last,failed]);save();process.exit(failed?1:0);
 }
 throw new Error('Unexpected exec boundary');
}
if(args[0]==='compose'){
 const project=value('--project-name');const start=args.indexOf('--file')+2;const command=args[start];
 const target={
   'eth-cms-staging':['cms',['postgres','api','cms']], 'eth-cms-production':['cms',['postgres','api','cms']],
   'eth-web-staging':['web-staging',['staging-web']], 'eth-web':['web-production',['web']],
   'eth-crm-staging':['crm-staging',['crm-staging']], 'eth-crm-production':['crm-production',['crm-production']],
 }[project];
 if(state.v2){
   if(!target||value('--profile')!==target[0]||value('--env-file')!=='/dev/null')throw new Error('Wrong project/profile/env file: '+args);
   const other=state.scope==='staging'?'production':'staging';
   if(project.endsWith('-'+other)&&!(state.scope==='production'&&project==='eth-cms-staging'&&args.slice(start).join(' ')==='config --format json'))throw new Error('Cross-environment Compose: '+args);
   const cmsScope=project.slice('eth-cms-'.length);
   if(target[0]==='cms'){
     for (const [key, name] of [['POSTGRES','postgres'],['API','api'],['CMS','cms']]) {
       if(process.env[key+'_ENV_FILE']!=='/etc/eth-cms/'+cmsScope+'/'+name+'.env')throw new Error('Wrong CMS env file');
     }
     if(process.env.CMS_NETWORK_ALIAS!=='cms-'+cmsScope)throw new Error('Wrong CMS alias');
     if(cmsScope==='staging'&&value('--file')!=='/var/lib/eth-release/stack-'+state.scope+'/v2-'+state.requestedSha+'/compose.yaml')throw new Error('Staging CMS must read pinned template');
   }
   if(target[0].startsWith('web-')&&(target[0]!=='web-'+state.scope||process.env.ARTICLE_NETWORK!=='eth-cms-'+state.scope+'_egress'))throw new Error('Wrong article network');
   if(target[0]==='web-staging'&&process.env.WEB_STAGING_ENV_FILE!=='/etc/eth-web/staging/ducking.env')throw new Error('Wrong staging web env file');
 }
 if(command==='config'){if(args.includes('json'))console.log(JSON.stringify(project==='eth-cms-staging'?state.staging:state.production));process.exit(0);}
 if(command==='run'){
   if(state.v2&&(project!=='eth-cms-'+state.scope||args.slice(start).join(' ')!=='run --rm --no-deps --pull never migrate'||process.env.IMAGE_TAG!==state.tag))throw new Error('Wrong migration: '+args);
   mutate('migration');process.exit(state.scenario==='staging_migration_failure'?24:state.scenario==='migration_failure'?1:0);
 }
 if(command==='up'){
   const services=args.slice(start+1).filter(arg=>target?.[1].includes(arg));
   const flags=['--detach','--no-build','--pull','never','--no-deps','--force-recreate'];
   if(!services.length||state.v2&&(!args.includes('--no-deps')||!args.includes('--no-build')||args.slice(start+1).some(arg=>!flags.includes(arg)&&!services.includes(arg))))throw new Error('Unscoped Compose up: '+args);
  for(const service of services){
   for(const item of lookup(project,service))delete state.containers[item.id];
    const tag=process.env.IMAGE_TAG;const image=service==='postgres'?'postgres:17-bookworm':({ api:'eth-cms-api:',cms:'eth-cms-web:',web:'eth-web-web:','staging-web':'eth-web-staging:','crm-staging':'eth-crm:','crm-production':'eth-crm:' }[service])+tag;
   const id='new-'+service+'-'+(++state.counter);
    const candidate=tag===state.tag;
    const healthy=!(candidate && (service==='cms'&&['bootstrap_failure','rollback','merge_rollback'].includes(state.scenario)||
      service==='api'&&state.scenario==='staging_api_health'||service==='staging-web'&&state.scenario==='staging_web_health'));
    const networks={};
    let apiUrl;
    if(target[0]==='cms'){
      networks[project+'_internal']=[];
      if(service==='api')networks[project+'_egress']=['api'];
      if(service==='cms')networks['eth-web_default']=[process.env.CMS_NETWORK_ALIAS];
    }else if(target[0].startsWith('web-')){
      apiUrl='http://api:3001';
      networks[process.env.ARTICLE_NETWORK]=[];
      networks['eth-web_default']=[service==='staging-web'?'web-staging':'web'];
      if(candidate&&service==='staging-web'){
        if(state.scenario==='staging_web_api_url')apiUrl='http://wrong.test:3001';
        if(state.scenario==='staging_web_wrong_network')delete networks[process.env.ARTICLE_NETWORK];
        if(state.scenario==='staging_web_cross_environment')networks['eth-cms-production_egress']=[];
        if(state.scenario==='staging_web_alias')networks['eth-web_default'].push('web');
      }
    }else{
      networks['eth-web_default']=[service];
      if(candidate&&state.scenario==='staging_crm_alias')networks['eth-web_default'].push('crm-production');
    }
    state.containers[id]={id,project,service,image,imageId:state.images[image]?.id??id,healthy,running:true,networks,apiUrl};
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

let entry = helperPath
const bundle = `/var/lib/eth-release/stack-${scope}/v2-${requestedSha}`
const markerPath = app => `/var/lib/eth-release/${app}-${scope}/last-successful-sha`
if (stagingStack) {
  fs.mkdirSync('/var/lib/eth-release', { mode: 0o750 })
  for (const app of ['cms', 'web', 'crm', 'stack']) {
    fs.mkdirSync(path.dirname(markerPath(app)), { mode: 0o750 })
    fs.writeFileSync(markerPath(app), `${oldSha}\n`)
  }
}
if (v2) {
  // Install only boundary doubles in the disposable container's fixed PATH.
  fs.copyFileSync('/test/bin/git', '/usr/bin/git')
  for (const command of ['docker', 'runuser']) fs.copyFileSync(`/test/bin/${command}`, `/usr/local/bin/${command}`)
  entry = `/usr/local/sbin/deploy-eth-${stack ? '' : 'cms-'}${scope}`
  fs.copyFileSync('/work/deploy/release/launcher.sh', entry)
  fs.chmodSync(entry, 0o755)
  if (stack) {
    const webDir = scope === 'staging' ? '/etc/eth-web/staging' : '/etc/eth-web'
    const crmDir = `/etc/eth-crm/${scope}`
    fs.mkdirSync(webDir, { recursive: true })
    fs.mkdirSync(crmDir, { recursive: true })
    fs.mkdirSync('/opt/actions-runner', { recursive: true })
    fs.writeFileSync('/usr/local/bin/df', '#!/bin/sh\nprintf "heading\\nfixture 1 1 100000000 1%% /\\n"\n', {mode: 0o755})
    fs.writeFileSync(`${webDir}/web.compose.yaml`, '# previous web config\n')
    if (scope === 'staging') fs.writeFileSync(`${webDir}/ducking.env`, 'NUXT_DUCKING_SIGNING_SECRET=fixture\n', { mode: 0o600 })
    else {
      fs.writeFileSync(`${webDir}/site-url`, 'https://dummy.example\n')
      fs.writeFileSync(`${webDir}/ducking-signing-secret-gateway`, 'new-fixture\n', { mode: 0o600 })
    }
    fs.writeFileSync(`${crmDir}/crm.compose.yaml`, '# previous crm config\n')
    if (!['stack_missing_crm', 'staging_missing_crm'].includes(scenario)) fs.writeFileSync(`${crmDir}/ready`, '')
  }
  if (scenario === 'stack_wrong_scope') {
    // Direct negative test: a production bundle cannot execute as staging.
    fs.mkdirSync(bundle, { recursive: true })
    fs.copyFileSync('/work/deploy/release/deploy-stack.sh', `${bundle}/helper.sh`)
    entry = '/test/invoke-v2-wrong-scope'
    fs.writeFileSync(entry, `export ETH_RELEASE_SCOPE=staging ETH_RELEASE_TARGET=stack\nexec /bin/bash ${bundle}/helper.sh\n`)
  }
}
const runner = scenario === 'staging_lock' ? '/usr/bin/flock' : '/bin/bash'
const arguments_ = scenario === 'staging_lock'
  ? ['--exclusive', '/run/lock/eth-cms-staging-deploy.lock', '/bin/bash', helperPath]
  : [entry, ...(scenario === 'arguments' ? ['unexpected'] : [])]
const result = spawnSync(runner, arguments_, {
  input: scenario === 'invalid_revision' ? 'not-a-commit\n' : requestedSha + '\n',
  encoding: 'utf8', timeout: 30_000,
})
const final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
const output = result.stdout + result.stderr
assert.ifError(result.error)
assert(!output.includes(prodPassword) && !output.includes(stagePassword), 'credentials leaked to output')
if (v2 && scenario !== 'stack_wrong_scope') {
  assert.deepEqual(final.fetches, scope === 'staging' ? ['staging'] : ['main', 'staging'], output)
  assert.match(output, new RegExp(`running v2 ${stack ? 'stack' : 'cms'}/${scope} from immutable release ${requestedSha}`))
  for (const [name, source] of Object.entries({
    protocol: 'release/protocol', 'helper.sh': 'release/deploy-stack.sh', 'compose.yaml': 'compose/apps.compose.yaml',
    ...Object.fromEntries(['common', 'cms', 'web', 'crm'].map(mod => [`${mod}.sh`, `release/lib/${mod}.sh`])),
  })) assert.deepEqual(fs.readFileSync(`${bundle}/${name}`), fs.readFileSync(`/work/deploy/${source}`), name)
}
if (stagingTransition) {
  assert.equal(result.status, 0, output)
  assert.equal(fs.readFileSync('/etc/eth-cms/staging/cms.compose.yaml','utf8'), fs.readFileSync('/baseline/cms.compose.yaml','utf8'))
  assert.equal(fs.readFileSync('/var/lib/eth-release/cms-staging/last-successful-sha','utf8').trim(),sha)
  assert(final.mutations.includes('migration'))
  assert(!final.mutations.includes('backup'))
  assert.equal(Object.values(final.containers).filter(item => item.project === 'eth-cms-staging').length, 3)
  assert.match(output,/reusing eth-cms-api/)
  console.log('PASS staging v2 retained Compose for production v1')
  process.exit(0)
}
if (stagingStack) {
  const builds = Object.keys(stagingArtifacts).map(repo => `build-${repo}`)
  const cmsSteps = ['migration', `start-api-${tag}`, `start-cms-${tag}`]
  const webStep = `start-staging-web-${tag}`
  const crmStep = `start-crm-staging-${tag}`
  const rollbackCms = [`start-api-${oldTag}`, `start-cms-${oldTag}`]
  const webFailures = {
    staging_web_health: /web runtime image or health mismatch/,
    staging_web_probe: /article probe failed: \/artikel/,
    staging_web_api_url: /web article runtime or probes failed/,
    staging_web_wrong_network: /web article runtime or probes failed/,
    staging_web_cross_environment: /web article runtime or probes failed/,
    staging_web_alias: /invalid staging tunnel aliases/,
  }
  const expectations = {
    staging_build: [0, ['cms', 'web', 'crm'], [...builds.slice(0, 3), ...cmsSteps, builds[3], webStep, builds[4], crmStep]],
    staging_reuse: [0, ['cms', 'web', 'crm'], [...cmsSteps, webStep, crmStep]],
    staging_missing_crm: [1, [], [], /CRM staging provisioning incomplete \(readiness marker\)/],
    staging_build_failure: [23, [], [builds[0], 'failed-build-eth-cms-api-migrate'], /release failed \(exit=23\)/],
    staging_migration_failure: [24, [], ['migration'], /release failed \(exit=24\)/],
    staging_api_health: [1, [], [...cmsSteps.slice(0, 2), ...rollbackCms], /staging API did not become healthy/, /application rollback succeeded/],
    ...Object.fromEntries(Object.entries(webFailures).map(([name, message]) => [name,
      [1, ['cms'], [...cmsSteps, webStep, `start-staging-web-${oldTag}`], message, /web rollback succeeded/]])),
    ...Object.fromEntries(['staging_crm_probe', 'staging_crm_alias'].map(name => [name,
      [1, ['cms', 'web'], [...cmsSteps, webStep, crmStep, `start-crm-staging-${oldTag}`], /CRM runtime or direct probes failed/, /CRM rollback succeeded/]])),
  }
  const [code, completed, mutations, ...messages] = expectations[scenario]
  assert.equal(result.status, code, output)
  assert.deepEqual(final.mutations, mutations, output)
  for (const message of messages) assert.match(output, message)
  if (code !== 0 && scenario !== 'staging_missing_crm') {
    assert(output.includes(`release failed (exit=${code}); completed: ${completed.join(' ') || 'none'}; no stack rollback`), output)
  }
  if (scenario === 'staging_missing_crm') {
    assert(!fs.existsSync('/var/lib/eth-cms-deploy'))
    assert.equal(fs.readFileSync('/etc/eth-web/staging/web.compose.yaml', 'utf8'), '# previous web config\n')
    assert.equal(fs.readFileSync('/etc/eth-crm/staging/crm.compose.yaml', 'utf8'), '# previous crm config\n')
  }
  for (const app of ['cms', 'web', 'crm', 'stack']) {
    assert.equal(fs.readFileSync(markerPath(app), 'utf8'), `${completed.includes(app) || app === 'stack' && code === 0 ? sha : oldSha}\n`, app)
  }
  for (const [id, item] of Object.entries(initial.containers)) {
    if (item.project.endsWith('-production') || ['web', 'tunnel', 'staging-postgres'].includes(id)) assert.deepEqual(final.containers[id], item, id)
  }
  assert.equal(Object.keys(final.containers).length, Object.keys(initial.containers).length)
  assert.deepEqual(final.volumes, initial.volumes)
  assert(!fs.existsSync('/var/backups/eth-cms/production'))
  for (const env of ['staging', 'production']) {
    assert.deepEqual(fs.readFileSync(`/etc/eth-cms/${env}/cms.compose.yaml`), fs.readFileSync('/baseline/cms.compose.yaml'))
  }
  for (const [app, project, service, repo, networks] of [
    ['cms', 'eth-cms-staging', 'api', 'eth-cms-api', { 'eth-cms-staging_internal': [], 'eth-cms-staging_egress': ['api'] }],
    ['cms', 'eth-cms-staging', 'cms', 'eth-cms-web', { 'eth-cms-staging_internal': [], 'eth-web_default': ['cms-staging'] }],
    ['web', 'eth-web-staging', 'staging-web', 'eth-web-staging', { 'eth-cms-staging_egress': [], 'eth-web_default': ['web-staging'] }],
    ['crm', 'eth-crm-staging', 'crm-staging', 'eth-crm', { 'eth-web_default': ['crm-staging'] }],
  ]) {
    const items = Object.values(final.containers).filter(item => item.project === project && item.service === service)
    assert.equal(items.length, 1, `${project}/${service}`)
    const current = completed.includes(app)
    const expectedImage = `${repo}:${current ? tag : oldTag}`
    assert.equal(items[0].image, expectedImage)
    assert.equal(items[0].imageId, digest(stagingArtifacts[repo][current ? 0 : 1]))
    assert(items[0].running && items[0].healthy)
    if (current || items[0].id.startsWith('new-')) assert.deepEqual(items[0].networks, networks)
  }
  if (scenario === 'staging_migration_failure' || scenario === 'staging_build_failure' || scenario === 'staging_missing_crm') {
    assert.deepEqual(final.containers, initial.containers)
  }
  if (completed.includes('web')) {
    assert.deepEqual(final.probes.filter(([project]) => project === 'eth-web-staging'),
      ['/api/article-homepage', '/artikel'].map(route => ['eth-web-staging', `eth-web-staging:${tag}`, route, false]))
  }
  if (completed.includes('crm') || scenario === 'staging_crm_probe') {
    assert.deepEqual(final.probes.filter(([, image]) => image === `eth-crm:${tag}`),
      ['/api/health', '/', '/login'].map(route => ['eth-crm-staging', `eth-crm:${tag}`, route, scenario === 'staging_crm_probe' && route === '/login']))
  }
  if (scenario === 'staging_web_probe') assert(final.probes.some(([project, , route, failed]) => project === 'eth-web-staging' && route === '/artikel' && failed))
  const crmManifest = '/var/lib/eth-crm-deploy/staging/manifests'
  assert.equal(fs.existsSync(crmManifest), completed.includes('crm'))
  if (completed.includes('crm')) {
    const files = fs.readdirSync(crmManifest)
    assert.equal(files.length, 1)
    assert.deepEqual(JSON.parse(fs.readFileSync(`${crmManifest}/${files[0]}`, 'utf8')), {
      sourceSha: sha, artifactSourceSha: sha, imageId: digest(stagingArtifacts['eth-crm'][0]),
      previousImageId: images[`eth-crm:${oldTag}`].id, previousArtifactSha: oldSha,
    })
  }
  console.log(`PASS v2 stack ${scenario}`)
  process.exit(0)
}
if (stack) {
  const checkMarker = (app, expected = true) => {
    const marker = `/var/lib/eth-release/${app}-production/last-successful-sha`
    assert.equal(fs.existsSync(marker), expected, output)
    if (expected) assert.equal(fs.readFileSync(marker,'utf8').trim(),productionSha)
  }
  if (['stack_missing_crm', 'stack_wrong_scope'].includes(scenario)) {
    assert.notEqual(result.status, 0, output)
    assert.match(output, scenario === 'stack_wrong_scope' ? /pinned environment bundle/ : /CRM production provisioning incomplete/)
    assert.deepEqual(final.mutations, [])
    assert.match(fs.readFileSync('/etc/eth-web/web.compose.yaml','utf8'), /previous web config/)
    for (const app of ['stack','cms','web','crm']) checkMarker(app,false)
  } else if (scenario === 'stack_partial') {
    assert.notEqual(result.status, 0, output)
    assert.match(output,/completed: cms/)
    assert.match(output,/web rollback succeeded/)
    assert(final.mutations.includes('start-web-old'))
    checkMarker('cms')
    for (const app of ['stack','web','crm']) checkMarker(app,false)
  } else {
    assert.equal(result.status, 0, output)
    const steps = ['backup','migration',`start-api-${tag}`,`start-cms-${tag}`,`start-web-${productionSha.slice(0,12)}`,`start-crm-production-${tag}`]
    for (let i=0; i<steps.length; i++) assert(final.mutations.indexOf(steps[i]) > (i ? final.mutations.indexOf(steps[i-1]) : -1), final.mutations.join(','))
    assert.equal(final.mutations.includes('build-web'), scenario === 'stack_build_web')
    for (const app of ['stack','cms','web','crm']) checkMarker(app)
  }
  console.log(`PASS ${scenario}`)
  process.exit(0)
}
for (const id of ['web', 'tunnel', 'staging-api', 'staging-cms']) assert.deepEqual(final.containers[id], initial.containers[id])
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
  if (v2) {
    assert.equal(fs.readFileSync('/var/lib/eth-release/cms-production/last-successful-sha','utf8').trim(), productionSha)
    assert(final.mutations.indexOf('migration') < final.mutations.indexOf('start-api-' + tag))
    assert(final.mutations.indexOf('start-api-' + tag) < final.mutations.indexOf('start-cms-' + tag))
  }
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
console.log(`PASS ${v2 ? 'v2 ' : ''}${scenario}`)

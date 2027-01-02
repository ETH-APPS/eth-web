// Exercise the real Bash helper in an isolated Linux container. Docker/Git are
// external boundaries here; no host Docker socket, network, or VM is available.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const scenario = process.env.SCENARIO
const recovery = scenario.includes('_recovery_')
const recoveryBootstrapSuccess = scenario.endsWith('_recovery_bootstrap_success')
const nameTransition = scenario.endsWith('_recovery_name_transition')
const recoverySuccess = scenario.endsWith('_recovery_success') || recoveryBootstrapSuccess || nameTransition
const v2 = process.env.V2 === '1'
const stagingTransition = scenario === 'mixed_staging_v2'
const stagingStack = v2 && scenario.startsWith('staging_')
const crmOnly = scenario.includes('_crm_only_')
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
const apiConfig = (scope, version = 'new') => ({
  SPACES_REMITTANCE_PREFIX: `remittance/${scope}`,
  SPACES_REMITTANCE_LOGO_PREFIX: `remittance-provider-logos/${scope}`,
  GOOGLE_WEB_CLIENT_ID: `fixture-${scope}-${version}.apps.googleusercontent.com`,
})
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
const literal = 'fixture-private-$X ${Y} "quotes" \' single # = 水\n next line '
const crmSecret = 'fixture-private-crm-' + scope + '-0123456789-abcdef'
const legacyCrm = recovery && !scenario.endsWith('_rotate_crm') || scenario.endsWith('_legacy_no_recovery')
const crmEnvPath = `/etc/eth-crm/${scope}/crm.env`
if (recovery) {
  production.services.api.environment.JWT_ACCESS_SECRET = literal + 'prod'
  if (!stagingStack) {
    containers['production-crm'] = {id:'production-crm',project:'eth-crm-production',service:'crm-production',image:`eth-crm:${oldTag}`,imageId:digest('e'),healthy:true,running:true}
    images[`eth-crm:${oldTag}`] = {id:digest('e'),revision:oldSha}
    add('production-postgres','eth-cms-production','postgres','postgres:17-bookworm')
    for (const [svc, repo, digit] of [['api','eth-cms-api','c'],['cms','eth-cms-web','d']]) {
      const image = `${repo}:${oldTag}`
      images[image] = {id:digest(digit),revision:oldSha}
      add(`production-${svc}`,'eth-cms-production',svc,image,digest(digit))
    }
  }
  for (const [key, item] of Object.entries(containers)) {
    if (item.project !== `eth-cms-${scope}` && !(scope === 'production' && item.project === 'eth-web') && ![`eth-web-${scope}`, `eth-crm-${scope}`].includes(item.project)) continue
    const id = createHash('sha256').update(key).digest('hex')
    // Production CMS requires a running gateway web container, even at first deploy.
    if ((scenario.endsWith('_bootstrap') && ['api','cms'].includes(item.service)) ||
        (recoveryBootstrapSuccess && !['postgres', 'web'].includes(item.service))) { delete containers[key]; continue }
    if (item.service === 'postgres') {
      item.imageId = digest('f')
      images['postgres:17-bookworm'] = {id:item.imageId,revision:oldSha}
    }
    item.id = id
    delete containers[key]
    containers[id] = item
  }
}
if (!recovery && v2) {
  if (crmOnly && scope === 'production') {
    add('production-crm', 'eth-crm-production', 'crm-production', `eth-crm:${oldTag}`, digest('e'))
    images[`eth-crm:${oldTag}`] = { id: digest('e'), revision: oldSha }
  }
  for (const [key, item] of Object.entries(containers)) {
    if (!item.project.startsWith('eth-crm-')) continue
    const id = createHash('sha256').update(key).digest('hex')
    delete containers[key]
    containers[id] = { ...item, id }
  }
}
if (scenario === 'invalid_environment') production.services.api.environment.SPACES_ARTICLE_PREFIX = 'articles/staging'
if (scenario === 'shared_secret') production.services.api.environment.JWT_ACCESS_SECRET = 's'.repeat(40)
const initial = { scenario, sha, productionSha, sourceTree, tag, oldTag, images, containers, production,
  staging: configuration(false), stagingArtifacts, scope, requestedSha, v2, recovery, literal, crmSecret, legacyCrm, mutations: [], probes: [], fetches: [], counter: 0,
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
   const branch=state.scope==='staging'?'staging':state.fetches.length%2===0?'main':'staging';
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
const hash=value=>require('node:crypto').createHash('sha256').update(value).digest('hex');
const value=flag=>args[args.indexOf(flag)+1];const last=args[args.length-1];
const lookup=(project,service)=>Object.values(state.containers).filter(item=>item.project===project&&item.service===service&&item.running);
const mutate=action=>{state.mutations.push(action);save();};
const repo={api:'eth-cms-api',cms:'eth-cms-web',migrate:'eth-cms-api-migrate',web:'eth-web-web','staging-web':'eth-web-staging','crm-staging':'eth-crm','crm-production':'eth-crm'};
const defaults={Env:['PATH=/bin','NODE_ENV=production'],Cmd:['node','index.mjs'],Entrypoint:['docker-entrypoint.sh'],User:'node',WorkingDir:'/app'};
const netId=net=>hash(net);
const apiConfig=${apiConfig.toString()};
const model=(project,tag,old)=>{
 const scope=project.endsWith('-staging')?'staging':'production';
 const cms=project.startsWith('eth-cms-');const web=project.startsWith('eth-web');
 const crm=!cms&&!web;
 const login=crm&&(!old||!state.legacyCrm);
 const names=cms?['api','cms','postgres','migrate']:web?[scope==='staging'?'staging-web':'web']:['crm-'+scope];
 const cfg=JSON.parse(JSON.stringify(state[scope])); const networks={}; const services={};
 const addNet=(nets,key,name,aliases)=>{nets[key]=aliases.length?{aliases}:null;networks[key]={name};};
 for(const name of names){
  let environment={...(cfg.services[name==='migrate'?'api':name]?.environment??{})};
  if(name==='api'||name==='migrate'){
   const apiCase=state.scenario.split('_recovery_')[1];
   const opposite=scope==='staging'?'production':'staging';
   if(apiCase==='api_config_replay'&&old)Object.assign(environment,apiConfig(scope,'old'));
   if(!old&&apiCase)Object.assign(environment,apiConfig(scope));
   if(!old&&apiCase==='api_config_prefix_scope')environment.SPACES_REMITTANCE_PREFIX='remittance/'+opposite;
   if(!old&&apiCase==='api_config_logo_scope')environment.SPACES_REMITTANCE_LOGO_PREFIX='remittance-provider-logos/'+opposite;
   if(!old&&apiCase==='api_config_prefix_invalid')environment.SPACES_REMITTANCE_PREFIX='remittance/'+scope+'/SECRET_SENTINEL';
   if(!old&&apiCase==='api_config_logo_invalid')environment.SPACES_REMITTANCE_LOGO_PREFIX='remittance/'+scope;
   if(!old&&apiCase==='api_config_google_invalid')environment.GOOGLE_WEB_CLIENT_ID='https://SECRET_SENTINEL.apps.googleusercontent.com';
   if(!old&&apiCase==='api_config_google_empty')environment.GOOGLE_WEB_CLIENT_ID='';
   environment.JWT_ACCESS_SECRET=scope==='production'?state.literal+'prod':state.literal+'stage';
   if(!old&&state.scenario.endsWith('_recovery_rotate'))environment.JWT_ACCESS_SECRET+='revoked';
   // Existing runtime predates avatars; the candidate reads the new /etc key.
   if(!old)environment.SPACES_AVATAR_PREFIX='avatars/'+scope;
   if(state.scenario.endsWith('_avatar_remove')){
    if(old)environment.SPACES_AVATAR_PREFIX='avatars/'+scope;
    else delete environment.SPACES_AVATAR_PREFIX;
   }
   if(!old&&state.scenario.endsWith('_avatar_wrong_scope'))environment.SPACES_AVATAR_PREFIX='avatars/'+(scope==='staging'?'production':'staging');
   if(!old&&state.scenario.endsWith('_avatar_invalid'))environment.SPACES_AVATAR_PREFIX='avatars/'+scope+'/SECRET_SENTINEL/..';
   if(!old&&state.scenario.endsWith('_spaces_rotate')){
    environment.SPACES_SECRET_ACCESS_KEY+='revoked';
   }
   if(!old&&state.scenario.endsWith('_spaces_unknown'))environment.SPACES_UNKNOWN_CONFIG='SECRET_SENTINEL';
  }
  if(name==='cms'&&!old&&state.scenario.endsWith('_avatar_non_api'))environment.SPACES_AVATAR_PREFIX='avatars/'+scope;
  if(name==='cms'&&!old&&state.scenario.endsWith('_api_config_non_api'))environment.GOOGLE_WEB_CLIENT_ID=apiConfig(scope).GOOGLE_WEB_CLIENT_ID;
  if(name==='cms'&&old)environment.NUXT_API_BASE_URL='http://api-old:3001';
  const nets={};
  if(cms)addNet(nets,'internal',project+'_internal',[]);
  if(name==='api'||web)addNet(nets,'egress','eth-cms-'+scope+'_egress',[]);
  if(login){
   const egressScope=state.scenario.endsWith('_cross_env')?(scope==='production'?'staging':'production'):scope;
   addNet(nets,'crm-api','eth-cms-'+egressScope+'_egress',[]);
   environment={NUXT_API_BASE_URL:'http://api:3001',NUXT_CRM_ORIGIN:'https://'+(scope==='production'?'crm':'crm-staging')+'.ethcargoindo.com',NUXT_APP_SECRET:state.crmSecret};
   if(!old){
    if(state.scenario.endsWith('_short_env'))environment.NUXT_APP_SECRET='short';
    if(state.scenario.endsWith('_empty_env'))environment={};
    if(state.scenario.endsWith('_bad_origin'))environment.NUXT_CRM_ORIGIN='https://crm-other.example';
    if(state.scenario.endsWith('_bad_api'))environment.NUXT_API_BASE_URL='http://localhost:3001';
    if(state.scenario.endsWith('_rotate_crm'))environment.NUXT_APP_SECRET+='different';
    if(state.scenario.endsWith('_unknown_crm'))environment.UNCLASSIFIED='SECRET_SENTINEL';
   }
  }
  if(name==='cms'||web||!cms)addNet(nets,'gateway','eth-web_default',name==='web'&&old?[]:[name==='cms'?'cms-'+scope:name==='staging-web'?'web-staging':name]);
  if(web){environment={NUXT_API_BASE_URL:old?'http://api-old:3001':'http://api:3001',NUXT_PUBLIC_SITE_URL:old?'https://old.example':'https://dummy.example',NUXT_DUCKING_SIGNING_SECRET:scope==='production'?'new-fixture':'fixture'};}
  const healthcheck={test:['CMD','node','-e',"fetch('http://127.0.0.1:"+(name==='api'?'3001/health':'3000/api/health')+"').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"], interval:old||crm?'15s':'30s',retries:5};
  services[name]={image:name==='postgres'?'postgres:17-bookworm':repo[name]+':'+tag,environment:Object.fromEntries(Object.entries(environment).map(([k,v])=>[k,v.replaceAll('$','$$$$')])),networks:nets,healthcheck,restart:'unless-stopped',logging:{driver:'json-file',options:{'max-size':'10m','max-file':'3'}}};
  if((!old||crm&&!state.legacyCrm)&&name!=='migrate') {
   const prefix=scope==='production'?'eth-prod':'eth-staging';
   const suffix=web?'web':cms?name:'crm';
   services[name].container_name=prefix+'-'+suffix+'-1';
   if(name==='api'&&state.scenario.endsWith('_name_wrong_scope'))services[name].container_name=(scope==='production'?'eth-staging':'eth-prod')+'-api-1';
   if(name==='api'&&state.scenario.endsWith('_name_duplicate'))services[name].container_name=prefix+'-cms-1';
   if(name==='postgres'&&state.scenario.endsWith('_name_invalid'))services[name].container_name='foreign-postgres';
  }
  if(!old&&name==='migrate'&&state.scenario.endsWith('_name_migration'))services[name].container_name='migration-fixture';
 }
 return {name:project,services,networks};
};
const describe=(item,config)=>{
 const svc=config.services[item.service];const labels={};const name=svc.container_name??item.project+'-'+item.service+'-1';
 const networks=Object.fromEntries(Object.entries(svc.networks).map(([k,v])=>{const net=config.networks[k].name;return [net,{NetworkID:netId(net),Aliases:[name,item.service,...(v?.aliases??[]),...(item.badAlias?['crm-other']:[])]}];}));
 const image=state.images[item.image]??Object.values(state.images).find(x=>x.id===item.imageId);
 if(image)labels['org.opencontainers.image.revision']=image.revision;
 const Env=Object.entries({...Object.fromEntries(defaults.Env.map(v=>v.split('='))),...Object.fromEntries(Object.entries(svc.environment).map(([k,v])=>[k,v.replaceAll('$$','$')]))}).map(([k,v])=>k+'='+v);
 return {Id:item.id,Name:'/'+name,Image:item.imageId,State:{Status:'running',Health:{Status:item.healthy?'healthy':'unhealthy'}},Mounts:[],
  Config:{...defaults,Hostname:item.id.slice(0,12),Env,Image:item.image,Labels:{...labels,'com.docker.compose.project':item.project,'com.docker.compose.service':item.service,'com.docker.compose.oneoff':'False'},Healthcheck:{Test:svc.healthcheck.test,Interval:parseInt(svc.healthcheck.interval)*1e9,Retries:5}},
  HostConfig:{Runtime:'runc',IpcMode:'private',CgroupnsMode:'private',NetworkMode:Object.keys(networks).sort()[0],MaskedPaths:['/proc/keys'],ReadonlyPaths:['/proc/bus'],RestartPolicy:{Name:svc.restart,MaximumRetryCount:0},LogConfig:{Type:svc.logging.driver,Config:svc.logging.options}},NetworkSettings:{Networks:networks}};
};
if(state.v2){
 if(args.some(a=>a.includes('fixture-private-')))throw new Error('secret in Docker argv');
 if(args[0]==='inspect'&&args[1]==='--type'&&args[2]==='network'){console.log(JSON.stringify([{Id:netId(last)}]));process.exit(0);}
 if(args[0]==='inspect'&&args[1]==='--type'&&args[2]==='container'){
  const item=state.containers[last];if(!item)process.exit(1);
  console.log(JSON.stringify([describe(item,item.model??model(item.project,state.oldTag,true))]));process.exit(0);
 }
}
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
 const ids=(state.recovery&&args.includes('--all')?Object.values(state.containers).filter(i=>i.project===project&&i.service===service):lookup(project,service)).map(item=>item.id);if(ids.length)console.log(ids.join('\\n'));process.exit(0);
}
if(args[0]==='image'&&args[1]==='inspect'){
 const image=state.images[last]??Object.values(state.images).find(image=>image.id===last);if(!image)process.exit(1);
 if(state.recovery&&state.scenario.endsWith('_missing_image')&&last===image.id&&image.revision==='b'.repeat(40))process.exit(1);
 if(args.includes('--format'))console.log(value('--format').includes('.Id')?image.id:image.revision);
 else if(state.v2)console.log(JSON.stringify([{Id:image.id,RepoTags:Object.keys(state.images).filter(ref=>state.images[ref].id===image.id && !ref.startsWith('sha256:')),Config:{...defaults,Labels:{'org.opencontainers.image.revision':image.revision}}}]));
 process.exit(0);
}
if(args[0]==='inspect'){
 const item=state.containers[last];if(!item)process.exit(1);const format=value('--format');
 if(format.includes('.State.Status'))console.log((item.running?'running':'exited')+' '+(item.healthy?'healthy':'unhealthy'));
 else if(format.includes('.Config.Env'))console.log('NUXT_API_BASE_URL='+(item.apiUrl??'http://api:3001')+'\\nNUXT_DUCKING_SIGNING_SECRET=old-fixture\\nNUXT_PUBLIC_SITE_URL=https://old.example');
 else if(format.includes('len .NetworkSettings.Networks'))console.log(Object.keys(item.networks??{}).length);
 else if(format.includes('.Aliases'))console.log((item.networks?.['eth-web_default']??[]).join('\\n'));
 else if(format.includes('.IPAddress'))console.log('172.28.0.2');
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
   const crm=item.project.startsWith('eth-crm-');
   const probe=crm ? (args.at(-2)==='172.28.0.2'?'crm-api':args.at(-2)) : last;
   const failed=probe==='/artikel' && (state.scenario==='stack_partial'&&item.image==='eth-web-web:'+state.productionSha.slice(0,12)||state.scenario==='staging_web_probe'&&item.image==='eth-web-staging:'+state.tag||state.scenario.endsWith('_recovery_web')&&item.image.endsWith(state.requestedSha.slice(0,12)))
     || probe==='/login'&&(state.scenario==='staging_crm_probe'||state.scenario.endsWith('_recovery_crm')||state.scenario.endsWith('_crm_replay_fail'))&&item.image==='eth-crm:'+state.tag
     || probe==='crm-api'&&state.scenario.endsWith('_api_probe')&&item.image==='eth-crm:'+state.tag;
   state.probes.push([item.project,item.image,probe,failed,...(crm?[last]:[])]);
   if(failed&&crm&&state.scenario.endsWith('_recovery_crm'))fs.writeFileSync('/etc/eth-crm/'+state.scope+'/crm.env','synthetic operator edit after swap\\n',{mode:0o600});
   save();process.exit(failed?1:0);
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
 if(state.recovery||project.startsWith('eth-crm-')&&state.v2){
  const file=value('--file'); const rollback=file.endsWith('/snapshot/compose.json');
  if(command==='config'){
   if(state.scenario.endsWith('_drift')&&project.startsWith('eth-crm-')&&args.includes('json')&&file.startsWith('/etc/')){
    const item=Object.values(state.containers).find(i=>i.project==='eth-cms-'+state.scope&&i.service==='api');
    if(item){const id=hash(item.id+'drift');delete state.containers[item.id];item.id=id;state.containers[id]=item;save();}
   }
   if(args.includes('json')){
    const old=file.startsWith('/etc/')&&!fs.readFileSync(file,'utf8').includes('Select one fixed profile');
    const resolved=rollback?JSON.parse(fs.readFileSync(file)):model(project,process.env.IMAGE_TAG,old);
    if(project.startsWith('eth-crm-')&&args.includes('--no-env-resolution')&&(!old||!state.legacyCrm)){
     const scope=project.endsWith('-staging')?'staging':'production';
     const svc=resolved.services['crm-'+scope];
     delete svc.environment;
     svc.env_file=[{path:'/etc/eth-crm/'+(state.scenario.endsWith('_wrong_path')?(scope==='staging'?'production':'staging'):scope)+'/crm.env',required:true}];
    }
    console.log(JSON.stringify(resolved));
   }
   process.exit(0);
  }
  if(command==='up'&&rollback){
   if(process.env.IMAGE_TAG||!args.includes('--force-recreate')||args.slice(start+1,start+7).join(' ')!=='--detach --no-build --pull never --no-deps --force-recreate')throw new Error('unsafe rollback invocation');
   if(state.scenario.endsWith('_replay_fail'))process.exit(42);
   const saved=JSON.parse(fs.readFileSync(file));
   for(const service of args.slice(start+7)){
    for(const item of lookup(project,service))delete state.containers[item.id];
    const id=hash(service+'-'+(++state.counter));const image=saved.services[service].image;
    state.containers[id]={id,project,service,image,imageId:image,healthy:true,running:true,model:saved,networks:Object.fromEntries(Object.entries(saved.services[service].networks).map(([k,v])=>[saved.networks[k].name,v?.aliases??[]]))};
    state.mutations.push('replay-'+service);
   }
   save();process.exit(0);
  }
 }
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
   const label='new-'+service+'-'+(++state.counter);const isCrm=service.startsWith('crm-');const id=state.recovery||isCrm?hash(label):label;
    const candidate=tag===state.tag;
    const healthy=!(candidate && (service==='cms'&&['bootstrap_failure','rollback','merge_rollback'].includes(state.scenario)||
      service==='api'&&(state.scenario==='staging_api_health'||state.scenario.endsWith('_recovery_api')||state.scenario.endsWith('_recovery_name_transition')||state.scenario.endsWith('_avatar_remove')||state.scenario.endsWith('_replay_fail')||state.scenario.endsWith('_bootstrap'))||service==='cms'&&(state.scenario.endsWith('_recovery_cms')||state.scenario.endsWith('_api_config_replay'))||service==='staging-web'&&state.scenario==='staging_web_health'));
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
      networks['eth-cms-'+state.scope+'_egress']=[];
      if(candidate&&state.scenario==='staging_crm_alias')networks['eth-web_default'].push('crm-production');
    }
    state.containers[id]={id,project,service,image,imageId:state.images[image]?.id??id,healthy,running:true,networks,apiUrl,...(state.recovery||isCrm?{model:model(project,tag,false)}:{}),...(isCrm&&candidate&&state.scenario==='staging_crm_alias'?{badAlias:true}:{})};
   state.mutations.push('start-'+service+'-'+tag);
  }save();process.exit(0);
 }
 if(command==='stop'||command==='rm'){
  const appServices=project.startsWith('eth-crm-')?target[1]:['api','cms'];
  for(const service of appServices)for(const item of lookup(project,service)){if(command==='rm')delete state.containers[item.id];else item.running=false;}
  if(command==='rm')for(const item of Object.values(state.containers))if(item.project===project&&appServices.includes(item.service))delete state.containers[item.id];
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
  entry = `/usr/local/sbin/deploy-eth-${crmOnly ? 'crm-' : stack ? '' : 'cms-'}${scope}`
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
      fs.writeFileSync(`${webDir}/recaptcha.env`, 'NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY=synthetic-public-site-key\n', { mode: 0o600 })
    }
    fs.writeFileSync(`${crmDir}/crm.compose.yaml`, '# previous crm config\n')
    const env = `${crmDir}/crm.env`
    if (!scenario.endsWith('_missing_env')) fs.writeFileSync(env, 'synthetic CRM fixture\n', { mode: scenario.endsWith('_unsafe_mode') ? 0o644 : 0o600 })
    if (scenario.endsWith('_unsafe_owner')) fs.chownSync(env, 12345, 0)
    if (recovery && !scenario.endsWith('_no_approval')) {
      const baseline = Object.values(containers).find(item => item.project === `eth-crm-${scope}`)
      if (baseline) fs.writeFileSync(`${crmDir}/login-transition.approved`, `${scenario.endsWith('_wrong_approval') ? oldSha : requestedSha} ${baseline.imageId}\n`, { mode: 0o600 })
    }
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
if (v2 && !fs.existsSync('/usr/bin/python3')) fs.symlinkSync('/usr/local/bin/python3', '/usr/bin/python3')
if (recovery) {
  fs.mkdirSync('/etc/eth-release', { mode: 0o700 })
  fs.writeFileSync('/etc/eth-release/config-recovery-enabled', scenario.endsWith('_recovery_invalid') ? 'enabled' : 'enabled\n', {mode:0o600})
  if (scenario.endsWith('_mismatch')) fs.copyFileSync('/work/deploy/compose/apps.compose.yaml', `/etc/eth-cms/${scope}/cms.compose.yaml`)
}
const operatorFiles = recovery ? [
  ...['api', 'cms', 'postgres'].map(name => `/etc/eth-cms/${scope}/${name}.env`),
  ...(scope === 'production' ? ['/etc/eth-web/site-url', '/etc/eth-web/ducking-signing-secret-gateway', '/etc/eth-web/recaptcha.env'] : ['/etc/eth-web/staging/ducking.env']),
] : []
const operatorBaseline = operatorFiles.map(file => fs.readFileSync(file))
const runner = scenario === 'staging_lock' ? '/usr/bin/flock' : '/bin/bash'
const arguments_ = scenario === 'staging_lock'
  ? ['--exclusive', '/run/lock/eth-cms-staging-deploy.lock', '/bin/bash', helperPath]
  : [entry, ...(scenario === 'arguments' ? ['unexpected'] : [])]
const invoke = (revision = requestedSha) => spawnSync(runner, arguments_, {
  input: scenario === 'invalid_revision' ? 'not-a-commit\n' : revision + '\n',
  encoding: 'utf8', timeout: recovery ? 120_000 : 30_000,
})
const result = invoke()
let final = JSON.parse(fs.readFileSync('/test/state.json', 'utf8'))
const output = result.stdout + result.stderr
assert.ifError(result.error)
assert(!output.includes(prodPassword) && !output.includes(stagePassword), 'credentials leaked to output')
assert(!output.includes('SECRET_SENTINEL'), 'configuration value leaked to output')
if (crmOnly) {
  const suffix = scenario.split('_crm_only_')[1]
  const dir = `/var/lib/eth-release/config-recovery/${scope}/crm`
  const service = `crm-${scope}`
  const baseline = Object.values(initial.containers).find(item => item.project === `eth-crm-${scope}`)
  const live = Object.values(final.containers).find(item => item.project === `eth-crm-${scope}`)
  for (const item of Object.values(initial.containers).filter(item => item !== baseline)) assert.deepEqual(final.containers[item.id], item)
  assert.deepEqual(final.volumes, initial.volumes)
  assert(!output.includes(crmSecret), 'CRM credential leaked')
  if (suffix === 'recovery_success') {
    assert.equal(result.status, 0, output)
    assert.deepEqual(final.mutations, [`start-${service}-${tag}`])
    const pointer = JSON.parse(fs.readFileSync(`${dir}/current.json`))
    const file = `${dir}/${pointer.attempt}/accepted/compose.json`
    assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    assert.equal(JSON.parse(fs.readFileSync(file)).services[service].environment.NUXT_APP_SECRET, crmSecret)
    assert.equal(pointer.role, 'accepted')
    assert.deepEqual(final.probes.map(([, , route]) => route), ['/api/health', '/', '/login', '/api/auth/me', 'crm-api'])
  } else if (suffix === 'recovery_crm' || suffix === 'recovery_api_probe') {
    assert.equal(result.status, 1, output)
    assert.match(output, /rollback succeeded from verified snapshot/)
    assert.equal(live.imageId, baseline.imageId)
    const data = live.model.services[service]
    assert.equal(data.environment.NUXT_APP_SECRET, undefined)
    assert.deepEqual(Object.values(live.model.networks).map(net => net.name), ['eth-web_default'])
    assert.deepEqual(final.probes.filter(([, , , , mode]) => mode === 'legacy').map(([, , route]) => route), ['/api/health', '/', '/login'])
    assert(!fs.existsSync(`${dir}/in-flight.json`))
  } else if (suffix === 'recovery_crm_replay_fail') {
    assert.equal(result.status, 1, output)
    assert.match(output, /URGENT: CRM configuration rollback failed/)
    assert.doesNotMatch(output, /rollback succeeded/)
    assert.equal(JSON.parse(fs.readFileSync(`${dir}/in-flight.json`)).status, 'rollback-incomplete')
  } else {
    assert.equal(result.status, 1, output)
    assert.deepEqual(final.mutations, [], output)
    assert.equal(fs.readFileSync(`/etc/eth-crm/${scope}/crm.compose.yaml`, 'utf8'), '# previous crm config\n')
    assert.match(output, suffix.endsWith('no_approval') || suffix.endsWith('rotate_crm') ? /requires maintenance: NUXT_APP_SECRET/ : suffix.endsWith('wrong_approval') ? /approval does not match/ : /CRM configuration preflight failed/)
  }
  console.log(`PASS ${scenario}`)
  process.exit(0)
}
if (recoverySuccess) {
  const read = file => JSON.parse(fs.readFileSync(file))
  const snapshotRoot = `/var/lib/eth-release/config-recovery/${scope}`
  const services = { cms: ['api', 'cms'], web: [stagingStack ? 'staging-web' : 'web'], crm: [`crm-${scope}`] }
  const projects = { cms: `eth-cms-${scope}`, web: stagingStack ? 'eth-web-staging' : 'eth-web', crm: `eth-crm-${scope}` }
  const manifestRoot = { cms: '/var/lib/eth-cms-deploy/production/manifests', crm: `/var/lib/eth-crm-deploy/${scope}/manifests` }
  const manifests = app => fs.existsSync(manifestRoot[app]) ? fs.readdirSync(manifestRoot[app]).sort().map(name => `${manifestRoot[app]}/${name}`) : []
  const assertOutput = (run, expected) => {
    assert.ifError(run.error)
    const text = run.stdout + run.stderr
    assert(![prodPassword, stagePassword, 'fixture-private-'].some(secret => text.includes(secret)), 'credentials leaked to output')
    assert.equal(run.status, expected, text)
    return text
  }
  const members = (state, app) => Object.fromEntries(Object.values(state.containers)
    .filter(item => item.project === projects[app] && services[app].includes(item.service)).map(item => [item.service, item]))
  const assertPackage = (app, role, current, baseline, revision, artifactSha) => {
    const dir = `${snapshotRoot}/${app}`
    const pointer = read(`${dir}/current.json`)
    assert.match(pointer.attempt, /^[0-9a-f]{32}$/)
    assert.equal(pointer.role, role)
    assert(!fs.existsSync(`${dir}/in-flight.json`))
    const folder = `${dir}/${pointer.attempt}`
    assert.equal(read(`${folder}/result.json`).status, role === 'accepted' ? 'accept' : 'restored')
    for (const [kind, state] of [['snapshot', baseline], [role, role === 'accepted' ? current : baseline]]) {
      const filename = `${folder}/${kind}/manifest.json`
      const modelFile = `${folder}/${kind}/compose.json`
      const manifest = read(filename)
      const model = read(modelFile)
      assert.equal(fs.statSync(filename).mode & 0o777, 0o600)
      assert.equal(fs.statSync(modelFile).mode & 0o777, 0o600)
      assert.equal(manifest.checksum, createHash('sha256').update(fs.readFileSync(modelFile)).digest('hex'))
      assert.equal(manifest.attempt, pointer.attempt)
      assert.equal(manifest.role, kind)
      assert.equal(manifest.sourceSha, revision)
      const live = members(state, app)
      if (app === 'cms' && live.api) {
        assert.equal(model.services.api.environment.SPACES_AVATAR_PREFIX,
          live.api.model?.services.api.environment.SPACES_AVATAR_PREFIX)
        if (kind === 'accepted') assert.equal(model.services.api.environment.SPACES_AVATAR_PREFIX, `avatars/${scope}`)
        if (kind === 'accepted' && ['success', 'bootstrap_success'].includes(scenario.split('_recovery_')[1])) {
          for (const [key, value] of Object.entries(apiConfig(scope))) assert.equal(model.services.api.environment[key], value)
        }
      }
      assert.deepEqual(Object.keys(manifest.baseline).sort(), Object.keys(live).sort())
      assert.deepEqual(Object.keys(model.services).sort(), Object.keys(live).sort())
      for (const [service, item] of Object.entries(live)) {
        assert.equal(manifest.baseline[service].container, item.id)
        assert.equal(manifest.baseline[service].image, item.imageId)
        assert.equal(model.services[service].image, item.imageId)
        const suffix = app === 'cms' ? service : app
        const expectedName = item.model?.services[service].container_name
        if (kind === 'accepted') assert.equal(expectedName, `eth-${scope === 'production' ? 'prod' : scope}-${suffix}-1`)
        assert.equal(model.services[service].container_name, expectedName)
        assert.equal(manifest.baseline[service].revision, kind === 'accepted' ? artifactSha :
          Object.values(state.images).find(image => image.id === item.imageId).revision)
      }
    }
    return pointer
  }
  const assertMarkers = expected => {
    for (const [app, revision] of Object.entries(expected)) assert.equal(fs.readFileSync(markerPath(app), 'utf8'), `${revision}\n`, app)
  }
  const assertManifests = (live, previous, revision, artifactSha, previousTag, previousArtifactSha, before = {}) => {
    for (const app of ['cms', 'crm']) {
      if (stagingStack && app === 'cms') {
        assert.deepEqual(manifests(app), []) // CMS manifests are production-only.
        continue
      }
      const added = manifests(app).filter(file => !(before[app] ?? []).includes(file))
      assert.equal(added.length, 1, app)
      const manifest = read(added[0])
      assert.equal(manifest.sourceSha, revision)
      assert.equal(manifest.artifactSourceSha, artifactSha)
      if (app === 'cms') {
        assert.equal(manifest.previousImageTag, previousTag)
        assert.equal(manifest.apiImageId, members(live, app).api.imageId)
        assert.equal(manifest.cmsImageId, members(live, app).cms.imageId)
      } else {
        assert.equal(manifest.previousArtifactSha, previousArtifactSha)
        assert.equal(manifest.previousImageId, members(previous, app)[`crm-${scope}`]?.imageId ?? '')
        assert.equal(manifest.imageId, members(live, app)[`crm-${scope}`].imageId)
      }
    }
  }
  const allMarkers = revision => Object.fromEntries(['cms', 'web', 'crm', 'stack'].map(app => [app, revision]))
  const assertProtected = state => {
    assert.deepEqual(operatorFiles.map(file => fs.readFileSync(file)), operatorBaseline)
    assert.deepEqual(state.volumes, initial.volumes)
    for (const item of Object.values(initial.containers).filter(x=>x.service==='postgres'||x.service==='cloudflared')) assert.deepEqual(state.containers[item.id], item)
  }
  if (nameTransition) {
    assert.match(assertOutput(result, 1), /API\/CMS rollback succeeded from verified snapshot/)
    assertProtected(final)
    for (const app of Object.keys(allMarkers(requestedSha))) {
      assert.notEqual(fs.existsSync(markerPath(app)) ? fs.readFileSync(markerPath(app), 'utf8').trim() : '', requestedSha)
    }
    const pointer = assertPackage('cms', 'snapshot', final, initial, requestedSha)
    const restored = final
    for (const [service, item] of Object.entries(members(restored, 'cms'))) {
      assert.equal(item.model.services[service].container_name, undefined)
      assert.equal(item.imageId, members(initial, 'cms')[service].imageId)
    }
    const dir = `${snapshotRoot}/cms/${pointer.attempt}/snapshot`
    const files = ['compose.json', 'manifest.json'].map(file => `${dir}/${file}`)
    const saved = files.map(file => fs.readFileSync(file))
    restored.scenario = scenario.replace('_name_transition', '_success')
    fs.writeFileSync('/test/state.json', JSON.stringify(restored))
    assertOutput(invoke(), 0)
    assert.deepEqual(files.map(file => fs.readFileSync(file)), saved)
    final = read('/test/state.json')
    assertMarkers(allMarkers(requestedSha))
    for (const app of Object.keys(services)) assertPackage(app, 'accepted', final, restored, requestedSha, app === 'web' ? requestedSha : sha)
    assertManifests(final, restored, requestedSha, sha, oldTag, oldSha)
    assertProtected(final)
    console.log(`PASS ${scenario}`)
    process.exit(0)
  }
  assertOutput(result, 0)
  assertMarkers(allMarkers(requestedSha))
  const firstPointers = Object.fromEntries(Object.keys(services).map(app => [app, assertPackage(app, 'accepted', final, initial, requestedSha, app === 'web' ? requestedSha : sha)]))
  assertManifests(final, initial, requestedSha, sha, recoveryBootstrapSuccess ? '' : oldTag, recoveryBootstrapSuccess ? '' : oldSha)
  assertProtected(final)
  if (!recoveryBootstrapSuccess) {
    const next = read('/test/state.json')
    next.sha = 'f'.repeat(40)
    next.productionSha = 'c'.repeat(40)
    next.requestedSha = stagingStack ? next.sha : next.productionSha
    next.tag = next.sha.slice(0, 12)
    // New candidate artifacts must differ from the ones captured in accepted.
    for (const repo of Object.keys(next.stagingArtifacts)) {
      const id = 'sha256:' + createHash('sha256').update(`${repo}:${next.tag}`).digest('hex')
      next.images[`${repo}:${next.tag}`] = {id, revision: next.sha}
      if (!stagingStack) {
        const item = Object.values(next.containers).find(x => x.project.endsWith('-staging') && x.image === `${repo}:${tag}`)
        if (item) Object.assign(item, {image:`${repo}:${next.tag}`, imageId:id})
      }
    }
    if (!stagingStack) next.images[`eth-web-web:${next.requestedSha.slice(0, 12)}`] = {id: digest('b'), revision: next.requestedSha}
    const failedApp = stagingStack ? 'crm' : 'cms'
    next.scenario = stagingStack ? 'staging_recovery_crm' : 'stack_recovery_api'
    fs.writeFileSync('/test/state.json', JSON.stringify(next))
    assert.match(assertOutput(invoke(next.requestedSha), 1), /rollback succeeded from verified snapshot/)
    const restored = read('/test/state.json')
    assertMarkers(stagingStack ? { ...allMarkers(requestedSha), cms: next.requestedSha, web: next.requestedSha } : allMarkers(requestedSha))
    const replayed = assertPackage(failedApp, 'snapshot', restored, final, next.requestedSha)
    assert.notEqual(replayed.attempt, firstPointers[failedApp].attempt)
    assert.deepEqual(restored.mutations.slice(final.mutations.length).filter(x=>x.startsWith('replay-')), services[failedApp].map(service => `replay-${service}`))
    for (const [service, item] of Object.entries(members(restored, failedApp))) {
      assert.equal(item.image, members(final, failedApp)[service].imageId) // Config.Image is now an exact ID.
      if (failedApp === 'crm') {
        assert.equal(item.model.services[service].environment.NUXT_APP_SECRET, crmSecret)
        assert.equal(item.model.services[service].env_file, undefined)
        assert.match(fs.readFileSync(crmEnvPath, 'utf8'), /operator edit after swap/)
        assert(restored.probes.some(([, ref, route]) => ref === item.image && route === 'crm-api'))
      }
    }
    for (const app of Object.keys(services).filter(app => app !== failedApp)) {
      if (stagingStack) {
        assertPackage(app, 'accepted', restored, final, next.requestedSha, next.sha)
      } else {
        assert.deepEqual(read(`${snapshotRoot}/${app}/current.json`), firstPointers[app])
        assert.deepEqual(members(restored, app), members(final, app))
        assert(!fs.existsSync(`${snapshotRoot}/${app}/in-flight.json`))
      }
    }
    assertProtected(restored)
    const before = Object.fromEntries(['cms','crm'].map(app => [app, manifests(app)]))
    if (!stagingStack) {
      // The exact images remain available after replay, even without local tags.
      for (const repo of ['eth-cms-api','eth-cms-web']) {
        const ref = `${repo}:${tag}`
        restored.images[restored.images[ref].id] = restored.images[ref]
        delete restored.images[ref]
      }
    }
    restored.scenario = scenario
    fs.writeFileSync('/test/state.json', JSON.stringify(restored))
    assertOutput(invoke(next.requestedSha), 0)
    const released = read('/test/state.json')
    assertMarkers(allMarkers(next.requestedSha))
    for (const app of Object.keys(services)) {
      const pointer = assertPackage(app, 'accepted', released, restored, next.requestedSha, app === 'web' ? next.requestedSha : next.sha)
      assert.notEqual(pointer.attempt, firstPointers[app].attempt)
    }
    assertManifests(released, restored, next.requestedSha, next.sha, stagingStack ? tag : sha, sha, before)
    assertProtected(released)
  }
  console.log(`PASS ${scenario}`)
  process.exit(0)
}
if (recovery) {
  assert(!output.includes('fixture-private-'), 'literal credential leaked')
  assert.equal(result.status, 1, output)
  const snapshotRoot = `/var/lib/eth-release/config-recovery/${scope}`
  const suffix = scenario.split('_recovery_')[1]
  const failure = suffix === 'avatar_remove' ? 'api' : suffix === 'api_config_replay' ? 'cms' : suffix
  const replay = {api:['api','cms'],cms:['api','cms'],web:[scope==='production'?'web':'staging-web'],crm:[`crm-${scope}`]}[failure]
  if (replay) {
    assert.match(output, /rollback succeeded from verified snapshot/, output + JSON.stringify(final.mutations))
    assert.deepEqual(final.mutations.filter(x=>x.startsWith('replay-')), replay.map(x=>'replay-'+x))
    assert.equal(final.mutations.filter(x=>x==='migration').length, 1)
    const failed = failure === 'api' || failure === 'cms' ? 'cms' : failure
    const dir = `${snapshotRoot}/${failed}`
    const pointer = JSON.parse(fs.readFileSync(`${dir}/current.json`))
    assert.equal(pointer.role, 'snapshot')
    assert(!fs.existsSync(`${dir}/in-flight.json`))
    const snapshot = JSON.parse(fs.readFileSync(`${dir}/${pointer.attempt}/snapshot/compose.json`))
    for (const service of replay) {
      const live = Object.values(final.containers).find(x=>x.project===snapshot.name&&x.service===service)
      assert(live && live.imageId===snapshot.services[service].image)
      assert.deepEqual(live.model,snapshot)
      assert.equal(snapshot.services[service].healthcheck.interval,'15s')
    }
    if (failed === 'cms') {
      assert.equal(snapshot.services.api.environment.JWT_ACCESS_SECRET.replaceAll('$$','$'),literal+(scope==='production'?'prod':'stage'))
      assert.equal(snapshot.services.api.environment.SPACES_AVATAR_PREFIX, suffix === 'avatar_remove' ? `avatars/${scope}` : undefined)
      const candidate = JSON.parse(fs.readFileSync(`${dir}/${pointer.attempt}/candidate.json`))
      assert.equal(candidate.model.services.api.environment.SPACES_AVATAR_PREFIX, suffix === 'avatar_remove' ? undefined : `avatars/${scope}`)
      if (suffix === 'api_config_replay') {
        for (const [key, value] of Object.entries(apiConfig(scope, 'old'))) assert.equal(snapshot.services.api.environment[key], value)
        for (const [key, value] of Object.entries(apiConfig(scope))) assert.equal(candidate.model.services.api.environment[key], value)
      } else if (suffix === 'api') {
        for (const [key, value] of Object.entries(apiConfig(scope))) {
          assert(!Object.hasOwn(snapshot.services.api.environment, key))
          assert.equal(candidate.model.services.api.environment[key], value)
        }
      }
    }
    if (failed === 'web') assert.equal(snapshot.services[replay[0]].environment.NUXT_API_BASE_URL,'http://api-old:3001')
    if (failed === 'web' || failed === 'crm') assert.equal(fs.readFileSync(markerPath('cms'),'utf8').trim(),requestedSha)
    if (failed === 'crm') assert.equal(fs.readFileSync(markerPath('web'),'utf8').trim(),requestedSha)
    assert.notEqual(fs.existsSync(markerPath(failed)) ? fs.readFileSync(markerPath(failed),'utf8').trim() : '', requestedSha)
    if (suffix === 'web') {
      // Same SHA but changed baseline after a partial success: new attempt and
      // previous snapshot immutable; restored web is recognized from its pointer.
      const file = `${dir}/${pointer.attempt}/snapshot/compose.json`
      const before = fs.readFileSync(file)
      const second = invoke()
      assert.equal(second.status,1,second.stdout+second.stderr)
      assert.match(second.stdout,/web rollback succeeded from verified snapshot/)
      assert.deepEqual(fs.readFileSync(file),before)
      assert.notEqual(JSON.parse(fs.readFileSync(`${dir}/current.json`)).attempt,pointer.attempt)
    }
  } else if (suffix === 'replay_fail') {
    assert.match(output,/URGENT: API\/CMS configuration rollback failed/)
    assert.equal(JSON.parse(fs.readFileSync(`${snapshotRoot}/cms/in-flight.json`)).status,'rollback-incomplete')
    const second = invoke()
    assert.match(second.stderr,/incomplete previous swap/)
    assert.deepEqual(JSON.parse(fs.readFileSync('/test/state.json')).mutations, final.mutations)
  } else if (suffix === 'bootstrap') {
    assert.match(output,/first .* deployment failed; removing only new application containers/)
    assert.deepEqual(final.mutations.slice(-4), ['migration','start-api-'+tag,'stop-applications','rm-applications'])
    assert(!Object.values(final.containers).some(x=>x.project===`eth-cms-${scope}`&&['api','cms'].includes(x.service)))
    assert(!fs.existsSync(`${snapshotRoot}/cms/in-flight.json`))
  } else {
    assert.deepEqual(final.mutations,[],output)
    const maintenance = suffix.startsWith('api_config_') || ['rotate', 'avatar_wrong_scope', 'avatar_invalid', 'avatar_non_api', 'spaces_rotate', 'spaces_unknown'].includes(suffix)
    assert.match(output, suffix === 'invalid' ? /invalid configuration recovery flag/ : maintenance ? /requires maintenance/ : suffix === 'drift' ? /container or image drifted/ : suffix === 'name_migration' ? /migration must not have a fixed container name/ : suffix.startsWith('name_') ? /container name is not allowed/ : /not reproducible/)
    if (suffix.startsWith('avatar_')) assert.match(output, /SPACES_AVATAR_PREFIX/)
    if (suffix === 'spaces_rotate') assert.match(output, /SPACES_SECRET_ACCESS_KEY/)
    if (suffix === 'spaces_unknown') assert.match(output, /SPACES_UNKNOWN_CONFIG/)
    if (suffix === 'rotate') assert.match(output, /JWT_ACCESS_SECRET/)
    if (suffix.startsWith('api_config_prefix_')) assert.match(output, /SPACES_REMITTANCE_PREFIX/)
    if (suffix.startsWith('api_config_logo_')) assert.match(output, /SPACES_REMITTANCE_LOGO_PREFIX/)
    if (/^api_config_(google_|non_api)/.test(suffix)) assert.match(output, /GOOGLE_WEB_CLIENT_ID/)
  }
  assert.deepEqual(operatorFiles.map(file => fs.readFileSync(file)), operatorBaseline)
  assert.deepEqual(final.volumes,initial.volumes)
  for (const item of Object.values(initial.containers).filter(x=>x.service==='postgres'||x.service==='cloudflared')) assert.deepEqual(final.containers[item.id],item)
  assert.notEqual(fs.existsSync(markerPath('stack')) ? fs.readFileSync(markerPath('stack'),'utf8').trim() : '', requestedSha)
  console.log(`PASS ${scenario}`)
  process.exit(0)
}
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
    ['crm', 'eth-crm-staging', 'crm-staging', 'eth-crm', { 'eth-web_default': ['crm-staging'], 'eth-cms-staging_egress': [] }],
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
      (scenario === 'staging_crm_probe' ? ['/api/health', '/', '/login'] : ['/api/health', '/', '/login', '/api/auth/me', 'crm-api'])
        .map(route => ['eth-crm-staging', `eth-crm:${tag}`, route, scenario === 'staging_crm_probe' && route === '/login', route === 'crm-api' ? 'https://crm-staging.ethcargoindo.com' : 'login']))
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

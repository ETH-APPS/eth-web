// Execute the real CRM payload as root inside disposable Linux. Fake boundaries
// expose neither the host Docker socket nor any network/VM credentials.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const production = scenario.startsWith('production_')
const scope = production ? 'production' : 'staging'
const artifact = 'a'.repeat(40)
const sha = production ? 'd'.repeat(40) : artifact
const oldSha = 'b'.repeat(40)
const tag = artifact.slice(0,12)
const project = 'eth-crm-' + scope
const service = 'crm-' + scope
const imageId = 'sha256:' + '1'.repeat(64)
const oldImageId = 'sha256:' + '2'.repeat(64)
const image = 'eth-crm:' + tag
const oldImage = 'eth-crm:' + oldSha.slice(0,12)
const hasOld = ['upgrade','rollback','production_rollback','route_fallback','alias_failure'].includes(scenario)
const containers = {
  gateway: {project:'eth-web',service:'gateway',healthy:true,image:'caddy:2'},
  web: {project:'eth-web',service:'web',healthy:true,image:'web:live'},
  tunnel: {project:'eth-web-named-tunnel',service:'cloudflared',healthy:true,image:'cloudflared:live'},
  api: {project:'eth-cms-production',service:'api',healthy:true,image:'api:live'},
}
if (production) containers.staging = {project:'eth-crm-staging',service:'crm-staging',healthy:scenario!=='production_unhealthy',image,imageId}
if (hasOld) containers.old = {project,service,healthy:true,image:oldImage,imageId:oldImageId}
const images = {[oldImage]:{id:oldImageId,revision:oldSha}}
if (production || scenario==='reuse') images[image]={id:imageId,revision:artifact}
if (scenario==='production_missing') delete images[image]
const initial = {scenario,scope,sha,artifact,tag,project,service,containers,images,mutations:[],builds:0}
fs.mkdirSync('/test/bin',{recursive:true})
fs.writeFileSync('/test/state.json',JSON.stringify(initial))
const helperPath='/var/lib/eth-release/crm-'+scope+'/'+sha+'/helper.sh'
fs.mkdirSync(helperPath.slice(0,helperPath.lastIndexOf('/')),{recursive:true})
let helper=fs.readFileSync('/work/deploy/deploy-crm.sh','utf8')
helper=helper.replace("export PATH='/usr/local/sbin:","export PATH='/test/bin:/usr/local/sbin:")
  .replace('PATH=/usr/bin:/bin','PATH=/test/bin:/usr/local/bin:/usr/bin:/bin')
fs.writeFileSync(helperPath,helper,{mode:0o755})
fs.mkdirSync('/etc/eth-crm/'+scope,{recursive:true})
fs.copyFileSync('/work/deploy/crm-'+scope+'.compose.yaml','/etc/eth-crm/'+scope+'/crm.compose.yaml')
fs.chmodSync('/etc/eth-crm/'+scope+'/crm.compose.yaml',0o644)
fs.writeFileSync('/etc/eth-crm/'+scope+'/ready','v1\n',{mode:0o644})
fs.mkdirSync('/opt/eth-web/.git',{recursive:true})
assert.equal(spawnSync('/usr/sbin/useradd',['--create-home','--user-group','ethapps']).status,0)
fs.writeFileSync('/test/bin/runuser','#!/bin/sh\nshift 3\nexec "$@"\n',{mode:0o755})
fs.writeFileSync('/test/bin/df','#!/bin/sh\nfree=100000000\n[ "$SCENARIO" != low_disk ] || free=0\nprintf "Filesystem blocks used available capacity mount\\nsandbox 200000000 100 %s 1%% /\\n" "$free"\n',{mode:0o755})
fs.writeFileSync('/test/bin/git',`#!/usr/local/bin/node
const fs=require('node:fs');const s=JSON.parse(fs.readFileSync('/test/state.json','utf8'));
const args=process.argv.slice(4);
if(args[0]==='fetch'||args[0]==='status')process.exit(0);
if(args[0]==='merge-base')process.exit(s.scenario==='production_history'?1:0);
if(args[0]==='rev-parse'){
 const ref=args.at(-1);
 if(args.includes('--short=12'))console.log(s.tag);
 else if(ref.endsWith('^{tree}')){
  if(s.scenario==='production_tree_failure')process.exit(1);
  console.log(s.scenario==='production_tree_mismatch'&&ref.startsWith(s.sha)?'9'.repeat(40):'8'.repeat(40));
 } else console.log(s.scenario==='moved_head'?'e'.repeat(40):s.sha);
 process.exit(0);
}
if(args[0]==='worktree'){
 const dir=args.at(-2);fs.mkdirSync(dir+'/deploy',{recursive:true});fs.writeFileSync(dir+'/.git','fixture');
 fs.copyFileSync('${helperPath}',dir+'/deploy/deploy-crm.sh');
 fs.copyFileSync('/work/deploy/crm-'+s.scope+'.compose.yaml',dir+'/deploy/crm-'+s.scope+'.compose.yaml');
 if(s.scenario==='wrong_helper')fs.appendFileSync(dir+'/deploy/deploy-crm.sh','# stale');
 process.exit(0);
}
throw new Error('Unexpected Git operation: '+args);
`,{mode:0o755})
fs.writeFileSync('/test/bin/docker',`#!/usr/local/bin/node
const fs=require('node:fs');const file='/test/state.json';const s=JSON.parse(fs.readFileSync(file,'utf8'));const a=process.argv.slice(2);
const value=flag=>a[a.indexOf(flag)+1];const save=()=>fs.writeFileSync(file,JSON.stringify(s));
if(a[0]==='network')process.exit(0);
if(a[0]==='info'){console.log('/test');process.exit(0)}
if(a[0]==='builder'){
 if(a.includes('--help'))console.log('--max-used-space --min-free-space --reserved-space');
 process.exit(s.scenario==='cache_failure'&&!a.includes('--help')?1:0);
}
if(a[0]==='ps'){
 if(a.includes('--format')){for(const [id,c]of Object.entries(s.containers))console.log(id+' '+c.project);process.exit(0)}
 const filters=a.filter((x,i)=>a[i-1]==='--filter');
 const p=filters.find(x=>x.includes('.project=')).split('=').at(-1),v=filters.find(x=>x.includes('.service=')).split('=').at(-1);
 for(const[id,c]of Object.entries(s.containers))if(c.project===p&&c.service===v)console.log(id);
 process.exit(0);
}
if(a[0]==='inspect'){
 const c=s.containers[a.at(-1)];if(!c)process.exit(1);const f=value('--format');
 if(f.includes('.State.Status'))console.log('running '+(c.healthy?'healthy':'unhealthy'));
 else if(f.includes('.Config.Image'))console.log(c.image);
 else if(f.includes('.Image'))console.log(c.imageId);
 else if(f.includes('len .NetworkSettings'))console.log('1');
 else if(f.includes('.Aliases'))console.log(s.scenario==='alias_failure'&&c.image===('${image}')?'web\\n'+s.service:s.service);
 else throw new Error('Unknown inspect');process.exit(0);
}
if(a[0]==='image'&&a[1]==='inspect'){
 const i=s.images[a.at(-1)]??Object.values(s.images).find(i=>i.id===a.at(-1));if(!i)process.exit(1);
 if(a.includes('--format'))console.log(value('--format').includes('.Id')?i.id:i.revision);process.exit(0);
}
if(a[0]==='build'){
 s.builds++;save();if(s.scenario==='build_failure')process.exit(1);
 s.images[value('--tag')]={id:'${imageId}',revision:s.sha};save();process.exit(0);
}
if(a[0]==='compose'){
 if(value('--project-name')!==s.project)throw new Error('Wrong mutation project');
 const command=a[a.indexOf('--file')+2];if(command==='config')process.exit(0);
 if(a.at(-1)!==s.service)throw new Error('Wrong service');
 if(command==='up'){
  const tag=process.env.IMAGE_TAG;const image='eth-crm:'+tag;
  for(const[id,c]of Object.entries(s.containers))if(c.project===s.project)delete s.containers[id];
  s.containers.current={project:s.project,service:s.service,image,imageId:s.images[image].id,
   healthy:!(tag===s.tag&&['bootstrap_failure','rollback','production_rollback'].includes(s.scenario))};
  s.mutations.push('up-'+tag);save();process.exit(0);
 }
 if(command==='stop'||command==='rm'){
  if(command==='rm')delete s.containers.current;
  s.mutations.push(command);save();process.exit(0);
 }
}
throw new Error('Unsafe or unexpected Docker operation: '+a);
`,{mode:0o755})
fs.writeFileSync('/test/bin/curl',`#!/usr/local/bin/node
const fs=require('node:fs');const s=JSON.parse(fs.readFileSync('/test/state.json','utf8'));const a=process.argv.slice(2);
const expected=s.scope==='staging'?'crm-staging.ethcargoindo.com':'crm.ethcargoindo.com';
if(a[a.indexOf('--header')+1]!=='Host: '+expected)throw new Error('Wrong CRM hostname');
const path=new URL(a.at(-1)).pathname;const candidate=s.containers.current?.image==='${image}';
const bad=s.scenario==='route_fallback'&&candidate;
console.log(path==='/api/health'?'{"status":"ok"}':bad?'<title>Other app</title>':'<title>Segera hadir | ETH Cargo CRM</title>');
console.log(s.scenario==='redirect'?'302':'200');
`,{mode:0o755})
const result=spawnSync('/bin/bash',[helperPath,...(scenario==='arguments'?['unexpected']:[])],{
 input:scenario==='invalid_sha'?'no\n':scenario==='extra_input'?sha+'\nextra\n':sha+'\n',
 env:{...process.env,ETH_RELEASE_SCOPE:scope},encoding:'utf8',timeout:30000,
})
const output=result.stdout+result.stderr
const final=JSON.parse(fs.readFileSync('/test/state.json','utf8'))
for(const[id,item]of Object.entries(initial.containers))if(item.project!==project)assert.deepEqual(final.containers[id],item,output)
const successful=['bootstrap','upgrade','reuse','production_promote'].includes(scenario)
assert.equal(result.status===0,successful,output)
if(production)assert.equal(final.builds,0,'Production rebuilt CRM')
if(successful){
 assert.equal(final.containers.current.image,image);
 const dir='/var/lib/eth-crm-deploy/'+scope+'/manifests';const names=fs.readdirSync(dir).filter(n=>n.endsWith('.json'));
 assert.equal(names.length,1);const m=JSON.parse(fs.readFileSync(dir+'/'+names[0],'utf8'));
 assert.equal(m.sourceSha,sha);assert.equal(m.artifactSourceSha,artifact);assert.equal(m.imageId,imageId);
 assert.equal(m.previousImageId,hasOld?oldImageId:'');
}else if(['rollback','production_rollback','route_fallback','alias_failure'].includes(scenario)){
 assert.equal(final.containers.current.image,oldImage,output);assert(output.includes('rollback succeeded'),output);
}else if(['bootstrap_failure','redirect'].includes(scenario)){
 assert.equal(final.containers.current,undefined);assert.deepEqual(final.mutations.slice(-2),['stop','rm']);
}else assert.deepEqual(final.mutations,[],output)
console.log('PASS CRM '+scenario)

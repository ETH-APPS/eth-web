// Real operator installer in isolated Linux. No host socket, network or VM files.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const scenario = process.env.SCENARIO
const sha = 'a'.repeat(40)
const existing = ['upgrade', 'rollback'].includes(scenario)
const targets = [
  '/usr/local/sbin/deploy-eth-crm-staging', '/usr/local/sbin/deploy-eth-crm-production',
  '/etc/eth-crm/staging/crm.compose.yaml', '/etc/eth-crm/production/crm.compose.yaml',
  '/etc/sudoers.d/github-runner-deploy-eth-crm',
]
const sources = ['release/launcher.sh', 'release/launcher.sh', 'compose/apps.compose.yaml',
  'compose/apps.compose.yaml', 'sudoers/github-runner-crm.sudoers']
const modes = [0o755, 0o755, 0o644, 0o644, 0o440]
const privateEnv = '/etc/eth-crm/staging/crm.env'
for (const directory of ['/test/bin', '/etc/sudoers.d', '/usr/local/lib/eth-release',
  '/opt/eth-web/.git', '/etc/eth-crm/staging', '/etc/eth-crm/production']) fs.mkdirSync(directory, {recursive:true})
for (const [i, target] of targets.entries()) if (existing) fs.writeFileSync(target, 'previous '+i+'\n', {mode:modes[i]})
if (existing) fs.writeFileSync(privateEnv, 'unchanged fixture\n', {mode:0o600})
const legacy = ['deploy-eth-cms-staging', 'deploy-eth-cms-production', 'deploy-eth-web', 'deploy-eth-web-staging']
for (const entry of legacy) fs.writeFileSync('/usr/local/sbin/'+entry, 'untouched legacy\n', {mode:0o755})
const storage = '/usr/local/lib/eth-release/storage-lifecycle.py'
fs.copyFileSync('/work/deploy/ops/storage/lifecycle.py', storage)
if (scenario === 'storage_mismatch') fs.appendFileSync(storage, '# old version')
if (scenario === 'ready') fs.writeFileSync('/etc/eth-crm/staging/ready', 'already active\n')
if (scenario === 'unsafe_target') fs.symlinkSync('/test/missing', targets[0])
fs.writeFileSync('/test/bin/runuser', '#!/bin/sh\nshift 3\nexec "$@"\n', {mode:0o755})
fs.writeFileSync('/test/bin/git', `#!/usr/local/bin/node
const fs=require('node:fs'); const a=process.argv.slice(4);
if(a[0]!=='show'||!a[1].startsWith('${sha}:deploy/'))throw new Error('Unexpected Git source');
const name=a[1].split(':deploy/')[1];
if(!['release/launcher.sh','compose/apps.compose.yaml','compose/apps.compose.yaml','sudoers/github-runner-crm.sudoers','ops/storage/lifecycle.py'].includes(name))throw new Error('Unexpected source');
process.stdout.write(fs.readFileSync('/work/deploy/'+name));
`, {mode:0o755})
fs.writeFileSync('/test/bin/visudo', `#!/usr/local/bin/node
const fs=require('node:fs');const a=process.argv.slice(2);
if(a[0]!=='-cf'||fs.readFileSync(a[1],'utf8')!==fs.readFileSync('/work/deploy/sudoers/github-runner-crm.sudoers','utf8'))throw new Error('Wrong sudoers');
process.exit(process.env.SCENARIO==='invalid_sudoers'?1:0);
`, {mode:0o755})
fs.writeFileSync('/test/bin/docker', `#!/usr/local/bin/node
const a=process.argv.slice(2);
if(a[0]!=='compose'||a.slice(-3).join(' ')!=='config --no-env-resolution --quiet')throw new Error('Installer read env or mutated Docker');
if(!['eth-crm-staging','eth-crm-production'].includes(a[a.indexOf('--project-name')+1]))throw new Error('Wrong project');
process.exit('${scenario}'==='invalid_compose'?1:0);
`, {mode:0o755})
fs.writeFileSync('/test/bin/install', `#!/usr/local/bin/node
const fs=require('node:fs');const {spawnSync}=require('node:child_process');const a=process.argv.slice(2);
if(a.at(-1).includes('.install.')){
 const count=Number(fs.existsSync('/test/count')?fs.readFileSync('/test/count','utf8'):0)+1;fs.writeFileSync('/test/count',String(count));
 if(['rollback','first_failure'].includes(process.env.SCENARIO)&&count===4)process.exit(1);
}
const r=spawnSync('/usr/bin/install',a,{stdio:'inherit'});process.exit(r.status??1);
`, {mode:0o755})
const installer=fs.readFileSync('/work/deploy/install/crm.sh','utf8')
  .replace("export PATH='/usr/local/sbin:","export PATH='/test/bin:/usr/local/sbin:")
  .replace('PATH=/usr/bin:/bin','PATH=/test/bin:/usr/local/bin:/usr/bin:/bin')
fs.writeFileSync('/test/installer.sh',installer)
const locked=scenario==='lock_busy'
const r=spawnSync(locked?'/usr/bin/flock':'/bin/bash',
  [...(locked?['--exclusive','/run/lock/eth-release-deploy.lock','/bin/bash']:[]),'/test/installer.sh',sha],
  {encoding:'utf8',timeout:30000})
const output=r.stdout+r.stderr
const success=['bootstrap','upgrade'].includes(scenario)
assert.equal(r.status===0,success,output)
for(const entry of legacy)assert.equal(fs.readFileSync('/usr/local/sbin/'+entry,'utf8'),'untouched legacy\n')
for(const[i,target]of targets.entries()){
  if(success){
    assert.equal(fs.readFileSync(target,'utf8'),fs.readFileSync('/work/deploy/'+sources[i],'utf8'))
    assert.equal(fs.statSync(target).mode&0o777,modes[i]);assert.equal(fs.statSync(target).uid,0)
  }else if(existing)assert.equal(fs.readFileSync(target,'utf8'),'previous '+i+'\n',output)
  else if(scenario==='unsafe_target'&&i===0)assert(fs.lstatSync(target).isSymbolicLink())
  else assert(!fs.existsSync(target),target+' unexpectedly installed\n'+output)
}
for(const scope of ['staging','production'])
  assert.equal(fs.existsSync('/etc/eth-crm/'+scope+'/ready'),scenario==='ready'&&scope==='staging')
assert.equal(fs.readFileSync(storage,'utf8'),fs.readFileSync('/work/deploy/ops/storage/lifecycle.py','utf8')+(scenario==='storage_mismatch'?'# old version':''))
assert.equal(fs.existsSync(privateEnv), existing)
if (existing) {
  assert.equal(fs.readFileSync(privateEnv, 'utf8'), 'unchanged fixture\n')
  assert.equal(fs.statSync(privateEnv).mode & 0o777, 0o600)
}
assert(!fs.existsSync('/etc/eth-crm/production/crm.env'))
console.log('PASS CRM installer '+scenario)

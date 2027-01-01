'use strict';

// OpenCode starts one background worker instead of blocking on several game steps.
const fs=require('node:fs');
const path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=path.join(root,'runs');
const stateFile=path.join(dir,'story-runner.json');
const logFile=path.join(dir,'story-runner.log');
const steps=[['kickoff','story-kickoff.cjs'],['hero','story-hero-replay.cjs'],
 ['next','story-next.cjs']];

function readState(){try{return JSON.parse(fs.readFileSync(stateFile,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function writeState(value){fs.mkdirSync(dir,{recursive:true});const tmp=stateFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...value,updatedAt:new Date().toISOString()},null,2));fs.renameSync(tmp,stateFile);}
function alive(pid){if(!Number.isInteger(pid)||pid<=0)return false;try{process.kill(pid,0);return true;}catch{return false;}}
function transcript(start=0){
 try{
  const size=fs.statSync(logFile).size,offset=Math.max(start,size-65536),length=size-offset;
  const fd=fs.openSync(logFile,'r');let bytes;
  try{bytes=Buffer.alloc(length);fs.readSync(fd,bytes,0,length,offset);}finally{fs.closeSync(fd);}
  return bytes.toString('utf8').split(/\r?\n/).filter(line=>
   /^\[(?:Story dialogue \d+|Challenge question|Agent answer, accepted)\] /.test(line)).slice(-8);
 }catch(error){if(error.code==='ENOENT')return [];throw error;}
}
function status(){const state=readState();if(!state)return {status:'not-started'};
 const current=state.status==='running'&&!alive(state.pid)?{...state,status:'interrupted',reason:'Worker process is no longer running'}:state;
 return {...current,lastOutcome:current.status==='running'&&current.currentObjective?null:current.lastOutcome,
  recentTranscript:transcript(current.logStart||0)};}
function waitForResult(seconds=25){
 const deadline=Date.now()+Math.max(1,Math.min(60,seconds))*1000;
 let current=status();
 while(current.status==='running'&&Date.now()<deadline){
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250);
  current=status();
 }
 return current;
}
function start(){
 const prior=status();
 const shown=spawnSync(process.execPath,[path.join(__dirname,'story-visible.cjs')],
  {cwd:root,encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
 if(shown.error||shown.status!==0)throw Error(`Could not show the borrowed game window: ${shown.error?.message||shown.stderr?.trim()||shown.status}`);
 const visibility=JSON.parse(shown.stdout);
 if(visibility.status!=='game-window-visible')throw Error('Borrowed game window visibility was not verified');
 if(prior.status==='running')return {...prior,visibility,note:'Story worker is already running'};
 fs.mkdirSync(dir,{recursive:true});
 let pid;
 if(process.platform==='win32'){
  // Start-Process escapes the parent console's Windows job/pipe lifetime.
  const command='Start-Process -FilePath $env:HHC_STORY_NODE -ArgumentList (\'"\'+$env:HHC_STORY_SCRIPT+\'" worker\') -WindowStyle Hidden -PassThru | Select-Object -ExpandProperty Id';
  const launched=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{
   cwd:root,env:{...process.env,HHC_STORY_NODE:process.execPath,HHC_STORY_SCRIPT:__filename},
   encoding:'utf8',windowsHide:true,timeout:10000});
  if(launched.error||launched.status!==0)throw Error(`Could not start Story worker: ${launched.error?.message||launched.stderr?.trim()||launched.status}`);
  pid=Number(launched.stdout.trim());
  if(!Number.isInteger(pid)||pid<=0)throw Error('Story worker returned no process ID');
 }else{
  const child=spawn(process.execPath,[__filename,'worker'],{cwd:root,detached:true,stdio:'ignore'});
  child.unref();pid=child.pid;
 }
 writeState({status:'running',phase:'starting',pid,startedAt:new Date().toISOString(),log:'runs/story-runner.log',visibility,
  logStart:fs.existsSync(logFile)?fs.statSync(logFile).size:0});
 return status();
}
function summary(output){
 const lines=output.split(/\r?\n/);
 for(let i=lines.length-1;i>=0;i--)if(lines[i].trim()==='{')try{
  const value=JSON.parse(lines.slice(i).join('\n'));
  return {status:value.status||null,objectiveId:value.objectiveId||null,area:value.area||null,
   objectiveIds:Array.isArray(value.objectiveIds)?value.objectiveIds:undefined,
   incomplete:Array.isArray(value.incomplete)?value.incomplete.map(x=>x.objectiveId):undefined,
   attempts:Array.isArray(value.attempts)?value.attempts.map(x=>({objectiveId:x.objectiveId,status:x.status})):undefined,
   next:value.next||null,resultStatus:value.resultStatus||null,
   resultStatusDetail:value.resultStatusDetail||null,
   endgameVerified:value.endgameVerified===true,
   freshEndgameCompletion:value.freshEndgameCompletion===true};
 }catch{}
 return {status:'unparsed-result'};
}
function blocked(outcome){return /blocked|unavailable|unverified|unparsed-result/.test(outcome.status||'');}
function deferrableGate(objectiveId,detail){
 if(!['objMicrosoft','objPrishing','objRouter','objNemetwiist'].includes(objectiveId))return false;
 if(detail==='gate-launch-unavailable')return true;
 if(objectiveId==='objMicrosoft')return detail==='challenge-instance-unavailable';
 return detail==='instance-unavailable';
}
function deferredReason(ids){return `Challenge instances unavailable: ${ids.join(', ')}. FrostLink remains gated.`;}
function campaignStep(state,target){return {...state,phase:'campaign',currentObjective:target.objectiveId||null,lastOutcome:null};}
function worker(){
 // The parent must publish the PID before this child updates the same state.
 let state;for(let i=0;i<40;i++){state=readState();if(state?.pid===process.pid)break;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);}
 if(state?.pid!==process.pid)throw Error('Story worker start handshake failed');
 for(const [phase,file] of steps){
  state={...state,phase};writeState(state);
  fs.appendFileSync(logFile,`\n[Story worker] ${phase} started ${new Date().toISOString()}\n`);
  const result=spawnSync(process.execPath,[path.join(__dirname,file)],{cwd:root,encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024});
  fs.appendFileSync(logFile,(result.stdout||'')+(result.stderr||''));
  if(result.error||result.status!==0){writeState({...state,status:'blocked',reason:result.error?.message||`Exit code ${result.status}`});return;}
  const outcome=summary(result.stdout||'');state={...state,lastOutcome:outcome};writeState(state);
  if(blocked(outcome)){writeState({...state,status:'blocked',reason:outcome.next||`${phase} returned ${outcome.status}`});return;}
 }
 const retry=spawnSync(process.execPath,[path.join(__dirname,'story-deferrals.cjs'),'retry'],
  {cwd:root,encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
 if(retry.error||retry.status!==0){writeState({...state,status:'blocked',phase:'campaign',reason:'Could not prepare deferred challenges for retry'});return;}
 for(let index=0;index<24;index++){
  const selected=spawnSync(process.execPath,[path.join(__dirname,'story-next-target.cjs')],
   {cwd:root,encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
  if(selected.error||selected.status!==0){writeState({...state,status:'blocked',phase:'campaign',reason:'Could not select the next Story objective'});return;}
  const target=summary(selected.stdout||'');
  state=campaignStep(state,target);writeState(state);
  if(target.status==='objectives-deferred'){
   writeState({...state,status:'blocked',lastOutcome:target,
    reason:deferredReason(target.objectiveIds||[])});return;
  }
  fs.appendFileSync(logFile,`\n[Story worker] campaign step ${index+1} ${target.objectiveId||'endgame'} started ${new Date().toISOString()}\n`);
  const result=spawnSync(process.execPath,[path.join(__dirname,'story-auto-step.cjs')],
   {cwd:root,encoding:'utf8',timeout:12*60*1000,maxBuffer:8*1024*1024});
  fs.appendFileSync(logFile,(result.stdout||'')+(result.stderr||''));
  if(result.error||result.status!==0){writeState({...state,status:'blocked',reason:result.error?.message||`Campaign step exited ${result.status}`});return;}
  const outcome=summary(result.stdout||'');state={...state,lastOutcome:outcome};writeState(state);
  if(outcome.status==='story-objective-verified')continue;
  if(outcome.status==='endgame-verified'&&outcome.endgameVerified){writeState({...state,status:'completed',phase:'endgame'});return;}
  if(deferrableGate(target.objectiveId,outcome.resultStatusDetail)){
   const deferred=spawnSync(process.execPath,[path.join(__dirname,'story-deferrals.cjs'),'add',target.objectiveId,outcome.resultStatusDetail],
    {cwd:root,encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
   if(!deferred.error&&deferred.status===0){
    fs.appendFileSync(logFile,`[Story worker] ${target.objectiveId} challenge instance unavailable; objective deferred for this player\n`);
    continue;
   }
  }
  const needsAdapter=['story-adapter-required','story-route-required'].includes(outcome.status);
  writeState({...state,status:needsAdapter?'needs-specialist':'blocked',
   reason:outcome.status==='endgame-contact-observed'?'Santa was contacted; the endgame record still requires verification':
    `${target.objectiveId||'Endgame'}: ${outcome.resultStatusDetail||outcome.resultStatus||outcome.status}`});return;
 }
 writeState({...state,status:'blocked',phase:'campaign',reason:'Campaign step limit reached without a verified endgame'});
}
function main(args=process.argv.slice(2)){
 const command=args[0]||'status';
 if(command==='worker'){worker();return;}
 if(command==='start'){const started=start();console.log(JSON.stringify(args[1]==='--wait'?waitForResult(Number(args[2])||25):started,null,2));return;}
 if(command==='restart'){
  if(status().status==='running')throw Error('Story worker is still running');
  fs.rmSync(stateFile,{force:true});console.log(JSON.stringify(start(),null,2));return;
 }
 if(command==='sync'){
  const prior=readState();if(!prior)throw Error('Story worker has not started');
  if(status().status==='running')throw Error('Story worker is still running');
  const selected=spawnSync(process.execPath,[path.join(__dirname,'story-next-target.cjs')],
   {cwd:root,encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
  if(selected.error||selected.status!==0)throw Error('Could not read the current Story target');
  const target=summary(selected.stdout||'');
  if(target.status!=='objectives-deferred')throw Error('No deferred objective state to synchronise');
  writeState({...prior,status:'blocked',phase:'campaign',currentObjective:null,lastOutcome:target,
   reason:deferredReason(target.objectiveIds||[])});
  console.log(JSON.stringify(status(),null,2));return;
 }
 if(command==='status'){console.log(JSON.stringify(status(),null,2));return;}
 throw Error('Use start, status, or restart');
}
if(require.main===module)try{main();}catch(error){
 if(process.argv[2]==='worker')try{writeState({...readState(),status:'blocked',reason:error.message});fs.appendFileSync(logFile,`\n[Story worker error] ${error.message}\n`);}catch{}
 else console.error(error.message);
 process.exitCode=1;
}
module.exports={alive,status,summary,blocked,deferrableGate,deferredReason,campaignStep,steps};

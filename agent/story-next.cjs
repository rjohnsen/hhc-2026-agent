'use strict';

// Deterministic resume action before OpenCode starts model planning.
const fs=require('node:fs');
const path=require('node:path');
const {run,jsonResult,configure}=require('./story-kickoff.cjs');

function savedState(root,id){
 try{return JSON.parse(fs.readFileSync(path.join(root,'world','objectives',`${id}.json`),'utf8')).state||'unknown';}
 catch(error){if(error.code==='ENOENT')return 'unknown';throw error;}
}

function main(){
 const context=configure(jsonResult(run(['story','preflight'])));
 const session=jsonResult(run(['campaign','story','status'])).session;
 if(session?.status!=='session-matched'||session.kind!=='fresh'){
  console.log(JSON.stringify({status:'next-action-unavailable',reason:'No matching fresh Story session'},null,2));return;
 }
 const state=savedState(context.root,'objSorting');
 if(state==='verified_complete'){
  const sarifState=savedState(context.root,'objSarif');
  if(sarifState==='verified_complete'){
   console.log(JSON.stringify({status:'next-action-deferred',objectiveId:'objSarif',state:sarifState,next:'Continue with the next unverified objective.'},null,2));return;
  }
  let scene=jsonResult(run(['inspect']));
  if(scene.area==='staging'){
   run(['travel','stagingapproach']);
   scene=jsonResult(run(['inspect']));
  }
  if(scene.area!=='approach'){
   console.log(JSON.stringify({status:'next-action-blocked',objectiveId:'objSarif',area:scene.area,reason:'SARIF terminal is in Castle Approach'},null,2));return;
  }
  const scope=jsonResult(run(['tabs','status']));
  if(scope.status!=='no-active-tab-scope')throw Error(`Another challenge scope is active: ${scope.objectiveId||'unknown'}`);
  run(['tabs','begin','objSarif']);
  let result;
  try{result=jsonResult(run(['campaign','story','objective','objSarif']));}
  finally{run(['tabs','cleanup']);}
  console.log(JSON.stringify({status:result.status==='verified-complete'?'next-action-verified':'next-action-pending',objectiveId:'objSarif',resultStatus:result.status,area:scene.area},null,2));
  return;
 }
 if(!['technical_success','npc_return','completion_check'].includes(state)){
  console.log(JSON.stringify({status:'next-action-deferred',objectiveId:'objSorting',state,
   next:state==='verified_complete'?'Continue with the next unverified objective.':'Inspect the current objective and writeup before acting.'},null,2));return;
 }
 let scene=jsonResult(run(['inspect']));
 if(scene.area==='staging'){
  run(['travel','stagingapproach']);
  scene=jsonResult(run(['inspect']));
 }
 if(scene.area!=='approach'){
  console.log(JSON.stringify({status:'next-action-blocked',objectiveId:'objSorting',area:scene.area,reason:'Sorting NPC is in Castle Approach'},null,2));return;
 }
 const result=jsonResult(run(['campaign','story','objective','objSorting']));
 console.log(JSON.stringify({status:result.status==='verified-complete'?'next-action-verified':'next-action-pending',
  objectiveId:'objSorting',resultStatus:result.status,area:scene.area,
  next:result.status==='verified-complete'?'Continue with SARIF in Castle Approach.':'Inspect Sorting NPC and badge evidence.'},null,2));
}

if(require.main===module){try{main();}catch(error){console.error(`Story next action blocked: ${error.message}`);process.exitCode=1;}}
module.exports={savedState};

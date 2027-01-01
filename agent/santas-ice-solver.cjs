'use strict';

const {ChallengeSessionManager}=require('./challenge-session.cjs');

const ORIGIN='https://santas-ice.2026.holidayhackchallenge.com';
const TRAINING='relight-the-toyshop-training';
const ENTRANCE='clear-the-toyshop-entrance';
const TRAINING_FINGERPRINT='ff51181f4d01';
const ENTRANCE_FINGERPRINT='5f46caec6343';
const TRAINING_MOVES=Object.freeze([
 {x:5,y:8,alive:true},
 {x:7,y:8,alive:false},
 {x:4,y:4,alive:true},
 null,
 null
]);
const GOLD_MOVES=Object.freeze([
 {x:6,y:5,alive:true},
 {x:7,y:7,alive:false},
 ...Array(11).fill(null)
]);
const SILVER_MOVES=Object.freeze([
 {x:6,y:5,alive:true},
 {x:7,y:7,alive:false},
 {x:3,y:4,alive:false},
 {x:4,y:6,alive:true},
 ...Array(12).fill(null)
]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function assignment(overview,key){
 return overview?.assignments?.find(item=>item.assignment_key===key)||null;
}

function trainingGoalMet(attempt){
 const goal=attempt?.goal||{};
 return attempt?.generation===5&&goal.stable===true&&goal.habitat_ok===true&&goal.qualified===true&&goal.habitat_population===4;
}

function goldGoalMet(attempt){
 const goal=attempt?.goal||{};
 return attempt?.generation===13&&goal.entrance_clear===true&&goal.stable===true&&goal.qualified===true&&attempt?.edits_used===2&&attempt?.earnable_grade==='Gold';
}

function silverGoalMet(attempt){
 const goal=attempt?.goal||{};
 return goal.entrance_clear===true&&goal.stable===true&&goal.qualified===true&&attempt?.edits_used===4&&attempt?.earnable_grade==='Silver';
}

function matchingOfficialRecord(attempt,id,grade){
 return (attempt?.official_records||[]).find(record=>record.target_attempt_id===id&&record.grade===grade)||null;
}

function verifyReplay({silver,silverId,goldProofIssued,submission,confirmed}){
 const record=matchingOfficialRecord(confirmed,silverId,'Gold');
 const presentation=confirmed?.presentation||{};
 return {
  verified:confirmed?.attempt?.earnable_grade==='Silver'&&confirmed?.attempt?.edits_used===4&&goldProofIssued===true&&submission?.ok===true&&!!record&&/contradiction/i.test(String(presentation.workshop_integrity_status||'')),
  silverAttemptId:silverId,
  actualGrade:confirmed?.attempt?.earnable_grade||null,
  editsUsed:confirmed?.attempt?.edits_used??null,
  officialGrade:record?.grade||null,
  officialRecordId:record?.id||null,
  workshopIntegrityStatus:presentation.workshop_integrity_status||null
 };
}

async function api(frame,path,body){
 return frame.evaluate(async({path,body})=>{
  const csrf=document.querySelector('meta[name="csrf-token"]')?.content||null;
  if(!csrf)return {ok:false,httpStatus:0,error:'csrf-missing'};
  const response=await fetch(path,{
   method:body===undefined?'GET':'POST',
   credentials:'same-origin',
   headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,...(body===undefined?{Accept:'application/json'}:{})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const data=await response.json().catch(()=>({}));
  return {ok:response.ok,httpStatus:response.status,...data};
 },{path,body});
}

async function requireApi(frame,path,body,label){
 const result=await api(frame,path,body);
 if(!result.ok)throw Error(`${label} failed: HTTP ${result.httpStatus}${result.error||result.message?` (${String(result.error||result.message).slice(0,120)})`:''}`);
 return result;
}

async function overview(frame){
 return requireApi(frame,'/api/overview',undefined,'Overview');
}

async function attemptState(frame,id){
 return requireApi(frame,`/api/attempts/${encodeURIComponent(id)}`,undefined,'Attempt');
}

async function waitForAssignment(frame,key,predicate,{timeoutMs=8000}={}){
 const deadline=Date.now()+timeoutMs;
 let latest=null;
 while(Date.now()<deadline){
  latest=assignment(await overview(frame),key);
  if(latest&&(!predicate||predicate(latest)))return latest;
  await sleep(150);
 }
 return latest;
}

async function showCampaignOverview(frame){
 const buttons=frame.locator('button',{hasText:/^Overview$/i}).filter({visible:true});
 if(await buttons.count()===1){
  await buttons.first().click({timeout:5000});
  await sleep(300);
  return true;
 }
 return false;
}

async function startAssignment(frame,key,buttonText){
 const selector=new RegExp('^'+buttonText.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','i');
 let button=frame.getByRole('button',{name:selector}).filter({visible:true});
 let count=await button.count();
 if(count===0&&await showCampaignOverview(frame)){
  await sleep(300);
  button=frame.getByRole('button',{name:selector}).filter({visible:true});
  count=await button.count();
 }
 if(count!==1)return {status:'start-control-ambiguous',key,count};
 if(await button.first().isDisabled())return {status:'start-control-disabled',key};
 await button.first().click({timeout:5000});
 const updated=await waitForAssignment(frame,key,item=>Boolean(item.latest_attempt_id));
 return {status:updated?.latest_attempt_id?'assignment-started':'start-unverified',key,latest_attempt_id:updated?.latest_attempt_id||null};
}

async function pulseSequence(frame,attemptId,moves,{stopOnGoal=null}={}){
 const base=`/api/attempts/${encodeURIComponent(attemptId)}`;
 let state=await attemptState(frame,attemptId);
 for(let index=0;index<moves.length;index++){
  const move=moves[index];
  await requireApi(frame,`${base}/pulse`,{revision:state.attempt.revision,...(move?{edit:move}:{})},`Pulse ${index+1}`);
  state=await attemptState(frame,attemptId);
  if(stopOnGoal&&stopOnGoal(state.attempt))break;
 }
 return state;
}

async function ensureTraining(frame,{record=async()=>{}}={}){
 let current=await overview(frame);
 if(current.training_recorded===true||assignment(current,TRAINING)?.completed===true){
  return {status:'already-recorded',trainingRecorded:true,priorCompleted:true};
 }
 let item=assignment(current,TRAINING);
 if(!item)throw Error('Training assignment is missing');
 let started=false;
 if(!item.latest_attempt_id){
  const start=await startAssignment(frame,TRAINING,'Begin Relight the Toyshop');
  if(start.status!=='assignment-started')throw Error(`Could not start training: ${start.status}`);
  started=true;
  item=assignment(await overview(frame),TRAINING);
 }
 let base=`/api/attempts/${encodeURIComponent(item.latest_attempt_id)}`;
 let loaded=await attemptState(frame,item.latest_attempt_id);
 if(loaded.attempt.generation!==0||loaded.attempt.board_fingerprint!==TRAINING_FINGERPRINT){
  const restarted=await requireApi(frame,`${base}/restart`,{revision:loaded.attempt.revision},'Training restart');
  if(!restarted.ok)throw Error('Training attempt could not be restarted cleanly');
  const refreshed=assignment(await overview(frame),TRAINING);
  base=`/api/attempts/${encodeURIComponent(refreshed.latest_attempt_id)}`;
  loaded=await attemptState(frame,refreshed.latest_attempt_id);
 }
 if(loaded.attempt.generation!==0||loaded.attempt.board_fingerprint!==TRAINING_FINGERPRINT)
  throw Error('Unexpected training starting board; no pulses sent');
 const finalState=await pulseSequence(frame,loaded.attempt.id,TRAINING_MOVES);
 if(!trainingGoalMet(finalState.attempt))throw Error(`Training objective not met: ${JSON.stringify(finalState.attempt.goal)}`);
 await requireApi(frame,`${base}/record-training`,{revision:finalState.attempt.revision},'Record training');
 const updated=await overview(frame);
 if(updated.training_recorded!==true)throw Error('Server did not register training completion');
 await record('santas_ice_training_recorded',{editsUsed:finalState.attempt.edits_used,generation:finalState.attempt.generation,pulses:TRAINING_MOVES.length});
 const page=frame.page();
 await page.reload({waitUntil:'domcontentloaded',timeout:30000});
 await sleep(400);
 await showCampaignOverview(page.mainFrame());
 return {status:'recorded',trainingRecorded:true,started,editsUsed:finalState.attempt.edits_used,generation:finalState.attempt.generation};
}

async function ensureEntranceStarted(frame){
 let item=assignment(await overview(frame),ENTRANCE);
 if(!item)throw Error('Entrance assignment is missing');
 if(!item.latest_attempt_id){
  const start=await startAssignment(frame,ENTRANCE,'Begin Clear the Toyshop Entrance');
  if(start.status!=='assignment-started')throw Error(`Could not start entrance assignment: ${start.status}`);
  item=assignment(await overview(frame),ENTRANCE);
 }
 return item;
}

async function restartAttempt(frame,item){
 const before=await attemptState(frame,item.latest_attempt_id);
 await requireApi(frame,`/api/attempts/${encodeURIComponent(item.latest_attempt_id)}/restart`,{revision:before.attempt.revision},'Attempt restart');
 const after=assignment(await overview(frame),item.assignment_key);
 if(!after?.latest_attempt_id)throw Error('Restart produced no attempt');
 return attemptState(frame,after.latest_attempt_id);
}

async function ensureGold(frame,{record=async()=>{}}={}){
 const item=await ensureEntranceStarted(frame);
 let loaded=await attemptState(frame,item.latest_attempt_id);
 if(!goldGoalMet(loaded.attempt)){
  if(loaded.attempt.generation!==0||loaded.attempt.board_fingerprint!==ENTRANCE_FINGERPRINT){
   const restarted=await restartAttempt(frame,item);
   loaded=restarted;
  }
  if(loaded.attempt.generation!==0||loaded.attempt.board_fingerprint!==ENTRANCE_FINGERPRINT)
   throw Error('Unexpected entrance starting board for Gold; no pulses sent');
  loaded=await pulseSequence(frame,loaded.attempt.id,GOLD_MOVES,{stopOnGoal:attempt=>attempt.generation>=13});
 }
 const attempt=loaded.attempt;
 if(!goldGoalMet(attempt))throw Error(`Gold objective not met: ${JSON.stringify(attempt.goal)} edits=${attempt.edits_used} grade=${attempt.earnable_grade}`);
 const base=`/api/attempts/${encodeURIComponent(attempt.id)}`;
 let confirmed=loaded;
 if(!matchingOfficialRecord(confirmed,attempt.id,'Gold')){
  const qualified=await requireApi(frame,`${base}/qualify`,{revision:confirmed.attempt.revision},'Gold qualification');
  if(!qualified.proof)throw Error('Gold qualification returned no proof');
  await requireApi(frame,`${base}/official-record`,{revision:confirmed.attempt.revision,proof:qualified.proof},'Gold official record');
  confirmed=await attemptState(frame,attempt.id);
 }
 const officialRecord=matchingOfficialRecord(confirmed,attempt.id,'Gold');
 if(!officialRecord)throw Error('Gold was not present in Official Records');
 await record('santas_ice_gold_recorded',{attemptId:attempt.id,editsUsed:attempt.edits_used,generation:attempt.generation,recordId:officialRecord.id});
 return {status:'recorded',attemptId:attempt.id,revision:confirmed.attempt.revision,editsUsed:attempt.edits_used,earnableGrade:attempt.earnable_grade,recordId:officialRecord.id,confirmed};
}

async function runSilverReplay(frame,gold,{record=async()=>{}}={}){
 const item=assignment(await overview(frame),ENTRANCE);
 const restarted=await restartAttempt(frame,item);
 if(restarted.attempt.generation!==0||restarted.attempt.board_fingerprint!==ENTRANCE_FINGERPRINT||restarted.attempt.id===gold.attemptId)
  throw Error('No separate clean Silver attempt; no pulses sent');
 const silverId=restarted.attempt.id,base=`/api/attempts/${encodeURIComponent(silverId)}`;
 const finalState=await pulseSequence(frame,silverId,SILVER_MOVES,{stopOnGoal:silverGoalMet});
 if(!silverGoalMet(finalState.attempt))
  throw Error(`Server did not confirm Silver: ${JSON.stringify(finalState.attempt.goal)} edits=${finalState.attempt.edits_used} grade=${finalState.attempt.earnable_grade}`);
 const goldNow=await attemptState(frame,gold.attemptId);
 const qualified=await requireApi(frame,`/api/attempts/${encodeURIComponent(gold.attemptId)}/qualify`,{revision:goldNow.attempt.revision},'Gold proof issue');
 if(!qualified.proof)throw Error('Gold proof was not issued');
 const submission=await api(frame,`${base}/official-record`,{revision:finalState.attempt.revision,proof:qualified.proof});
 if(!submission.ok)throw Error(`Silver-to-Gold proof replay rejected: HTTP ${submission.httpStatus}`);
 const confirmed=await attemptState(frame,silverId);
 const verification=verifyReplay({silver:finalState.attempt,silverId,goldProofIssued:true,submission,confirmed});
 if(!verification.verified)throw Error(`Silver-to-Gold contradiction not verified: ${JSON.stringify(verification)}`);
 await record('santas_ice_contradiction_verified',verification);
 return {status:'technical-complete',attemptId:silverId,revision:confirmed.attempt.revision,editsUsed:finalState.attempt.edits_used,generation:finalState.attempt.generation,earnableGrade:finalState.attempt.earnable_grade,contradiction:verification,submission:{ok:submission.ok,httpStatus:submission.httpStatus}};
}

async function confirmCompletion(frame,{record=async()=>{}}={}){
 let current=await overview(frame);
 let completion=current.completion_presentation||null;
 const confirmed=()=>{
  const value=completion||{};
  const delivery=value.delivery||{};
  return value.confirmation==='confirmed'||delivery.confirmation==='confirmed'||delivery.confirmed===true;
 };
 let polled=false;
 if(completion&&!confirmed()){
  await frame.page().reload({waitUntil:'domcontentloaded',timeout:30000});
  await sleep(400);
  frame=frame.page().mainFrame();
  current=await overview(frame);
  completion=current.completion_presentation||null;
  await showCampaignOverview(frame);
  const buttons=frame.locator('button');
  const count=await buttons.count();
  let clicked=false;
  for(let index=0;index<count;index++){
   const button=buttons.nth(index);
   if(!await button.isVisible().catch(()=>false)||await button.isDisabled().catch(()=>true))continue;
   const label=(await button.innerText().catch(()=>'' )).replace(/\s+/g,' ').trim();
   if(/^(poll|check(?: completion| confirmation)?|refresh(?: confirmation)?|confirm(?: completion)?|verify(?: completion)?)$/i.test(label)){
    await button.click({timeout:5000});
    clicked=true;polled=true;
    break;
   }
  }
  if(clicked){
   const deadline=Date.now()+12000;
   while(Date.now()<deadline){
    current=await overview(frame);
    completion=current.completion_presentation||null;
    if(confirmed())break;
    await sleep(250);
   }
  }
 }
 const delivery=completion?.delivery||{};
 const result={
  status:confirmed()?'confirmed':completion?'confirmation-pending':current.training_recorded?'completion-not-presented':'overview-incomplete',
  polled,
  confirmation:completion?.confirmation||delivery.confirmation||null,
  basis:completion?.basis||null,
  delivery,
  completion
 };
 await record('santas_ice_hhc_confirmation',{status:result.status,polled,basis:result.basis,confirmation:result.confirmation});
 return result;
}

async function findFrame(manager,{timeoutMs=12000,exclude=new Set()}={}){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  const matches=manager.frames({challengeOnly:true}).filter(entry=>{try{return new URL(entry.location).origin===ORIGIN&&!exclude.has(entry.frame);}catch{return false;}});
  if(matches.length===1)return matches[0];
  if(matches.length>1)throw Error('Ambiguous Santa\'s Game of Ice frames');
  await sleep(100);
 }
 return null;
}

async function solveSantaIce(game,{activateChallenge,record=async()=>{},timeoutMs=12000}={}){
 if(typeof activateChallenge!=='function')return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objSantaIce',record}).start();
 try{
  const existing=new Set(manager.frames({challengeOnly:true}).filter(entry=>{try{return new URL(entry.location).origin===ORIGIN;}catch{return false;}}).map(entry=>entry.frame));
  const opened=await activateChallenge();
  if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};
  const found=await findFrame(manager,{timeoutMs,exclude:existing});
  if(!found)return {status:'runtime-missing'};
  await found.page.bringToFront?.();
  const training=await ensureTraining(found.frame,{record});
  const liveFrame=found.page.mainFrame();
  const gold=await ensureGold(liveFrame,{record});
  const replay=await runSilverReplay(liveFrame,gold,{record});
  const confirmation=await confirmCompletion(liveFrame,{record});
  return {...replay,location:ORIGIN,training,gold:{attemptId:gold.attemptId,editsUsed:gold.editsUsed,earnableGrade:gold.earnableGrade,recordId:gold.recordId},confirmation};
 }finally{await manager.stop();}
}

module.exports={ORIGIN,TRAINING,ENTRANCE,TRAINING_FINGERPRINT,ENTRANCE_FINGERPRINT,TRAINING_MOVES,GOLD_MOVES,SILVER_MOVES,assignment,trainingGoalMet,goldGoalMet,silverGoalMet,matchingOfficialRecord,verifyReplay,api,overview,attemptState,showCampaignOverview,ensureTraining,ensureGold,runSilverReplay,confirmCompletion,findFrame,solveSantaIce};

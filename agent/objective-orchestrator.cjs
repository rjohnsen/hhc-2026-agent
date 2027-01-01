'use strict';

const lifecycle=require('./objective-lifecycle.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');

function publicError(error){
 return String(error?.message||error||'unknown error').replace(/https?:\/\/[^\s"']+/g,'[redacted-url]').slice(0,300);
}

function surfaceEvidence(discovery){
 if(!discovery||!['found','observed','configured','ready'].includes(discovery.status))return null;
 const selected=discovery.selected||discovery.surface||discovery.location;
 if(typeof selected==='string')return selected.slice(0,300);
 if(selected&&typeof selected==='object')return String(selected.location||selected.kind||discovery.status||'observed').slice(0,300);
 return String(discovery.status||'observed').slice(0,300);
}

function resultDiagnostic(result){
 if(!result||typeof result!=='object')return null;
 const diagnostic={status:typeof result.status==='string'?result.status:null};
 if(result.activation&&typeof result.activation==='object')diagnostic.activation={status:String(result.activation.status||'unknown').slice(0,80),reason:result.activation.reason?String(result.activation.reason).slice(0,160):null};
 if(result.reason)diagnostic.reason=String(result.reason).slice(0,160);
 return diagnostic;
}

async function move(root,record,next,evidence,note){
 const updated=lifecycle.transition(record,next,{evidence,note});
 await lifecycle.save(root,updated);
 return updated;
}

async function runObjective(root,objectiveId,{
 registry=defaultRegistry(),
 context={},
 source='campaign-plan',
 objectiveSummary=null,
 recordEvent=async()=>{}
}={}){
 const adapter=registry.forObjective(objectiveId);
 if(!adapter)return {status:'no-adapter',objectiveId,state:(await lifecycle.load(root,objectiveId)).state};
 let record=await lifecycle.load(root,objectiveId);
 let execution=null,completion=null;
 try{
  if(record.state==='unknown')record=await move(root,record,'discovered',{source},'Objective selected by campaign');
  if(record.state==='discovered'){
   if(!objectiveSummary)return {status:'needs-objective-understanding',objectiveId,state:record.state,adapterId:adapter.id};
   record=await move(root,record,'understood',{objectiveSummary},'Objective description established');
  }
  if(record.state==='understood'){
   const discovery=await adapter.discover(context);
   const surface=surfaceEvidence(discovery);
   await recordEvent('objective_challenge_discovery',{objectiveId,adapterId:adapter.id,status:discovery?.status||'unknown'});
   if(!surface)return {status:'challenge-not-located',objectiveId,state:record.state,adapterId:adapter.id,discoveryStatus:discovery?.status||'unknown'};
   record=await move(root,record,'challenge_located',{surface},'Challenge surface observed');
  }
  if(record.state==='challenge_located')record=await move(root,record,'solving',{adapterId:adapter.id},'Challenge adapter selected');
  if(record.state==='solving'){
   execution=await adapter.execute(context);
   const technical=await adapter.verifyTechnicalCompletion(execution,context);
   await recordEvent('objective_technical_verification',{objectiveId,adapterId:adapter.id,verified:technical?.verified===true});
   if(technical?.verified!==true)return {status:'technical-unverified',objectiveId,state:record.state,adapterId:adapter.id,resultStatus:execution?.status||null,diagnostic:resultDiagnostic(execution)};
   record=await move(root,record,'technical_success',{technicalVerified:true,method:String(technical.method||'adapter verification'),...(technical.evidenceRef?{evidenceRef:String(technical.evidenceRef)}:{})},'Technical completion verified');
  }
  if(record.state==='technical_success'){
   completion=await adapter.verifyObjectiveCompletion(execution,context);
   await recordEvent('objective_npc_verification',{objectiveId,adapterId:adapter.id,npcContacted:completion?.npcContacted===true,objectiveVerified:completion?.objectiveVerified===true});
   if(['ctf-badge','story-badge-no-npc'].includes(completion?.verificationKind)){
    if(completion.objectiveVerified!==true)return {status:'objective-unverified',objectiveId,state:record.state,adapterId:adapter.id};
    record=await move(root,record,'completion_check',{completionObserved:true,method:String(completion.method||'Badge verification')},'Badge completion observed');
   }else{
    if(completion?.npcContacted!==true)return {status:'npc-return-required',objectiveId,state:record.state,adapterId:adapter.id};
    record=await move(root,record,'npc_return',{npcContacted:true,method:String(completion.method||'adapter verification')},'Required NPC contacted');
   }
   if(completion.objectiveVerified!==true)return {status:'objective-unverified',objectiveId,state:record.state,adapterId:adapter.id,completionStatus:completion.status||null};
  }
  if(record.state==='completion_check'){
   completion ??= await adapter.verifyObjectiveCompletion(execution,context);
   if(completion?.objectiveVerified!==true)return {status:'objective-unverified',objectiveId,state:record.state,adapterId:adapter.id,completionStatus:completion?.status||null};
   record=await move(root,record,'verified_complete',{objectiveVerified:true,method:String(completion.method||'CTF badge verification')},'Objective completion verified');
  }
  if(record.state==='npc_return'){
   completion ??= await adapter.verifyObjectiveCompletion(execution,context);
   if(completion?.objectiveVerified!==true)return {status:'objective-unverified',objectiveId,state:record.state,adapterId:adapter.id};
   record=await move(root,record,'verified_complete',{objectiveVerified:true,method:String(completion.method||'adapter verification')},'Objective completion verified');
  }
  return {status:'verified-complete',objectiveId,state:record.state,adapterId:adapter.id,revision:record.revision};
 }catch(error){
  await recordEvent('objective_orchestrator_error',{objectiveId,adapterId:adapter.id,state:record.state,error:publicError(error)});
  return {status:'blocked',objectiveId,state:record.state,adapterId:adapter.id,error:publicError(error)};
 }
}

module.exports={publicError,surfaceEvidence,resultDiagnostic,runObjective};


'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {run,jsonResult,configure}=require('./story-kickoff.cjs');
const {select}=require('./story-next-target.cjs');

function savedState(root,id){
 try{return JSON.parse(fs.readFileSync(path.join(root,'world','objectives',`${id}.json`),'utf8')).state||'unknown';}
 catch(error){if(error.code==='ENOENT')return 'unknown';throw error;}
}

function nextAction(target,stored){
 if(target.status==='objectives-deferred')return {status:'story-deferred-objectives',objectiveIds:target.objectiveIds};
 if(target.status==='objectives-already-marked')return {status:'endgame-check-required'};
 if(stored==='verified_complete')return {status:'badge-not-observed',objectiveId:target.objectiveId};
 if(!target.storyPath)return {status:'story-adapter-required',objectiveId:target.objectiveId,writeup:target.writeup};
 if(!target.mapDestination)return {status:'story-route-required',objectiveId:target.objectiveId,writeup:target.writeup};
 return {status:'attempt',objectiveId:target.objectiveId,mapDestination:target.mapDestination,
  ...(target.routeExit?{routeExit:target.routeExit,expectedArea:target.expectedArea}: {})};
}

function endgameEvidence(tokens){
 const set=new Set(tokens||[]);
 return {santaComplete:set.has('santacastle^^^gamecomplete'),credits:set.has('endCredits'),santaContact:set.has('spokeToSanta')};
}
function endgameVerified(evidence){return evidence.santaComplete&&evidence.credits&&evidence.santaContact;}

function main(){
 const context=configure(jsonResult(run(['story','preflight'])));
 const session=jsonResult(run(['campaign','story','status'])).session;
 if(session?.status!=='session-matched'||session.kind!==context.kind)throw Error('No matching Story session');
 let scene=jsonResult(run(['inspect']));
 const target=select(scene.progression?.tokens,scene.area,{deferredIds:require('./story-deferrals.cjs').load(context.root).items.map(item=>item.objectiveId)});
 const action=nextAction(target,target.objectiveId?savedState(context.root,target.objectiveId):null);
 if(action.status==='endgame-check-required'){
  const before=endgameEvidence(scene.progression?.tokens);
  if(scene.area!=='entry'){
   const journey=jsonResult(run(['map','travel','Castle Approach']));
   if(!['travel-verified','already-here'].includes(journey.status)){
    console.log(JSON.stringify({status:'endgame-route-blocked',reason:journey.status},null,2));return;
   }
   scene=jsonResult(run(['inspect']));
   if(scene.area!=='approach'||scene.exits.filter(exit=>exit.id==='approach-entry').length!==1){
    console.log(JSON.stringify({status:'endgame-route-blocked',reason:'castle-entry-exit-unavailable'},null,2));return;
   }
   run(['travel','approach-entry']);
  }
  scene=jsonResult(run(['inspect']));
  if(scene.area!=='entry'){
   console.log(JSON.stringify({status:'endgame-route-blocked',reason:'castle-entry-not-reached'},null,2));return;
  }
  const arrived=endgameEvidence(scene.progression?.tokens);
  if(endgameVerified(arrived)){
   console.log(JSON.stringify({status:'endgame-verified',endgameVerified:true,freshEndgameCompletion:!endgameVerified(before),objectiveMarkers:'prior',area:scene.area,checks:arrived},null,2));return;
  }
  if(endgameVerified(before)){
   console.log(JSON.stringify({status:'endgame-verified',endgameVerified:true,freshEndgameCompletion:false,objectiveMarkers:'prior',area:scene.area},null,2));return;
  }
  const santas=scene.npcs.filter(npc=>/santacastle/i.test(npc.id));
  if(santas.length!==1){console.log(JSON.stringify({status:'endgame-npc-not-unique',count:santas.length},null,2));return;}
  run(['dialogue','close']);
  run(['navigate',santas[0].id]);
  let dialogueStatus='interaction-interrupted';
  try{dialogueStatus=jsonResult(run(['talk',santas[0].id])).status||'unknown';}catch{}
  const after=endgameEvidence(jsonResult(run(['inspect'])).progression?.tokens);
  const verified=endgameVerified(after);
  console.log(JSON.stringify({status:verified?'endgame-verified':'endgame-contact-unverified',npc:santas[0].id,
   dialogueStatus,objectiveMarkers:'prior',endgameVerified:verified,
   freshEndgameCompletion:!endgameVerified(before)&&verified,checks:after},null,2));return;
 }
 if(action.status!=='attempt'){console.log(JSON.stringify(action,null,2));return;}
 run(['dialogue','close']);
 if(action.objectiveId==='objSnackey'&&!scene.progression?.tokens?.includes('snackeyTicket_found')){
  const gallery=jsonResult(run(['map','travel','Grand Gallery']));
  if(!['travel-verified','already-here'].includes(gallery.status)){
   console.log(JSON.stringify({status:'story-route-blocked',objectiveId:action.objectiveId,reason:'gallery-ticket-route-unavailable'},null,2));return;
  }
  run(['travel','gallery-antechamber']);
  if(jsonResult(run(['inspect'])).area!=='antechamber'){
   console.log(JSON.stringify({status:'story-route-blocked',objectiveId:action.objectiveId,reason:'ticket-room-not-reached'},null,2));return;
  }
  const pickup=jsonResult(run(['pickup','snackeyTicket']));
  if(!['collected','already-collected'].includes(pickup.status)){
   console.log(JSON.stringify({status:'story-item-required',objectiveId:action.objectiveId,itemId:'snackeyTicket'},null,2));return;
  }
  scene=jsonResult(run(['inspect']));
 }
 if(scene.area!==action.expectedArea){
  const journey=jsonResult(run(['map','travel',action.mapDestination]));
  if(!['travel-verified','already-here'].includes(journey.status)){
   console.log(JSON.stringify({status:'story-route-blocked',objectiveId:action.objectiveId,reason:journey.status},null,2));return;
  }
 }
 if(action.routeExit){
  scene=jsonResult(run(['inspect']));
  if(scene.area!==action.expectedArea){
   for(const exit of Array.isArray(action.routeExit)?action.routeExit:[action.routeExit]){
    if(scene.area===action.expectedArea)break;
    run(['travel',exit]);
    scene=jsonResult(run(['inspect']));
   }
   scene=jsonResult(run(['inspect']));
   if(scene.area!==action.expectedArea){
    console.log(JSON.stringify({status:'story-route-blocked',objectiveId:action.objectiveId,reason:'exit-did-not-reach-expected-area',area:scene.area},null,2));return;
   }
  }
 }
 const scope=jsonResult(run(['tabs','status']));
 if(scope.status!=='no-active-tab-scope'){
  console.log(JSON.stringify({status:'story-tab-scope-blocked',objectiveId:action.objectiveId,scopeObjectiveId:scope.objectiveId||null},null,2));return;
 }
 run(['tabs','begin',action.objectiveId]);
 let result;
 try{
  if(action.objectiveId==='objPrinter'){
   const opened=jsonResult(run(['open-terminal','term3dPrinter']));
   if(opened.status!=='challenge-surface-opened'){
    console.log(JSON.stringify({status:'story-evidence-blocked',objectiveId:action.objectiveId,reason:opened.status},null,2));return;
   }
   const prepared=jsonResult(run(['printer-reference-evidence']));
   if(prepared.status!=='reference-evidence-prepared'){
    console.log(JSON.stringify({status:'story-evidence-blocked',objectiveId:action.objectiveId,reason:prepared.status},null,2));return;
   }
   process.env.HHC_PRINTER_VISUAL_FILE=prepared.file;
  }
  result=jsonResult(run(['campaign','story','objective',action.objectiveId]));
 }
 finally{
  // Preserve only an Ice tab awaiting HHC delivery; close trusted tabs from completed or failed attempts.
  run(['tabs',action.objectiveId==='objSantaIce'&&result?.status==='objective-unverified'?'release':'cleanup']);
 }
 scene=jsonResult(run(['inspect']));
 const badge=scene.progression?.tokens?.includes(`${action.objectiveId}_completed`)===true;
 console.log(JSON.stringify({status:result.status==='verified-complete'&&badge?'story-objective-verified':'story-objective-pending',
  objectiveId:action.objectiveId,resultStatus:result.status,badgeObserved:badge,area:scene.area,
  resultStatusDetail:String(result.diagnostic?.reason||result.error||result.completionStatus||result.resultStatus||result.diagnostic?.status||'')
   .replace(/https?:\/\/[^\s"']+/g,'[redacted-url]').slice(0,160)||null},null,2));
}

if(require.main===module)try{main();}catch(error){console.error(error.message);process.exitCode=1;}
module.exports={savedState,nextAction,endgameEvidence,endgameVerified};

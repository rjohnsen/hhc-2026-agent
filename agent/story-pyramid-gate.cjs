'use strict';

const {run,jsonResult,configure}=require('./story-kickoff.cjs');
const REQUIRED=[
 {objectiveId:'objSantaIce',terminal:'termSantaIce',npc:'chimneyscissorsticks'},
 {objectiveId:'objHHZ',terminal:'termHHZ',npc:'garlandcandlesticks'}
];

function assess(scene){
 const tokens=new Set(scene?.progression?.tokens||[]);
 const incomplete=REQUIRED.filter(item=>!tokens.has(`${item.objectiveId}_completed`));
 return {status:incomplete.length?'pyramid-objectives-pending':'pyramid-objectives-complete',
  area:scene?.area||null,incomplete};
}

function routeToPyramid(area){
 if(area==='pyramid')return null;
 if(area==='approach')return {command:['travel','approach-pyramid'],kind:'exit'};
 if(area==='passageway')return {command:['map','travel','Pyramid'],kind:'map'};
 return {command:null,kind:'unavailable'};
}

function main(){
 const context=configure(jsonResult(run(['story','preflight'])));
 const session=jsonResult(run(['campaign','story','status'])).session;
 if(session?.status!=='session-matched'||session.kind!==context.kind)throw Error('No matching Story session');
 let scene=jsonResult(run(['inspect']));
 const route=routeToPyramid(scene.area);
 if(route?.kind==='unavailable'){
  console.log(JSON.stringify({...assess(scene),contacts:[],attempts:[],next:'Pyramid route unavailable from the current area.'},null,2));return;
 }
 if(route){
  let output;
  try{output=run(route.command);}
  catch(error){
   const reason=/No safe route to adjacent cell/.test(error.message)?'No safe route to the approach-pyramid exit after bounded replanning':'Pyramid transition failed';
   console.log(JSON.stringify({status:'pyramid-route-blocked',area:scene.area,incomplete:assess(scene).incomplete,
    contacts:[],attempts:[],next:reason},null,2));return;
  }
  if(route.kind==='map'){
   const journey=jsonResult(output);
   if(!['travel-verified','already-here'].includes(journey.status))throw Error(`Pyramid return failed: ${journey.status}`);
  }else if(!/status:\s*'verified'/.test(output))throw Error('Castle Approach to Pyramid exit was not verified');
  scene=jsonResult(run(['inspect']));
  if(scene.area!=='pyramid')throw Error('Pyramid route ended in a different area');
 }
 let result=assess(scene);
 const contacts=[];
 if(scene.area==='pyramid')for(const item of result.incomplete){
  const npc=scene.npcs.find(candidate=>candidate.id.includes(item.npc));
  if(!npc){contacts.push({objectiveId:item.objectiveId,status:'npc-not-found'});continue;}
  try{
   run(['dialogue','close']);
   run(['navigate',npc.id]);
   const dialogue=jsonResult(run(['talk',npc.id]));
   contacts.push({objectiveId:item.objectiveId,status:dialogue.status||'dialogue-observed'});
  }catch(error){contacts.push({objectiveId:item.objectiveId,status:'contact-blocked',reason:error.message.slice(0,160)});}
 }
 const attempts=[];
 if(scene.area==='pyramid')for(const item of result.incomplete){
  const contact=contacts.find(entry=>entry.objectiveId===item.objectiveId);
  if(contact&&!['contact-blocked','npc-not-found'].includes(contact.status)){
   let scoped=false;
   try{
    const scope=jsonResult(run(['tabs','status']));
    if(scope.status==='no-active-tab-scope'){
     run(['tabs','begin',item.objectiveId]);scoped=true;
    }else if(scope.status==='tab-scope-active'&&scope.objectiveId===item.objectiveId)scoped=true;
    else throw Error(`Another challenge scope is active: ${scope.objectiveId||'unknown'}`);
    const outcome=jsonResult(run(['campaign','story','objective',item.objectiveId]));
    attempts.push({objectiveId:item.objectiveId,status:outcome.status||'unknown'});
   }catch(error){attempts.push({objectiveId:item.objectiveId,status:'blocked',reason:error.message.slice(0,160)});}
   finally{if(scoped)try{run(['tabs','cleanup']);}catch(error){attempts.push({objectiveId:item.objectiveId,status:'cleanup-blocked',reason:error.message.slice(0,160)});}}
   scene=jsonResult(run(['inspect']));result=assess(scene);
  }
 }
 console.log(JSON.stringify({...result,
  contacts,attempts,
  next:result.incomplete.length?'Complete and verify the remaining Pyramid objectives before advancing.':'Continue beyond Pyramid.'},null,2));
}
if(require.main===module){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={assess,routeToPyramid};

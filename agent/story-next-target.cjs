'use strict';

// A bounded selector for OpenCode: it exposes the next task, never raw badge data.
const {registry}=require('./challenge-registry.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');
const {run,jsonResult,configure}=require('./story-kickoff.cjs');

const ORDER=Object.freeze([
 ['objHero','Castle Approach'],['objSorting','Castle Approach'],['objSarif','Castle Approach'],['objDTMF','Castle Approach'],
 ['objSantaIce','Castle Approach','approach-pyramid','pyramid'],['objHHZ','Castle Approach','approach-pyramid','pyramid'],['objWhetstone','Pyramid','pyramid-passageway','passageway'],['objPortal','Pyramid','pyramid-passageway','passageway'],
 ['objJigsaw','Passageway','passageway-subchamber','subchamber'],['objReverse','Passageway','passageway-gallery','gallery'],['objBuffer','Subterranean Chamber'],['objSnackey','Grand Gallery'],
 ['objSqlInjection','Grand Gallery','gallery-antechamber','antechamber'],['objRace','Antechamber','antechamber-kings','kings'],
 ['objAltar','Passageway','passageway-queens','queens'],['objK8s','Surveillance Station',['surveillance-corridor','corridor-command'],'command'],
 ['objPrinter','Constellation Command',['command-corridor','corridor-assembly'],'assembly'],['objMicrosoft','Constellation Command','command-vestibule','vestibule'],['objPrishing','Constellation Command'],
 ['objRouter','Vestibule','vestibule-cockpit','cockpit'],['objNemetwiist','Castle Approach'],['objNemetwiistSoc','Castle Approach'],
 ['objFrostLink','Satellite Assembly','assembly-coldstorage','coldstorage']
]);

function select(tokens,area,{deferredIds=[]}={}){
 const completed=new Set(tokens||[]),deferred=new Set(deferredIds),adapters=defaultRegistry();
 for(const [objectiveId,mapDestination,routeExit,expectedArea] of ORDER){
  if(completed.has(`${objectiveId}_completed`)||deferred.has(objectiveId))continue;
  if(objectiveId==='objFrostLink'){
   const missing=['objMicrosoft','objPrishing','objRouter'].filter(id=>deferred.has(id)&&!completed.has(`${id}_completed`));
   if(missing.length)return {status:'objectives-deferred',area:area||null,objectiveIds:missing,
    next:'Retry the unavailable challenge instances before FrostLink; its terminal did not open with these objectives outstanding.'};
  }
  const source=registry.find(item=>item.objectiveId===objectiveId),adapter=adapters.forObjective(objectiveId);
  return {status:'next-objective',objectiveId,title:source.title,slug:source.slug,
   area:area||null,mapDestination,routeExit:routeExit||null,expectedArea:expectedArea||null,
   adapterId:adapter?.id||null,storyPath:adapter?.capabilities.storyPath===true,
   writeup:`hhc-2026-private/content/articles/${source.slug}/index.md`};
 }
 const pending=[...deferred].filter(id=>!completed.has(`${id}_completed`));
 if(pending.length)return {status:'objectives-deferred',area:area||null,objectiveIds:pending,next:'Retry the unavailable challenge instance before claiming campaign completion.'};
 return {status:'objectives-already-marked',area:area||null,next:'Visit Castle Entry and verify the endgame with Santa; these are prior markers, not fresh solves.'};
}

function main(){
 const context=configure(jsonResult(run(['story','preflight'])));
 const scene=jsonResult(run(['inspect']));
 console.log(JSON.stringify(select(scene.progression?.tokens,scene.area,{deferredIds:require('./story-deferrals.cjs').load(context.root).items.map(item=>item.objectiveId)}),null,2));
}
if(require.main===module)try{main();}catch(error){console.error(error.message);process.exitCode=1;}
module.exports={ORDER,select};

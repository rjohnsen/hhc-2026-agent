'use strict';

const REQUIRED=Object.freeze(['discover','execute','verifyTechnicalCompletion','verifyObjectiveCompletion']);

function validateAdapter(adapter){
 if(!adapter||typeof adapter.id!=='string'||!/^[a-z][a-z0-9-]*$/.test(adapter.id))throw Error('Challenge adapter requires a stable ID');
 if(!Array.isArray(adapter.objectiveIds)||!adapter.objectiveIds.length||!adapter.objectiveIds.every(x=>typeof x==='string'&&/^obj/.test(x)))throw Error(`Adapter ${adapter.id} requires objective IDs`);
 for(const method of REQUIRED)if(typeof adapter[method]!=='function')throw Error(`Adapter ${adapter.id} is missing ${method}()`);
 return adapter;
}

class ChallengeAdapterRegistry{
 constructor(adapters=[]){this.adapters=new Map();for(const adapter of adapters)this.register(adapter);}
 register(value){const adapter=validateAdapter(value);if(this.adapters.has(adapter.id))throw Error(`Duplicate challenge adapter: ${adapter.id}`);for(const existing of this.adapters.values())for(const objectiveId of adapter.objectiveIds)if(existing.objectiveIds.includes(objectiveId))throw Error(`Objective ${objectiveId} already handled by ${existing.id}`);this.adapters.set(adapter.id,adapter);return adapter;}
 byId(id){return this.adapters.get(id)||null;}
 forObjective(objectiveId){return [...this.adapters.values()].find(adapter=>adapter.objectiveIds.includes(objectiveId))||null;}
 list(){return [...this.adapters.values()].map(({id,objectiveIds,capabilities={}})=>({id,objectiveIds:[...objectiveIds],capabilities:{...capabilities}}));}
}

function whetstoneAdapter(){
 return validateAdapter({
  id:'whetstone',
  objectiveIds:['objWhetstone'],
  capabilities:{browser:true,npcFollowup:true,deterministic:true,storyPath:true,solutionOrigin:'reference-assisted'},
  async discover(context){
   if(context.ctfProvider){
    const selected=await context.ctfProvider.select('objWhetstone');
    return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objWhetstone'}`,selected}:selected;
   }
   if(context.game&&typeof context.state==='function'){
    const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>/whetstone/i.test([item.id,item.name].join(' ')));
    return ['passageway','corridor'].includes(scene.area)&&terminals.length===1?{status:'found',surface:`story-terminal:${scene.area}:${terminals[0].id}`}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
   }
   const orchestrator=require('./challenge-orchestrator.cjs');
   const manager=context.manager;
   if(!manager)throw Error('Whetstone discovery requires a challenge session manager');
   return orchestrator.discoverChallengeSurface(manager);
  },
  async execute(context){
   if(context.ctfProvider){const opened=await context.ctfProvider.openTerminal('objWhetstone');if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};}
   return require('./challenge-orchestrator.cjs').run(context.game,context.root,{...(context.options||{}),
    ...(!context.ctfProvider?{state:context.state,navigate:context.navigate,talk:context.talk,referencePolicy:'allow',sessionKind:context.sessionKind||null}:{})});
  },
  async verifyTechnicalCompletion(result){
   const won=result?.serverResult?.won===true||result?.status==='challenge-win-observed';
   return {verified:won,method:'Whetstone FINAL challengeResult',evidenceRef:result?.runDir||null};
  },
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objWhetstone');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   let status=result;
   if(!status&&context.root){
    try{status=JSON.parse(await require('node:fs/promises').readFile(require('node:path').join(context.root,'world','challenge-status','objWhetstone.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
   }
   const followup=status?.followup;
   return {npcContacted:followup?.status==='npc-contacted',objectiveVerified:followup?.objectiveToken===true,method:'Bubble Lightington follow-up and gameplay marker'};
  }
 });
}

function portalAdapter(){
 return validateAdapter({
  id:'holiday-portal',
  objectiveIds:['objPortal'],
  capabilities:{browser:true,protocol:true,npcFollowup:true,deterministic:true,separateLeaderboardVerification:true,storyPath:true,solutionOrigin:'reference-assisted'},
  async discover(context){
   if(context.ctfProvider){const selected=await context.ctfProvider.select('objPortal');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objPortal'}`,selected}:selected;}
   if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
   const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termPortal');
   return ['passageway','corridor'].includes(scene.area)&&terminals.length===1?
    {status:'found',surface:`story-terminal:${scene.area}:termPortal`}:
    {status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
  },
  async execute(context){
   const activateChallenge=context.ctfProvider?async()=>context.ctfProvider.openTerminal('objPortal'):
    async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termPortal(?:\s|$)/i});
   return require('./portal-story-solver.cjs').solvePortalStory(context.game,{activateChallenge,record:context.options?.record||(async()=>{})});
  },
  async verifyTechnicalCompletion(result){
   const serverAccepted=result?.serverAccepted===true||result?.response?.accepted===true;
   const progressAdvanced=result?.progressAdvanced===true||Number.isInteger(result?.issuedHighest);
   const finalComplete=result?.finalComplete===true;
   return {verified:serverAccepted&&progressAdvanced&&finalComplete,serverAccepted,progressAdvanced,finalComplete,
    leaderboardRegistered:result?.leaderboardRegistered===true,method:'Nine server-accepted Portal levels and final chamber completion'};
  },
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objPortal');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
    objectiveId:'objPortal',npcPattern:/alabastersnowball/i,challengeLocation:result?.location,
    contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
  }
 });
}

function heroAdapter(){
 return validateAdapter({
  id:'holiday-hack-hero',objectiveIds:['objHero'],capabilities:{browser:true,deterministic:true,phaser:true,ctf:true,storyPath:true},
  async discover(context){
   if(context.ctfProvider){const selected=await context.ctfProvider.select('objHero');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objHero'}`,selected}:selected;}
   if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
   const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termHero');
   return terminals.length===1?{status:'found',surface:`story-terminal:${scene.area}:termHero`}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
  },
  async execute(context){
   const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termHero(?:\s|$)/i});
   return require('./hero-solver.cjs').runHero(context.game,{ctfProvider:context.ctfProvider,activateChallenge,record:context.options?.record||(async()=>{})});
  },
  async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.verification?.accepted===true&&result?.verification?.accuracy>=95&&result?.completionResponses?.some(response=>response.httpStatus===200&&response.success===true&&response.challengeCompleted===true)===true,method:'Fresh Expert performance and server-accepted completion response'};},
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objHero');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objHero',npcPattern:/noelboetie/i,challengeLocation:result?.location,contactEvenIfComplete:true,record:context.options?.record||(async()=>{})});
  }
 });
}

function sqlInjectionAdapter(){
 return validateAdapter({
  id:'sql-injection',objectiveIds:['objSqlInjection'],capabilities:{browser:true,web:true,deterministic:true,ctf:true,storyPath:true,npcFollowup:true,solutionOrigin:'reference-assisted'},
  async discover(context){
   if(context.ctfProvider){const selected=await context.ctfProvider.select('objSqlInjection');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objSqlInjection'}`,selected}:selected;}
   if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
   const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termSqlInjection'),npcs=scene.npcs.filter(npc=>/sparkleredberry/i.test(npc.id||''));
   return scene.area==='antechamber'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:antechamber:termSqlInjection'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
  },
  async execute(context){
   const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termSqlInjection(?:\s|$)/i});
   return require('./sql-injection-solver.cjs').solveSqlInjection(context.game,{ctfProvider:context.ctfProvider,activateChallenge,record:context.options?.record||(async()=>{})});
  },
  async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.evidence?.userCount>=2,method:'Authenticated task API returned records for multiple owners'};},
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objSqlInjection');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objSqlInjection',npcPattern:/sparkleredberry/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
  }
 });
}

function reversingIntroductionAdapter(){
 return validateAdapter({
  id:'reversing-introduction',objectiveIds:['objReverse'],capabilities:{browser:true,reverseEngineering:true,deterministic:true,ctf:true,storyPath:true,solutionOrigin:'independent-live-analysis'},
  async discover(context){
   if(context.ctfProvider){const selected=await context.ctfProvider.select('objReverse');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objReverse'}`,selected}:selected;}
   if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
   const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termReverse'),npcs=scene.npcs.filter(npc=>/poinsettiamcmittens/i.test(npc.id||''));
   return scene.area==='gallery'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:gallery:termReverse'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
  },
  async execute(context){
   const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termReverse(?:\s|$)/i});
   const before=!context.ctfProvider&&typeof context.state==='function'?await context.state(context.game):null;
   const priorCompleted=before?.progression?.tokens?.includes('objReverse_completed')===true;
   return require('./reversing-introduction-solver.cjs').solveReversingIntroduction(context.game,{ctfProvider:context.ctfProvider,activateChallenge,priorCompleted,resetCompletedSession:!context.ctfProvider&&!priorCompleted,record:context.options?.record||(async()=>{})});
  },
  async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.completed===9&&result?.submitted>0&&result?.knowledgeSource==='live-binary-views'&&Object.keys(result?.sourceHashes||{}).length===6,method:'Nine guided steps accepted after answers were derived from live strings and decompiled binary views'};},
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objReverse');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objReverse',npcPattern:/poinsettiamcmittens/i,challengeLocation:'https://reversing.2026.holidayhackchallenge.com/',contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
  }
 });
}

function bufferOverflowAdapter(){
 return validateAdapter({
  id:'buffer-overflow',objectiveIds:['objBuffer'],capabilities:{browser:true,binaryExploitation:true,deterministic:true,ctf:true,sandboxed:true,storyPath:true,solutionOrigin:'reference-assisted'},
  async discover(context){
   if(context.ctfProvider){const selected=await context.ctfProvider.select('objBuffer');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objBuffer'}`,selected}:selected;}
   if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
   const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termBuffer'),npcs=scene.npcs.filter(npc=>/gingerbreddie/i.test(npc.id||''));
   return scene.area==='subchamber'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:subchamber:termBuffer'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
  },
  async execute(context){
   const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termBuffer(?:\s|$)/i});
   const before=!context.ctfProvider&&typeof context.state==='function'?await context.state(context.game):null;
   const priorCompleted=before?.progression?.tokens?.includes('objBuffer_completed')===true;
   return require('./buffer-overflow-solver.cjs').solveBufferOverflow(context.game,{ctfProvider:context.ctfProvider,activateChallenge,priorCompleted,resetCompletedSession:!context.ctfProvider&&!priorCompleted,record:context.options?.record||(async()=>{})});
  },
  async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.completed===9&&(result?.submitted??0)>0,method:'Buffer Overflow platform accepted nine fresh steps and the final shell exploit'};},
  async verifyObjectiveCompletion(result,context={}){
   if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objBuffer');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
   return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objBuffer',npcPattern:/gingerbreddie/i,challengeLocation:result?.location||require('./buffer-overflow-solver.cjs').ORIGIN,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
  }
 });
}
function sortingAdapter(){return validateAdapter({
 id:'shared-responsibility-sorting',objectiveIds:['objSorting'],
 capabilities:{browser:true,api:true,deterministic:true,ctf:true,storyPath:true},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objSorting');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objSorting'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termSorting');
  return scene.area==='approach'&&terminals.length===1?{status:'found',surface:'story-terminal:approach:termSorting'}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){
  const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termSorting(?:\s|$)/i});
  const scene=!context.ctfProvider&&typeof context.state==='function'?await context.state(context.game):null;
  const alreadyCompleted=Array.isArray(scene?.progression?.tokens)&&scene.progression.tokens.includes('objSorting_completed');
  const freshAttempt=!context.ctfProvider&&context.sessionKind==='fresh'&&!alreadyCompleted;
  return require('./sorting-solver.cjs').solveSorting(context.game,{ctfProvider:context.ctfProvider,activateChallenge,
   knowledgePolicy:context.ctfProvider?'reference':'independent',forceReplay:context.sessionKind==='rehearsal'||freshAttempt,
   preferFreshFrame:freshAttempt,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.won===true&&result?.turns>0,method:'Sorting game summary reported victory after recorded actions'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objSorting');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
   objectiveId:'objSorting',npcPattern:/ribbbonbowford/i,challengeLocation:result?.location,contactEvenIfComplete:true,record:context.options?.record||(async()=>{})});
 }
});}
function jigsawAdapter(){return validateAdapter({
 id:'jigsaw-pyramid',objectiveIds:['objJigsaw'],
 capabilities:{browser:true,api:true,cryptography:true,deterministic:true,ctf:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objJigsaw');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objJigsaw'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termJigsaw');
  return scene.area==='subchamber'&&terminals.length===1?{status:'found',surface:`story-terminal:${scene.area}:${terminals[0].id}`}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){
  if(context.ctfProvider)return require('./jigsaw-solver.cjs').solveJigsaw(context.game,{ctfProvider:context.ctfProvider,record:context.options?.record||(async()=>{})});
  const activateChallenge=async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termJigsaw(?:\s|$)/i});
  return require('./jigsaw-solver.cjs').solveJigsawStory(context.game,{activateChallenge,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.serverAccepted===true&&result?.level===9,method:'Jigsaw server accepted signed level-nine result'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objJigsaw');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
   objectiveId:'objJigsaw',npcPattern:/evesnowshoes/i,challengeLocation:result?.location||require('./jigsaw-solver.cjs').ORIGIN,
   contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function dtmfAdapter(){return validateAdapter({
 id:'dtmf',objectiveIds:['objDTMF'],
 capabilities:{browser:true,audioForensics:true,deterministic:true,ctf:true,storyPath:true,solutionOrigin:'independent-live-analysis'},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objDTMF');return selected.status==='selected'?{status:'found',surface:'published-challenge-audio',selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),npcs=scene.npcs.filter(npc=>/shiftymcshuffles/i.test(npc.id||''));
  return scene.area==='approach'&&npcs.length===1?{status:'found',surface:'story-npc:approach:shiftymcshuffles'}:{status:'story-npc-not-unique',area:scene.area,count:npcs.length};
 },
 async execute(context){
  if(!context.ctfProvider){
   const scene=await context.state(context.game);
   const npcs=scene.npcs.filter(npc=>/shiftymcshuffles/i.test(npc.id||''));
   if(scene.area!=='approach'||npcs.length!==1)return {status:'shifty-not-located'};
   await context.navigate(context.game,npcs[0]);
   const dialogue=await context.talk(context.game,npcs[0].id);
   const afterDialogue=await context.state(context.game);
   const observed=(dialogue?.unique||[]).some(line=>/recording from the train station|train station recording/i.test(line.text||''))||
    (afterDialogue.progression?.tokens||[]).includes('shiftymcshuffles^^^initial');
   if(!observed)return {status:'recording-not-observed'};
   const record=context.options?.record||(async()=>{});
   await record('dtmf_recording_observed',{npc:npcs[0].id});
  }
  return require('./dtmf-solver.cjs').solveDtmf(context.game,{ctfProvider:context.ctfProvider,storyMode:!context.ctfProvider,rehearsal:context.sessionKind==='rehearsal'});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&/^\d{8}$/.test(result?.analysis?.sequence)&&result?.analysis?.events?.length===8,method:'Eight DTMF frequency pairs measured from the live WAV and the derived PIN accepted by the badge (or already completed in rehearsal)'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objDTMF');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objDTMF',npcPattern:/shiftymcshuffles/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function raceConditionAdapter(){return validateAdapter({
 id:'race-condition',objectiveIds:['objRace'],capabilities:{browser:true,toctou:true,deterministic:true,ctf:true,storyPath:true,npcFollowup:true,solutionOrigin:'independent-live-analysis'},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objRace');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objRace'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termRace'),npcs=scene.npcs.filter(npc=>/rosemold/i.test(npc.id||''));
  return scene.area==='kings'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:kings:termRace'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){
  const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termRace(?:\s|$)/i});
  return require('./race-condition-solver.cjs').solveRaceCondition(context.game,{ctfProvider:context.ctfProvider,activateChallenge,state:context.state,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.hash?.verified===true&&result?.recovery?.plaintextRecovered===true&&['accepted','already-complete'].includes(result?.submission?.status),method:'Live metadata hash and decryptor race recovered a word accepted by the badge'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objRace');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objRace',npcPattern:/rosemold/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function sarifAdapter(){return validateAdapter({
 id:'sarif-remediation',objectiveIds:['objSarif'],
 capabilities:{browser:true,staticAnalysis:true,sourceRemediation:true,deterministic:true,ctf:true,storyPath:true},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objSarif');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objSarif'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termSarif');
  return scene.area==='approach'&&terminals.length===1?{status:'found',surface:'story-terminal:approach:termSarif'}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){
  const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termSarif(?:\s|$)/i});
  return require('./sarif-solver.cjs').solveSarif(context.game,{ctfProvider:context.ctfProvider,activateChallenge,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.success===true&&result?.passed?.length===3,method:'ClausCode review API accepted all three SARIF remediations'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objSarif');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
   objectiveId:'objSarif',npcPattern:/wunorseopenslae/i,challengeLocation:result?.location,contactEvenIfComplete:true,record:context.options?.record||(async()=>{})});
 }
});}
function prishingAdapter(){return validateAdapter({
 id:'prishing',objectiveIds:['objPrishing'],capabilities:{browser:true,printer:true,oauthDeviceCode:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=(scene.terminals||[]).filter(item=>item.id==='termPrishing'),npcs=(scene.npcs||[]).filter(npc=>/tinselupatree/i.test(npc.id||''));
  return scene.area==='command'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:command:termPrishing'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./prishing-solver.cjs').solvePrishingStory(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{}),rehearsal:context.sessionKind==='rehearsal'});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.networkScanObserved===true&&result?.printerLoginObserved===true&&result?.logTargetObserved===true&&result?.printAccepted===true&&result?.deviceAuthorised===true&&result?.profileVerified===true&&result?.messageRecovered===true&&result?.flagFormatVerified===true&&['accepted','already-complete'].includes(result?.submission?.status),method:'Live internal pivot, printer logs, printed QR, device authorisation, Graph mailbox and Story badge'};},
 async verifyObjectiveCompletion(result,context={}){
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objPrishing',npcPattern:/tinselupatree/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function routerAdapter(){return validateAdapter({
 id:'frostlink-router',objectiveIds:['objRouter'],capabilities:{browser:true,firmware:true,networkCapture:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=(scene.terminals||[]).filter(item=>item.id==='termRouter'),npcs=(scene.npcs||[]).filter(npc=>/tanglecoalbox/i.test(npc.id||''));
  return scene.area==='cockpit'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:cockpit:termRouter'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./router-solver.cjs').solveRouterStory(context.game,{root:context.root,state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{}),rehearsal:context.sessionKind==='rehearsal'});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.firmwareExtracted===true&&result?.containerVerified===true&&result?.customBooted===true&&result?.rootSshVerified===true&&result?.packets>=10&&result?.broadcasts>=2&&result?.uniqueDirective===true&&['accepted','already-complete'].includes(result?.submission?.status),method:'Live SPI bench extraction, rebuilt firmware, root SSH, packet capture, repeated FLNK directive and Story badge'};},
 async verifyObjectiveCompletion(result,context={}){
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objRouter',npcPattern:/tanglecoalbox/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function nemetwiistAdapter(){return validateAdapter({
 id:'nemetwiist-coupon',objectiveIds:['objNemetwiist'],capabilities:{browser:true,web:true,legacyIis:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=(scene.terminals||[]).filter(item=>item.id==='termNemetwiist'),npcs=(scene.npcs||[]).filter(npc=>/jaredfolkins/i.test(npc.id||''));
  return scene.area==='approach'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:approach:termNemetwiist'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./nemetwiist-solver.cjs').solveNemetwiistStory(context.game,{root:context.root,state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{})});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.commandVerified===true&&result?.liveConfigRead===true&&result?.discountVerified===true&&result?.completionVisible===true&&result?.badgeObserved===true,method:'Scoped NemesIIS command execution, live configuration read, visible storefront coupon acceptance and Story marker'};},
 async verifyObjectiveCompletion(result,context={}){
  const scene=await context.state(context.game),tokens=scene.progression?.tokens||[];
  const npcContacted=tokens.includes('spokeToJared'),objectiveVerified=tokens.includes('objNemetwiist_completed');
  return {verificationKind:'story-badge-no-npc',npcContacted,objectiveVerified,closingDialogueObserved:false,status:objectiveVerified?'verified':'completion-not-observed',
   method:'Live storefront coupon acceptance and separate Story objective marker; Jared dialogue remains a separate unverified check'};
 }
});}
function nemetwiistSocAdapter(){return validateAdapter({
 id:'nemetwiist-security-desk',objectiveIds:['objNemetwiistSoc'],capabilities:{browser:true,incidentResponse:true,forensics:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=(scene.terminals||[]).filter(item=>item.id==='termNemetwiistSoc'),npcs=(scene.npcs||[]).filter(npc=>/chrisdavis/i.test(npc.id||''));
  return scene.area==='approach'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:approach:termNemetwiistSoc'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./nemetwiist-soc-solver.cjs').solveNemetwiistSocStory(context.game,{root:context.root,state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{})});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.evidenceFiles===6&&result?.uniqueExfil===true&&result?.compilerCorrelated===true&&result?.assemblyCorrelated===true&&result?.legacyRuntimeVerified===true&&result?.confirmed===5&&result?.caseClosed===true&&result?.badgeObserved===true,method:'Six frozen case files, unique exfiltration response, Sysmon/DLL/time-zone correlation, five confirmed answers and Story marker'};},
 async verifyObjectiveCompletion(result,context={}){
  const scene=await context.state(context.game),tokens=scene.progression?.tokens||[];
  let npcContacted=tokens.includes('spokeToChris'),closingDialogueObserved=false;
  if(!npcContacted&&scene.area==='approach'&&typeof context.navigate==='function'&&typeof context.talk==='function'){
   const chris=(scene.npcs||[]).filter(npc=>/chrisdavis/i.test(npc.id||''));
   if(chris.length===1){
    await context.navigate(context.game,chris[0]);
    const dialogue=await context.talk(context.game,chris[0].id);
    npcContacted=Number(dialogue?.observations||0)>0;
    closingDialogueObserved=npcContacted;
    await require('./exploration.cjs').closeDialogue(context.game);
   }
  }
  const objectiveVerified=tokens.includes('objNemetwiistSoc_completed');
  return {npcContacted,objectiveVerified,closingDialogueObserved,status:objectiveVerified?'verified':'completion-not-observed',
   method:'Observed Chris dialogue and separate Story objective marker'};
 }
});}
function coldTrailAdapter(){return validateAdapter({
 id:'cold-trail',objectiveIds:['objMicrosoft'],capabilities:{browser:true,incidentResponse:true,deterministic:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=(scene.terminals||[]).filter(item=>item.id==='termMicrosoft'),npcs=(scene.npcs||[]).filter(npc=>/bowninecandle/i.test(npc.id||''));
  return scene.area==='vestibule'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:vestibule:termMicrosoft'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./cold-trail-solver.cjs').solveColdTrailStory(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{}),rehearsal:context.sessionKind==='rehearsal'});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.objectiveCount===19&&result?.completedCount===19&&result?.decodedHostObserved===true&&result?.correlatedIncidents===true&&result?.containmentVerified===true&&['accepted','already-complete'].includes(result?.submission?.status),method:'Live SOC evidence, encoded-host decoding, 19 authoritative objective records, targeted containment and Story badge response'};},
 async verifyObjectiveCompletion(result,context={}){
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objMicrosoft',npcPattern:/bowninecandle/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function snackeyAdapter(){return validateAdapter({
 id:'snackey',objectiveIds:['objSnackey'],capabilities:{browser:true,web:true,prototypePollution:true,npcFollowup:true,storyPath:true,solutionOrigin:'live-item-and-morse-analysis'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>['termSnackey','termSnackeyTerm'].includes(item.id)),npcs=scene.npcs.filter(npc=>/fitzyshortstack/i.test(npc.id||''));
  return ['command','gallery'].includes(scene.area)&&terminals.length===2&&new Set(terminals.map(item=>item.id)).size===2&&npcs.length===1?{status:'found',surface:`story-terminals:${scene.area}:termSnackey+termSnackeyTerm`}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){return require('./snackey-solver.cjs').solveSnackeyStory(context.game,{state:context.state,navigate:context.navigate,record:context.options?.record||(async()=>{})});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.ticketObserved===true&&result?.morseSymbolCount>=4&&result?.baselineDenied===true&&result?.preferencesAccepted===true&&result?.vaultUnlocked===true&&result?.panelState==='vending',method:'Live ticket, Morse transmission, denied guest vault, accepted prototype pollution and server-driven vend'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider)return {npcContacted:false,objectiveVerified:false};
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objSnackey',npcPattern:/fitzyshortstack/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function kubernetesAdapter(){return validateAdapter({
 id:'kubernetes-introduction',objectiveIds:['objK8s'],capabilities:{browser:true,web:true,kubernetes:true,npcFollowup:true,storyPath:true,solutionOrigin:'independent-live-analysis'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termK8s'),npcs=scene.npcs.filter(npc=>/morcelnougat/i.test(npc.id||''));
  return ['command','gallery'].includes(scene.area)&&terminals.length===1&&npcs.length===1?{status:'found',surface:`story-terminal:${scene.area}:termK8s`}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){
  let scene=await context.state(context.game);
  if(!scene.progression?.tokens?.includes('termK8s_unlocked')){
   const morcel=(scene.npcs||[]).filter(npc=>/morcelnougat/i.test(npc.id||''));
   if(morcel.length!==1)return {status:'story-prerequisite-incomplete',gate:'morcel-dialogue'};
   await context.navigate(context.game,morcel[0]);
   const dialogue=await context.talk(context.game,morcel[0].id);
   if(!dialogue||['blocked','error'].includes(dialogue.status))return {status:'morcel-dialogue-unverified'};
   await require('./exploration.cjs').closeDialogue(context.game);
   scene=await context.state(context.game);
   if(!scene.progression?.tokens?.includes('termK8s_unlocked'))return {status:'story-prerequisite-incomplete',gate:'morcel-angel'};
  }
  return require('./kubernetes-solver.cjs').solveKubernetesStory(context.game,{state:context.state,navigate:context.navigate,record:context.options?.record||(async()=>{}),rehearsal:context.sessionKind==='rehearsal'});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.baselineObserved===true&&result?.shellMarkerObserved===true&&result?.tokenMountObserved===true&&result?.apiReviewComplete===true&&typeof result?.impersonationTarget==='string'&&result?.secretListObserved===true&&result?.flagFormatVerified===true&&['accepted','already-complete'].includes(result?.submission?.status),method:'Live shell injection, Service Account token, Kubernetes RBAC review, authorised impersonation and Secret retrieval'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider)return {npcContacted:false,objectiveVerified:false};
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objK8s',npcPattern:/morcelnougat/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function eighthGlyphAdapter(){return validateAdapter({
 id:'eighth-glyph',objectiveIds:['objAltar'],capabilities:{browser:true,narrative:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),angel=(scene.npcs||[]).filter(npc=>/angelcandysalt/i.test(npc.id||''));
  const altar=context.game.locator('.scenery.queensaltar[role="button"][aria-label="Read the altar and speak the incantation"]');
  return scene.area==='queens'&&angel.length===1&&await altar.count()===1?
   {status:'found',surface:'story-altar:queens'}:{status:'story-surfaces-not-unique',area:scene.area,angelCount:angel.length};
 },
 async execute(context){return require('./eighth-glyph-solver.cjs').solveEighthGlyph(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{})});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.sevenTranslationsObserved===true&&result?.transitionObserved===true&&result?.badgeObserved===true,method:'Seven live glyph markers, reference-assisted altar entry, observed ship transition and objective marker'};},
 async verifyObjectiveCompletion(result,context={}){
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objAltar',npcPattern:/jewelloggins/i,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function printerAdapter(){return validateAdapter({
 id:'homeforge-printer',objectiveIds:['objPrinter'],
 capabilities:{browser:true,hardwareForensics:true,multiFactorAuth:true,ctf:true,storyPath:true,solutionOrigin:'agent-visual-assisted'},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objPrinter');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objPrinter'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='term3dPrinter'),npcs=scene.npcs.filter(npc=>/pineysappington/i.test(npc.id||''));
  return scene.area==='assembly'&&terminals.length===1&&npcs.length===1?{status:'found',surface:'story-terminal:assembly:term3dPrinter'}:{status:'story-surfaces-not-unique',area:scene.area,terminalCount:terminals.length,npcCount:npcs.length};
 },
 async execute(context){
  const visualFile=process.env.HHC_PRINTER_VISUAL_FILE;
  let visualEvidence=context.visualEvidence||null;
  if(!visualEvidence&&visualFile){
   try{visualEvidence=require('./printer-solver.cjs').loadVisualEvidence(visualFile);}
   catch(error){return {status:'visual-evidence-invalid',reason:String(error.message).slice(0,160)};}
  }
  const activateChallenge=context.ctfProvider
   ? async()=>context.ctfProvider.openTerminal('objPrinter')
   : async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^term3dPrinter(?:\s|$)/i});
  return require('./printer-solver.cjs').solvePrinter(context.game,{activateChallenge,visualEvidence,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.forensics?.pcapParsed===true&&result?.forensics?.hidDerived===true&&result?.forensics?.gcodeRendered===true&&result?.stages?.login===true&&result?.stages?.mfa===true&&result?.stages?.shutdown===true,method:'Live API/video/USB/G-code investigation with server-verified authentication and shutdown'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objPrinter');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objPrinter',npcPattern:/pineysappington/i,challengeLocation:result?.location||require('./printer-solver.cjs').PRINTER_ORIGIN,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function santasIceAdapter(){return validateAdapter({
 id:'santas-ice',objectiveIds:['objSantaIce'],
 capabilities:{browser:true,gameOfLife:true,signedProofReplay:true,deterministic:true,ctf:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termSantaIce');
  return scene.area==='pyramid'&&terminals.length===1?{status:'found',surface:'story-terminal:pyramid:termSantaIce'}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){
  const activateChallenge=context.ctfProvider?null:async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termSantaIce(?:\s|$)/i});
  return require('./santas-ice-solver.cjs').solveSantaIce(context.game,{activateChallenge,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){
  return {verified:result?.status==='technical-complete'&&result?.training?.trainingRecorded===true&&result?.gold?.editsUsed===2&&result?.gold?.earnableGrade==='Gold'&&result?.contradiction?.verified===true&&result?.contradiction?.actualGrade==='Silver'&&result?.contradiction?.editsUsed===4&&result?.contradiction?.officialGrade==='Gold',method:'Server recorded Silver activity and Gold Official Record for the same attempt after cross-attempt Gold proof replay'};
 },
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objSantaIce');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,objectiveId:'objSantaIce',npcPattern:/chimneyscissorsticks/i,challengeLocation:result?.location||require('./santas-ice-solver.cjs').ORIGIN,contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}
function holidayHackZAdapter(){return validateAdapter({
 id:'holiday-hack-z',objectiveIds:['objHHZ'],
 capabilities:{browser:true,gameHacking:true,protocol:true,cryptography:true,ctf:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider){const selected=await context.ctfProvider.select('objHHZ');return selected.status==='selected'?{status:'found',surface:`ctf-badge:${selected.selected?.terminal?.id||'objHHZ'}`,selected}:selected;}
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termHHZ');
  return scene.area==='pyramid'&&terminals.length===1?{status:'found',surface:'story-terminal:pyramid:termHHZ'}:{status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){
  const activateChallenge=context.ctfProvider?async()=>context.ctfProvider.openTerminal('objHHZ'):
   async()=>require('./campaign.cjs').openTerminal(context.game,{state:context.state,navigate:context.navigate,terminal:/^termHHZ(?:\s|$)/i});
  return require('./hhz-story-solver.cjs').solveHolidayHackZ(context.game,{activateChallenge,record:context.options?.record||(async()=>{})});
 },
 async verifyTechnicalCompletion(result){return {...(result?.verification||{verified:false}),method:'Server accepted an owned combat-only checkpoint and verified the Jack Frost victory'};},
 async verifyObjectiveCompletion(result,context={}){
  if(context.ctfProvider){const badge=await context.ctfProvider.verifyComplete('objHHZ');return {verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:badge.verified===true,method:badge.method};}
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
   objectiveId:'objHHZ',npcPattern:/garlandcandlesticks/i,challengeLocation:result?.location,
   contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}

function frostLinkAdapter(){return validateAdapter({
 id:'frostlink-sabotage',objectiveIds:['objFrostLink'],
 capabilities:{browser:true,firmware:true,identityAccess:true,npcFollowup:true,storyPath:true,solutionOrigin:'reference-assisted'},
 async discover(context){
  if(context.ctfProvider)return {status:'story-mode-required'};
  if(!context.game||typeof context.state!=='function')return {status:'story-context-required'};
  const scene=await context.state(context.game),terminals=scene.terminals.filter(item=>item.id==='termFrostLink');
  return scene.area==='coldstorage'&&terminals.length===1?
   {status:'found',surface:'story-terminal:coldstorage:termFrostLink'}:
   {status:'story-terminal-not-unique',area:scene.area,count:terminals.length};
 },
 async execute(context){return require('./frostlink-solver.cjs').solveFrostLink(context.game,{root:context.root,state:context.state,navigate:context.navigate,talk:context.talk,record:context.options?.record||(async()=>{})});},
 async verifyTechnicalCompletion(result){return {verified:result?.status==='technical-complete'&&result?.gateway?.operatorRoutesVerified===true&&result?.release?.signedRunVerified===true&&result?.release?.relayImported===true&&result?.release?.xdpDetached===true&&result?.release?.tailCallRepaired===true&&result?.release?.uplinkArmed===true&&result?.launch?.pcbVerified===true&&result?.launch?.emergencyStopAccepted===true,method:'Signed firmware run, FrostGuard repair, PCB continuity and server-accepted launch abort'};},
 async verifyObjectiveCompletion(result,context={}){
  return require('./story-followup.cjs').followup(context.game,{state:context.state,navigate:context.navigate,talk:context.talk,
   objectiveId:'objFrostLink',npcPattern:/angelcandysalt/i,challengeLocation:result?.location,
   contactEvenIfComplete:true,rehearsal:context.sessionKind==='rehearsal',record:context.options?.record||(async()=>{})});
 }
});}

function defaultRegistry(){return new ChallengeAdapterRegistry([whetstoneAdapter(),portalAdapter(),heroAdapter(),sqlInjectionAdapter(),reversingIntroductionAdapter(),bufferOverflowAdapter(),sortingAdapter(),jigsawAdapter(),dtmfAdapter(),raceConditionAdapter(),sarifAdapter(),prishingAdapter(),routerAdapter(),nemetwiistAdapter(),nemetwiistSocAdapter(),coldTrailAdapter(),snackeyAdapter(),kubernetesAdapter(),eighthGlyphAdapter(),printerAdapter(),santasIceAdapter(),holidayHackZAdapter(),frostLinkAdapter()]);}

module.exports={REQUIRED,validateAdapter,ChallengeAdapterRegistry,whetstoneAdapter,portalAdapter,heroAdapter,sqlInjectionAdapter,reversingIntroductionAdapter,bufferOverflowAdapter,sortingAdapter,jigsawAdapter,dtmfAdapter,raceConditionAdapter,sarifAdapter,prishingAdapter,routerAdapter,nemetwiistAdapter,nemetwiistSocAdapter,coldTrailAdapter,snackeyAdapter,kubernetesAdapter,eighthGlyphAdapter,printerAdapter,santasIceAdapter,holidayHackZAdapter,frostLinkAdapter,defaultRegistry};

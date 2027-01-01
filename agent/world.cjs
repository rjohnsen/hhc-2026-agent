'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {route,id,dist,components,reentryCells}=require('./navigation.cjs');const memory=require('./movement-memory.cjs');
const {inventory}=require('./exploration.cjs');
const recon=require('./recon.cjs');
const items=require('./item-tracker.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const stamp=()=>new Date().toISOString();
const {releaseMovement,observeSettled,driftDecision}=require('./movement-recovery.cjs');
const recoverable=message=>Object.assign(new Error(message),{code:'EXIT_UNAVAILABLE'});
const safe=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]+$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const edgeKey=(area,exit)=>JSON.stringify([area,exit]);
async function atomic(file,data){await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(data,null,2));await fs.rename(tmp,file);}
async function load(root){const file=path.join(root,'world','discovery-state.json');try{const d=JSON.parse(await fs.readFile(file,'utf8'));if(d.version!==1||!d.areas||!d.edges)throw Error('Invalid discovery checkpoint');return d;}catch(e){if(e.code!=='ENOENT')throw e;return {version:1,phase:process.env.HHC_PHASE||'unspecified',areas:{},edges:{},pending:null,status:'new'};}}
async function persist(root,d){d.updated=stamp();await atomic(path.join(root,'world','discovery-state.json'),d);await atomic(path.join(root,'world','connections.json'),Object.values(d.edges));}
function fingerprint(s){return createHash('sha256').update(JSON.stringify({rows:s.rows,origin:s.origin,npcs:s.npcs,exits:s.exits,terminals:s.terminals,fixtures:s.fixtures,deadEnds:s.deadEnds})).digest('hex');}
// Exit names are hints only; travel always verifies the actual destination.
function destinationHint(from,exit,areas={}){
 if(safe(exit.destination)&&exit.destination!==from)return exit.destination;
 const raw=exit.id;if(!safe(raw)||!raw.startsWith(from))return null;
 const remainder=raw.slice(from.length);const suffix=remainder.replace(/^(?:\d+)?[-_]/,'');
 if(!safe(suffix)||suffix===from)return null;
 return /^(?:\d+)?[-_]/.test(remainder)||Object.hasOwn(areas,suffix)?suffix:null;
}
// Only explicitly supported game instructions, never arbitrary DOM commands.
function activationKey(scene,exitId){return (scene.doorInstructions||[]).some(d=>d.exit===exitId&&/^Press Up or W to Enter Doors!$/i.test(d.text.trim()))?'ArrowUp':null;}
function movementKey(scene,key){return scene.area==='passageway'&&key==='ArrowUp'?'w':key;}
function exitCandidates(scene,exitId){
 const unique=new Map();for(const e of scene.exits.filter(e=>e.id===exitId))unique.set(id(e),e);
 return [...unique.values()].flatMap(target=>{try{const steps=route(scene,scene.player,target,{exact:true});return [{target,steps}];}catch{return [];}}).sort((a,b)=>a.steps.length-b.steps.length);
}
function shadowed(a,exit){const active=a.activeExits||[];const cells=a.exits.filter(x=>x.id===exit);return !active.includes(exit)&&cells.length>0&&cells.every(x=>a.exits.some(y=>id(x)===id(y)&&y.id!==exit&&active.includes(y.id)));}
function nextTask(d,area,scene=null,diagnostics=null,excluded=new Set(),retriedAreas=new Set()){
 const stateKey=(a,p)=>JSON.stringify([a,p?id(p):null]);
 const q=[{area,player:scene?.player,path:[],cost:0}],best=new Map([[stateKey(area,scene?.player),0]]),candidates=[];
 while(q.length){q.sort((a,b)=>a.cost-b.cost);const cur=q.shift();if(cur.cost!==best.get(stateKey(cur.area,cur.player)))continue;
  const a=d.areas[cur.area],layout=cur.path.length===0?scene:a?.layout;
  const local=layout&&cur.player?{...layout,player:cur.player}:null;
  const component=local?components(local).get(id(local.player)):null;
  if(!a?.explored||(component&&a?.componentCoverage&&!a.componentCoverage[component])||(a?.dialogueStatus==='incomplete'&&a?.npcRetryEligible===true&&!retriedAreas.has(cur.area))){candidates.push({priority:cur.path.length?3:0,cost:cur.cost,task:{kind:'explore',path:cur.path,area:cur.area,component}});if(!a)continue;}
  for(const e of Object.values(d.edges).filter(e=>e.from===cur.area&&a.exits?.some(x=>x.id===e.exit))){
   const reject=reason=>diagnostics?.push({exit:e.exit,from:cur.area,reason});
   if(excluded.has(edgeKey(e.from,e.exit))){reject('attempt-budget-exhausted');continue;}if(shadowed(a,e.exit)){reject('overlap-inactive');continue;}
   const c=local?exitCandidates(local,e.exit)[0]:null;if(local&&!c){reject('no-grid-route');continue;}
   const cost=cur.cost+Math.max(1,c?c.steps.length:Number(e.steps)||1),p=[...cur.path,e];
   if(e.status==='new'){
    const hint=destinationHint(cur.area,a.exits.find(x=>x.id===e.exit),d.areas),known=hint&&d.areas[hint];
    candidates.push({priority:hint&&!known?1:!hint?2:!known.explored?3:4,cost,task:{kind:'travel',path:p}});
   }else if(e.status==='verified'&&safe(e.to)){
    const arrivals=e.arrivals?.length?e.arrivals.filter(x=>!c||id(x.cell)===id(c.target)).map(x=>x.player):[];
    for(const player of arrivals.length?arrivals:[e.arrivals?.length?null:e.arrival||null]){const k=stateKey(e.to,player);if(cost<(best.get(k)??Infinity)){best.set(k,cost);q.push({area:e.to,player,path:p,cost});}}
   }else reject(e.status);
  }
 }
 candidates.sort((a,b)=>a.priority-b.priority||a.cost-b.cost);if(diagnostics)for(const c of candidates)diagnostics.push({priority:c.priority,cost:c.cost,area:c.task.area,exit:c.task.path.at(-1)?.exit,reason:c.priority===4?'unverified-return-probe':'candidate'});const t=candidates[0]?.task||null;if(t&&!t.component)delete t.component;return t;
}
async function ready(page,api,timeout=15000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const s=await api.state(page);if(s.view==='open'&&safe(s.area)&&Number.isInteger(s.player.x)&&Number.isInteger(s.player.y))return s;last='Scene not open';}catch(e){last=e.message;}await delay(100);}throw Error('Scene unavailable: '+last);}
async function register(root,d,s){if(!safe(s.area))throw Error('Invalid area identifier');await items.record(root,s.area,s.itemCandidates||[]);const hash=fingerprint(s),old=d.areas[s.area];d.lastArea=s.area;const tokens=s.progression?.tokens;let progressionChanged=false;if(Array.isArray(tokens)){const previous=d.progressionTokens;if(Array.isArray(previous)){const added=tokens.filter(t=>!previous.includes(t)),removed=previous.filter(t=>!tokens.includes(t));if(added.length||removed.length){progressionChanged=true;(d.progressionChanges??=[]).push({area:s.area,at:stamp(),added,removed});console.log('[WORLD] Progression change:',JSON.stringify({added,removed}));}}d.progressionTokens=tokens;}const component=components(s).get(id(s.player));const coverage=old?.hash===hash?{...old.componentCoverage}:{};if(old?.hash===hash&&old.explored&&!old.componentCoverage&&component)coverage[component]=true;d.areas[s.area]={area:s.area,hash,layout:{rows:s.rows,origin:s.origin,deadEnds:s.deadEnds,exits:s.exits},componentCoverage:coverage,explored:old?.hash===hash&&old?.explored===true,geographicStatus:"inventoried",environmentStatus:"inventory-only",npcCoverage:old?.hash===hash&&old?.explored?old?.dialogueStatus||"not-attempted":"not-attempted",activeExits:s.activeExits||[],report:old?.report||null,dialogueStatus:old?.dialogueStatus||null,npcRetryEligible:old?.npcRetryEligible===true,exits:s.exits,lastSeen:stamp()};for(const e of s.exits){if(!safe(e.id))continue;const k=edgeKey(s.area,e.id);if(!Object.hasOwn(d.edges,k))d.edges[k]={from:s.area,exit:e.id,status:'new'};else if(d.edges[k].status==='blocked'){const edge=d.edges[k];const newerProgression=Boolean(edge.lastFailure&&Number.isFinite(Date.parse(edge.lastFailure))&&(d.progressionChanges||[]).some(change=>change.area===s.area&&Date.parse(change.at)>Date.parse(edge.lastFailure)&&(change.added?.length||change.removed?.length)));const sceneChanged=old?.hash!==hash||JSON.stringify(old?.activeExits||[])!==JSON.stringify(s.activeExits||[]);if(progressionChanged||newerProgression||sceneChanged){clearError(edge);edge.status='new';(edge.retryReasons??=[]).push({reason:progressionChanged?'progression-changed':newerProgression?'progression-after-failure':'scene-changed',at:stamp()});}}}await atomic(path.join(root,'world','scenes',s.area,hash+'-'+createHash('sha256').update(d.phase).digest('hex').slice(0,12)+'.json'),{phase:d.phase,timestamp:stamp(),...inventory(s),deadEnds:s.deadEnds});await persist(root,d);}
function clearError(edge){if(edge.error||edge.observedAfterResume){(edge.history??=[]).push({error:edge.error,observedAfterResume:edge.observedAfterResume,at:stamp()});delete edge.error;delete edge.observedAfterResume;}}
async function travel(page,root,d,api,exitId){
 await api.closeDialogue(page);await page.bringToFront();let s=await ready(page,api);const from=s.area;await register(root,d,s);
 const key=edgeKey(from,exitId),edge=d.edges[key];if(!safe(exitId)||!edge||!s.exits.some(e=>e.id===exitId))throw recoverable('Exit not present in current scene');
 const tried=new Set();let lastError='No reachable exit cell',moves=0,drifts=0;
 const verify=async(updated,target)=>{await delay(300);const settled=await ready(page,api);if(settled.area!==updated.area)throw Error('Scene changed again');
  // Attribute only a destination that can be distinguished by observed area.
  const aliases=s.exits.filter(e=>id(e)===id(target));const matching=aliases.filter(e=>destinationHint(from,e,d.areas)===settled.area);const actual=new Set(matching.map(e=>e.id)).size===1?d.edges[edgeKey(from,matching[0].id)]:aliases.every(e=>e.id===exitId)?edge:null;
  const evidence=await api.screenshot(page,'transition');const observed={from,exit:actual?.exit||exitId,to:settled.area,cell:id(target),steps:moves,verifiedAt:stamp(),evidence,attribution:new Set(aliases.map(e=>e.id)).size>1?'destination-matched':'unique-exit'};
  if(actual){clearError(actual);const arrivals=actual.to===settled.area?(actual.arrivals||[]):[];const arrival={x:settled.player.x,y:settled.player.y};if(!arrivals.some(x=>id(x.cell)===id(target)&&id(x.player)===id(arrival)))arrivals.push({cell:{x:target.x,y:target.y},player:arrival});Object.assign(actual,observed,{status:'verified',arrival,arrivals});}else{(d.observedTransitions??=[]).push({...observed,attribution:'ambiguous',candidates:[...new Set(aliases.map(e=>e.id))]});}
  if(actual!==edge){edge.status='unverified';edge.error='Requested exit not independently verified';}
  await recon.event('transition',observed);d.pending=null;await register(root,d,settled);return {...observed,status:actual?'verified':'unverified'};
 };
 try{for(let attempt=0;attempt<Math.min(12,s.exits.length+1);attempt++){
  s=await ready(page,api);if(s.area!==from)throw Error('Unexpected area before movement');const chosen=exitCandidates(s,exitId).find(c=>!tried.has(id(c.target)));if(!chosen)break;const target=chosen.target;
  console.log(`[WORLD] Exit ${exitId}: cell ${id(target)}, ${chosen.steps.length} steps`);
  d.pending={from,exit:exitId,cell:id(target),started:stamp(),inputSent:false};await persist(root,d);
  for(let i=0;i<500;i++){
   s=await ready(page,api);if(s.area!==from||s.focusBlocked||s.rotation!==0||await page.locator('.npc-dialog:visible').count())throw Error('Unsafe movement state');
   if(!s.exits.some(e=>e.id===exitId&&id(e)===id(target)))throw Error('Exit changed');
   let steps;
   try{steps=route(await memory.withMemory(root,s),s.player,target,{exact:true});}
   catch(e){
    lastError=e.message;
    if(e.message!=='No safe route to adjacent cell')break;
    // Scene geometry and collision observations can settle just after a move.
    // Retry fresh reads briefly before treating an exit as unreachable.
    for(let retry=0;retry<4;retry++){
     await delay(300);const refreshed=await ready(page,api);
     if(refreshed.area!==from||refreshed.focusBlocked||refreshed.rotation!==0)throw Error('Unsafe movement state during route recovery');
     try{steps=route(await memory.withMemory(root,refreshed),refreshed.player,target,{exact:true});s=refreshed;break;}
     catch(error){lastError=error.message;}
    }
    if(!steps)break;
   }
   if(!steps.length){
    if(i===0&&!activationKey(s,exitId)&&!s.activeExits?.includes(exitId)){
     const candidate=reentryCells(await memory.withMemory(root,s),target)[0];
     if(candidate){const keyToPress=movementKey(s,candidate.key);console.log('[WORLD] Re-enter exit:',id(target));await recon.event('input',{area:from,key:keyToPress,exit:exitId});await page.keyboard.press(keyToPress,{delay:250});moves++;await delay(250);const u=await ready(page,api);if(u.area!==from)throw Error('Unexpected area during exit re-entry');if(id(u.player)===id(candidate.p))continue;}
    }lastError='Standing on exit without transition';break;}

   const next=steps[0],last=id(next)===id(target);if(last){d.pending.inputSent=true;await persist(root,d);}
   const keyToPress=movementKey(s,next.key);await recon.event('input',{area:from,key:keyToPress,exit:exitId});await page.keyboard.press(keyToPress,{delay:250});moves++;const end=Date.now()+(last?15000:2500);let updated=null;
   while(Date.now()<end){try{const u=await api.state(page);if(u.view==='open'&&(u.area!==from||id(u.player)!==id(s.player))){updated=u;break;}}catch(e){if(!last)throw e;}await delay(80);}
   if(updated&&updated.area!==from){if(!last)throw Error('Unexpected area transition');return await verify(updated,target);}
   if(!updated){const settled=await ready(page,api);if(settled.area!==from){if(last)return await verify(settled,target);throw Error('Unexpected area transition');}if(last){lastError='No verified area transition';break;}if(memory.stationary(s,settled)&&!await page.locator('.npc-dialog:visible').count()){await memory.remember(root,s,next);continue;}throw Error('Movement not verified');}
   if(id(updated.player)!==id(next)){
    await releaseMovement(page);
    const observed=await observeSettled(page,api.state,{area:from});
    if(observed.status!=='settled')throw Error('Movement unsafe or unstable after unexpected step');
    const decision=driftDecision(id(observed.state.player),id(next),{count:drifts});
    await recon.event('movement_drift',{area:from,exit:exitId,expected:id(next),actual:id(observed.state.player),decision:decision.status});
    if(decision.status==='exhausted')throw recoverable('Repeated movement drift (bounded recovery exhausted)');
    drifts=decision.count;continue;
   }
   await delay(250);const settled=await ready(page,api);
   if(settled.area!==from)throw Error('Unexpected area after key release');
   if(id(settled.player)!==id(next)){
    await releaseMovement(page);
    const observed=await observeSettled(page,api.state,{area:from});
    if(observed.status!=='settled')throw Error('Movement unsafe or unstable after key release');
    const decision=driftDecision(id(observed.state.player),id(next),{count:drifts});
    await recon.event('movement_drift',{area:from,exit:exitId,expected:id(next),actual:id(observed.state.player),decision:decision.status});
    if(decision.status==='exhausted')throw recoverable('Repeated movement drift (bounded recovery exhausted)');
    drifts=decision.count;continue;
   }
   drifts=0;
  }
  // An explicit door instruction takes precedence over generic click fallback.
  s=await ready(page,api);
  const keyToPress=movementKey(s,activationKey(s,exitId));
  if(s.area===from&&id(s.player)===id(target)&&keyToPress&&!s.focusBlocked&&s.rotation===0&&!await page.locator('.npc-dialog:visible').count()){
   console.log(`[WORLD] Door instruction ${exitId}: ${keyToPress}`);
   d.pending.inputSent=true;await persist(root,d);
   await recon.event('input',{area:from,key:keyToPress,exit:exitId});await page.keyboard.press(keyToPress,{delay:250});
   const end=Date.now()+5000;while(Date.now()<end){const u=await ready(page,api);if(u.area!==from)return await verify(u,target);if(id(u.player)!==id(target)){lastError='Door activation moved player without transition';break;}await delay(100);}
   lastError='Door activation did not produce verified transition';
  }
  // A door can require a click even after arriving at its grid cell. Only click a matching rendered door nearby.
  s=await ready(page,api);if(s.area!==from)throw Error('Unexpected area after movement');if(dist(s.player,target)<=1&&s.activeExits?.includes(exitId)&&!s.focusBlocked&&!s.rotation&&!await page.locator('.npc-dialog:visible').count()){
   const door=page.locator(`.viewport .door-clicker.${exitId}:visible`).first();if(await door.count()){
    d.pending.inputSent=true;await persist(root,d);try{await recon.event('door_click',{area:from,exit:exitId});await door.click({timeout:1500});}catch(e){lastError='Door click: '+e.message;}
    const end=Date.now()+5000;while(Date.now()<end){const u=await ready(page,api);if(u.area!==from)return await verify(u,target);await delay(100);}
   }
  }
  tried.add(id(target));console.log(`[WORLD] Failed cell ${id(target)}: ${lastError}`);
 }throw recoverable(lastError);
 }catch(e){clearError(edge);if(edge.status!=='verified')edge.status='blocked';edge.error=e.message;edge.failures=(edge.failures||0)+1;edge.lastFailure=stamp();if(e.code==='EXIT_UNAVAILABLE'||!d.pending?.inputSent)d.pending=null;await persist(root,d);throw e;}
}
async function worldCommand(command,arg,page,root,api){const d=await load(root);if(command==='status'){console.log(JSON.stringify(d,null,2));return;}let s=await ready(page,api);if(command==='exits'){console.log(JSON.stringify(s.exits,null,2));return;}if(d.pending){if(command!=='resume')throw Error('Pending transition exists; use resume');const p=d.pending;if(s.area!==p.from){const e=d.edges[edgeKey(p.from,p.exit)];if(e.status!=='verified')e.status='unverified';e.observedAfterResume=s.area; // cannot attribute an offline transition to our input
}else{const e=d.edges[edgeKey(p.from,p.exit)];if(e.status!=='verified'){clearError(e);e.status='new';}}d.pending=null;await persist(root,d);}const priorArea=d.lastArea||Object.values(d.areas).sort((a,b)=>String(b.lastSeen||'').localeCompare(String(a.lastSeen||'')))[0]?.area;if(priorArea&&priorArea!==s.area){(d.manualObservations??=[]).push({from:priorArea,to:s.area,at:stamp(),attribution:'unknown',source:d.lastArea?'last-observed-area':'latest-area-record'});}for(const a of Object.values(d.areas))if(a.dialogueStatus==='incomplete'&&a.npcRetryEligible===undefined&&typeof a.report==='string'){
 try{const resolved=path.resolve(a.report);const base=path.resolve(root,'world','explorations')+path.sep;
  if(resolved.startsWith(base)&&(await fs.stat(resolved)).isFile())a.npcRetryEligible=true;
 }catch{ /* A legacy placeholder isn't reliable retry evidence. */ }
 }const phase=require('./discovery-dom.cjs').phaseFor(s,process.env.HHC_PHASE);if(phase!==d.phase){d.phase=phase;for(const a of Object.values(d.areas)){a.explored=false;a.componentCoverage={};a.geographicStatus='inventoried';a.npcCoverage='not-attempted';}for(const e of Object.values(d.edges))if(e.status==='blocked'||e.status==='unverified'){clearError(e);e.status='new';}await persist(root,d);}if(command==='resume'){for(const a of Object.values(d.areas))if(a.report&&a.dialogueStatus==='incomplete'&&!a.explored&&!a.geographicStatus){a.explored=true;a.geographicStatus='inventoried';a.npcCoverage='incomplete';a.environmentStatus='inventory-only';}for(const e of Object.values(d.edges)){if(e.status==='verified')clearError(e);if(['blocked','unverified'].includes(e.status)){clearError(e);e.status='new';}}await persist(root,d);}if(command==='travel'){if(!arg)throw Error('Specify exit id');await register(root,d,s);const result=await travel(page,root,d,api,arg);d.status=result.status==='verified'?'travel-complete':'transition-unattributed';delete d.error;await persist(root,d);console.log(result);return;}delete d.error;d.status='running';await persist(root,d);const limit=Number(process.env.HHC_DISCOVERY_LIMIT||40);if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('Invalid HHC_DISCOVERY_LIMIT');const excluded=new Set(),actions=new Set(),retriedAreas=new Set();try{for(let i=0;i<limit;i++){s=await ready(page,api);await register(root,d,s);const diagnostics=[];const task=nextTask(d,s.area,await memory.withMemory(root,s),diagnostics,excluded,retriedAreas);d.frontierDiagnostics=diagnostics;console.log('[WORLD] Frontier:',JSON.stringify(diagnostics));if(!task){d.status=(Object.values(d.edges).some(e=>['blocked','unverified','new'].includes(e.status)&&d.areas[e.from]?.exits?.some(x=>x.id===e.exit)&&!shadowed(d.areas[e.from],e.exit))||Object.values(d.areas).some(a=>a.dialogueStatus==='incomplete'))?'frontier-unresolved':'reachable-frontier-exhausted';break;}if(task.path.length){const expected=task.path[0];const action=JSON.stringify([s.area,id(s.player),expected.exit,task.path.map(e=>[e.from,e.exit]),Object.values(d.edges).filter(e=>e.status==='verified').map(e=>[e.from,e.exit,e.to]),Object.values(d.areas).map(a=>[a.area,a.explored,a.componentCoverage]),d.progressionTokens]);if(actions.has(action)){console.log('[WORLD] Repeated action without progress; deferring',expected.exit);excluded.add(edgeKey(s.area,expected.exit));continue;}actions.add(action);const frontier=task.path.at(-1);const target=task.area||frontier.to||destinationHint(frontier.from,d.areas[frontier.from].exits.find(x=>x.id===frontier.exit),d.areas)||frontier.exit;console.log(`[WORLD] Selected ${target}; next exit ${expected.exit} (${task.path.length} transitions)`);try{const e=await travel(page,root,d,api,expected.exit);if(e.status!=='verified')excluded.add(edgeKey(s.area,expected.exit));if(expected.to&&expected.to!==e.to)console.log('[WORLD] Route destination changed:',e.to);}catch(e){const current=await ready(page,api);if(e.code!=='EXIT_UNAVAILABLE'||current.area!==s.area||current.focusBlocked||current.rotation!==0)throw e;console.log('[WORLD] Exit failed; selecting another frontier:',e.message);excluded.add(edgeKey(s.area,expected.exit));const edge=d.edges[edgeKey(s.area,expected.exit)];if(edge.status!=='verified')edge.status='blocked';edge.error=e.message;d.pending=null;await persist(root,d);}continue;}retriedAreas.add(s.area);const r=await api.explore(page,root,api);if(!['inventory-and-dialogue-repetition-detected','incomplete'].includes(r.status))throw Error('Area inventory unavailable');const after=await ready(page,api);if(after.area!==s.area)throw Error('Area changed during exploration');await register(root,d,after);d.areas[s.area].explored=true;const comp=components(after).get(id(after.player));if(comp)d.areas[s.area].componentCoverage[comp]=true;d.areas[s.area].npcCoverage=r.status==='incomplete'?'incomplete':'repetition-detected';d.areas[s.area].report=r.file;d.areas[s.area].dialogueStatus=r.status==='incomplete'?'incomplete':'repetition-detected';d.areas[s.area].npcRetryEligible=r.status==='incomplete';await persist(root,d);}if(d.status==='running')d.status='step-limit';}catch(e){d.status='blocked';d.error=e.message;throw e;}finally{await persist(root,d);console.log('Discovery status:',d.status);}}
module.exports={activationKey,movementKey,exitCandidates,shadowed,worldCommand,nextTask,destinationHint,edgeKey,fingerprint,travel,register,load};

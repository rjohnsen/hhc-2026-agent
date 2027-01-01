'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {route,id,dist}=require('./navigation.cjs');
const memory=require('./movement-memory.cjs');
const recon=require('./recon.cjs');
const {releaseMovement,observeSettled,driftDecision}=require('./movement-recovery.cjs');
const root=process.env.HHC_RUNTIME_ROOT?path.resolve(process.env.HHC_RUNTIME_ROOT):path.resolve(__dirname,'..');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function state(page){const scene=await page.evaluate(()=>{
 const root=document.getElementById('root'); if(!root)throw Error('React root missing');
 const queue=Object.keys(root).filter(k=>k.startsWith('__react')).map(k=>root[k]),seen=new Set();let store;
 for(let i=0;i<queue.length&&i<30000;i++){const n=queue[i];if(!n||!['object','function'].includes(typeof n)||seen.has(n))continue;seen.add(n);if(typeof n.getState==='function'&&typeof n.dispatch==='function'){store=n;break;}for(const k of ['memoizedProps','memoizedState','stateNode','child','sibling','return','alternate','ref','store','_store',...Object.keys(n)]){if(k.startsWith('__react'))continue;const v=n[k];if(v&&['object','function'].includes(typeof v)&&!seen.has(v))queue.push(v);}}
 if(!store)throw Error('Redux store not found');const s=store.getState(),a=s.scene,el=document.querySelector('.ent.player.me[data-location]');if(!a||typeof a.grid!=='string'||!el)throw Error('Scene or local player unavailable');const [x,y]=el.getAttribute('data-location').split(',').map(Number);if(!Number.isInteger(x)||!Number.isInteger(y))throw Error('Invalid player cell');
 const pick=k=>(a.entities?.[k]||[]).map(e=>({id:e.id,x:e.x,y:e.y,...(k==='exit'&&typeof e.destination==='string'&&/^[\w-]+$/.test(e.destination)?{destination:e.destination}:{})}));const npcs=pick('npc');
 const deadEnds={}; if(a.deadEnds&&typeof a.deadEnds==='object'&&!Array.isArray(a.deadEnds))for(const [k,v] of Object.entries(a.deadEnds))if(/^-?\d+,-?\d+$/.test(k)&&Number.isInteger(v))deadEnds[k]=v;
 const fixtures=Object.fromEntries(Object.entries(a.fixtures||{}).filter(([k,v])=>Array.isArray(v)).map(([k,v])=>[k,v.map(f=>Object.fromEntries(['id','style','x','y','z','assetPath','material','range','depthOffset'].filter(k=>['string','number','boolean'].includes(typeof f[k])).map(k=>[k,typeof f[k]==='string'?f[k].split(/[?#]/)[0]:f[k]])))]));
 const free=['freeRotation','freeRotate','enable360Rotation','enable360rotation','enableFreeRotation','enablefreerotation'].some(k=>a[k])||['360','360rotation','free','freerotation','free-rotation'].includes(String(a.cameraMode||'').toLowerCase());
 return {deadEnds,area:a.shortName,view:a.viewState,rows:a.grid.split('\n'),origin:a.origin,player:{x,y},npcs,exits:pick('exit'),terminals:pick('terminal'),fixtures,rotation:free?Number(s.settings?.yrotationoffset||0):0,focusBlocked:!!document.activeElement?.closest('input,textarea,select,[contenteditable="true"]')};
 });
 const navigable=require('./floor-hazards.cjs').apply(scene);
 const dom=await page.evaluate(require('./discovery-dom.cjs').readDiscoveryDOM);
 const result=await memory.withMemory(root,{...navigable,...dom,terminals:navigable.terminals.map(t=>({...t,name:dom.terminalLabels?.find(x=>x.id===t.id)?.name||null})),npcs:require('./discovery-dom.cjs').mergeNpcs(dom.npcs,navigable.npcs),reduxNpcs:navigable.npcs});await recon.observe(result);return result;
}
async function screenshot(page,label){const c=await page.context().newCDPSession(page);try{const {data}=await c.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});const dir=path.join(root,'artifacts','screenshots');await fs.mkdir(dir,{recursive:true});const file=path.join(dir,`local-${Date.now()}-${label}.png`);const bytes=Buffer.from(data,'base64');await fs.writeFile(file,bytes);if(recon.isActive())await recon.event('screenshot',{file,label,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex')});return file;}finally{await c.detach();}}
async function main(){if(process.argv[2]==='knowledge'){console.log(JSON.stringify(await require('./knowledge.cjs').index(),null,2));return;}if(process.argv[2]==='status'){console.log(JSON.stringify(await require('./world.cjs').load(root),null,2));return;}const session=await require('./browser-session.cjs').attach();const page=session.mainPage();const command=process.argv[2]||'inspect';
 const {scan,readDialogue,saveDialogue,closeDialogue,explore}=require('./exploration.cjs');
 if(command==='tabs'){
  const tabs=require('./tab-scope.cjs'),action=process.argv[3]||'status',context=page.context();
  const options={objectiveId:process.argv[4]||null};
  const result=action==='begin'?await tabs.begin(context,root,options):
   action==='focus'?await tabs.focus(context,root):
   action==='cleanup'?await tabs.cleanup(context,root):
   action==='release'?await tabs.release(context,root):
   action==='status'?await tabs.status(context,root):null;
  if(!result)throw Error('Use tabs begin [objective-id], tabs focus, tabs status, tabs cleanup, or tabs release');
  console.log(JSON.stringify(result,null,2));return;
 }
 if(command==='solve'&&process.argv[3]==='orientation'){
  const rehearsal=process.argv.includes('--rehearsal');
  if(rehearsal){
   const baseline=await require('./story-baseline.cjs').preflight(page);
   const session=await require('./story-session.cjs').verify(root,baseline);
   if(session.status!=='session-matched'||session.kind!=='rehearsal')throw Error('Orientation rehearsal requires the established-player Story session');
  }
  await closeDialogue(page);
  await recon.start(root,rehearsal?'solve-orientation-rehearsal':'solve-orientation');let status='failed';
  try{const result=await require('./orientation.cjs').execute(page,{state,navigate,talk,screenshot,rehearsal});status=result.status;console.log(JSON.stringify(result,null,2));}
  finally{await recon.finish(status);}return;
 }
 if(command==='map'){
  const map=require('./map-travel.cjs'),action=process.argv[3]||'list';
  if(action==='list'){console.log(JSON.stringify(await map.list(page),null,2));return;}
  if(action==='close'){console.log(JSON.stringify(await map.closeMap(page),null,2));return;}
  if(action==='travel'){
   const target=process.argv.slice(4).join(' ');if(!target)throw Error('Use map travel <exact visited map label>');
   await recon.start(root,'map-travel');let status='failed';
   try{await require('./exploration.cjs').closeDialogue(page);const result=await map.travel(page,target);status=result.status;await recon.event('map_travel',result);console.log(JSON.stringify(result,null,2));}
   finally{await recon.finish(status);}return;
  }
  throw Error('Use map list, map close, or map travel <exact visited map label>');
 }
 if(command==='story'&&process.argv[3]==='preflight'){console.log(JSON.stringify(await require('./story-baseline.cjs').preflight(page),null,2));return;}
 if(['recon','recon-resume'].includes(command)){await recon.start(root,command);let status='failed';try{const initial=await state(page);await recon.objectives(page,screenshot);if(['staging','orientation'].includes(initial.area)){const solve=await require('./orientation.cjs').execute(page,{state,navigate,talk,screenshot});console.log('[SOLVE] Orientation:',solve.status);if(!['completed'].includes(solve.status)){status='orientation-blocked';return;}}await require('./world.cjs').worldCommand(command==='recon-resume'?'resume':'discover',null,page,root,{state,screenshot,navigate,talk,explore,scan,closeDialogue});status=(await require('./world.cjs').load(root)).status;}finally{await recon.finish(status);}return;}
 if(command==='advance'){
  const statusFile=path.join(root,'world','objective-status.json');
  let completed={};try{completed=JSON.parse(await fs.readFile(statusFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(completed['holiday-hack-orientation']?.status!=='verified')throw Error('Orientation not verified in world/objective-status.json; refusing to skip the gate');
  const limit=process.env.HHC_DISCOVERY_LIMIT||'3';
  if(!/^(?:[1-9]|[1-9]\d|1\d\d|200)$/.test(limit))throw Error('HHC_DISCOVERY_LIMIT must be an integer 1..200');
  process.env.HHC_DISCOVERY_LIMIT=limit;
  await recon.start(root,'advance-after-orientation');let result='failed';
  try{await require('./world.cjs').worldCommand('discover',null,page,root,{state,screenshot,navigate,talk,explore,scan,closeDialogue});
      const world=await require('./world.cjs').load(root);
      result=world.status;
      console.log('[ADVANCE] Seen areas:',Object.keys(world.areas).join(', '));
      console.log('[ADVANCE] Check world/items/observations.json for item candidates (no automatic pickups).');
  }finally{await recon.finish(result);}return;
 }
 if(command==='campaign'){
  const campaign=require('./campaign.cjs');
  const action=process.argv[3]||'plan';
   if(action==='story'){
    const subaction=process.argv[4]||'status';
    if(subaction==='status'){const baseline=await require('./story-baseline.cjs').preflight(page);console.log(JSON.stringify({baseline,session:await require('./story-session.cjs').verify(root,baseline),readiness:await require('./story-readiness.cjs').report(root)},null,2));return;}
    if(subaction==='init'){console.log(JSON.stringify(await require('./story-session.cjs').initialise(root,await require('./story-baseline.cjs').preflight(page),{kind:process.argv.includes('--rehearsal')?'rehearsal':'fresh'}),null,2));return;}
    if(subaction==='technical'){
     const objectiveId=process.argv[5],adapter=require('./challenge-adapters.cjs').defaultRegistry().forObjective(objectiveId);
     if(!adapter?.capabilities?.storyPath)throw Error('No Story Mode technical path is registered for '+objectiveId);
     const baseline=await require('./story-baseline.cjs').preflight(page),session=await require('./story-session.cjs').verify(root,baseline);
     if(session.status!=='session-matched')throw Error('Story campaign session is not initialised or player changed: '+session.status);
     await closeDialogue(page);
     await recon.start(root,'campaign-story-technical-'+objectiveId);let status='failed';
     try{
      const marker=`${objectiveId}_completed`;
      const priorObjectiveMarker=(await state(page)).progression?.tokens?.includes(marker)===true;
      const context={game:page,root,state,navigate,talk,sessionKind:session.kind,options:{record:recon.event}};
      const discovered=await adapter.discover(context);
      if(discovered.status!=='found'){status='challenge-not-located';console.log(JSON.stringify({status,objectiveId,discoveryStatus:discovered.status,area:discovered.area||null},null,2));return;}
      const execution=await adapter.execute(context),technical=await adapter.verifyTechnicalCompletion(execution,context);
      const objectiveMarkerAfter=(await state(page)).progression?.tokens?.includes(marker)===true;
      status=technical.verified===true?'technical-verified':'technical-unverified';
      const summary={status,objectiveId,sessionKind:session.kind,priorCompletedCount:session.initialCompletionCount,
       priorObjectiveMarker,objectiveMarkerAfter,freshObjectiveCompletion:!priorObjectiveMarker&&objectiveMarkerAfter,
       resultStatus:execution?.status||null,
       blockReason:execution?.status==='blocked'?String(execution.reason||'unknown').replace(/https?:\/\/[^\s"']+/g,'[redacted-url]').slice(0,160):null,
       method:technical.method||null,npcReturnVerified:false};
      if(objectiveId==='objHero'){
       summary.proof=require('./story-technical.cjs').heroProof(execution);
       const resultPage=page.context().pages().find(candidate=>{try{return new URL(candidate.url()).origin==='https://hero.2026.holidayhackchallenge.com';}catch{return false;}});
       if(resultPage)try{summary.screenshot=await screenshot(resultPage,'hero-technical-result');}catch{}
      }
      if(objectiveId==='objWhetstone')summary.proof=require('./story-technical.cjs').whetstoneProof(execution);
      if(objectiveId==='objSorting')summary.proof=require('./story-technical.cjs').sortingProof(execution);
      if(objectiveId==='objSarif')summary.proof=require('./story-technical.cjs').sarifProof(execution);
      if(objectiveId==='objDTMF')summary.proof=require('./story-technical.cjs').dtmfProof(execution);
      if(objectiveId==='objSnackey')summary.proof=require('./story-technical.cjs').snackeyProof(execution);
      if(objectiveId==='objK8s')summary.proof=require('./story-technical.cjs').kubernetesProof(execution);
      if(objectiveId==='objReverse')summary.proof=require('./story-technical.cjs').reversingProof(execution);
      await recon.event('story_technical_run',summary);console.log(JSON.stringify(summary,null,2));
     }finally{await recon.finish(status);}return;
    }
    if(subaction==='npc-test'){
     const objectiveId=process.argv[5],targets={
      objHero:{npcPattern:/noelboetie/i,challengeLocation:'https://hero.2026.holidayhackchallenge.com/'},
      objSorting:{npcPattern:/ribbbonbowford/i,challengeLocation:'https://sorting.2026.holidayhackchallenge.com/'},
      objSarif:{npcPattern:/wunorseopenslae/i,challengeLocation:'https://sarif.2026.holidayhackchallenge.com/'},
      objDTMF:{npcPattern:/shiftymcshuffles/i,contactEvenIfComplete:true},
      objSnackey:{npcPattern:/fitzyshortstack/i,contactEvenIfComplete:true},
      objK8s:{npcPattern:/morcelnougat/i,contactEvenIfComplete:true},
      objReverse:{npcPattern:/poinsettiamcmittens/i,challengeLocation:'https://reversing.2026.holidayhackchallenge.com/',contactEvenIfComplete:true}
     };
     if(!targets[objectiveId])throw Error('No rehearsal NPC route is registered for '+objectiveId);
     const baseline=await require('./story-baseline.cjs').preflight(page),session=await require('./story-session.cjs').verify(root,baseline);
     if(session.status!=='session-matched'||session.kind!=='rehearsal')throw Error('NPC rehearsal requires the established-player session');
     await closeDialogue(page);
     await recon.start(root,'campaign-story-npc-test-'+objectiveId);let status='failed';
     try{const result=await require('./story-followup.cjs').followup(page,{state,navigate,talk,objectiveId,...targets[objectiveId],rehearsal:true,record:recon.event});status=result.status;console.log(JSON.stringify(result,null,2));}
     finally{await recon.finish(status);}return;
    }
    if(subaction==='objective'){
     const objectiveId=process.argv[5];
     if(!/^obj[A-Za-z0-9_-]+$/.test(objectiveId||''))throw Error('Use campaign story objective <objective-id>');
     const baseline=await require('./story-baseline.cjs').preflight(page);
     const session=await require('./story-session.cjs').verify(root,baseline);
     if(session.status!=='session-matched')throw Error('Story campaign session is not initialised or player changed: '+session.status);
     if(session.kind!=='fresh')throw Error('A rehearsal session cannot certify objective completion; use campaign story technical');
     await closeDialogue(page);
     await recon.start(root,'campaign-story-'+objectiveId);let status='failed';
     try{const result=await campaign.runObjective(root,objectiveId,{context:{game:page,root,state,navigate,talk,sessionKind:session.kind,options:{record:recon.event}},recordEvent:recon.event});status=result.status;console.log(JSON.stringify(result,null,2));}
     finally{await recon.finish(status);}return;
    }
    throw Error('Use campaign story status, campaign story init [--rehearsal], campaign story technical <objective-id>, campaign story npc-test <objective-id>, or campaign story objective <objective-id>');
   }
   if(action==='ctf'){
    const ctf=require('./ctf-campaign.cjs'),subaction=process.argv[4]||'status';
    if(subaction==='status'){console.log(JSON.stringify(await ctf.status(page,root),null,2));return;}
    if(subaction==='resume'){await recon.start(root,'campaign-ctf-resume');let status='failed';try{const result=await ctf.resume(page,root,{recordEvent:recon.event});status=result.status;console.log(JSON.stringify(result,null,2));}finally{await recon.finish(status);}return;}
    if(subaction==='objective'){const objectiveId=process.argv[5];if(!objectiveId)throw Error('Use campaign ctf objective <objective-id>');await recon.start(root,'campaign-ctf-'+objectiveId);let status='failed';try{const result=await ctf.runOne(page,root,objectiveId,{recordEvent:recon.event});status=result.status;console.log(JSON.stringify(result,null,2));}finally{await recon.finish(status);}return;}
    throw Error('Use campaign ctf status, campaign ctf resume, or campaign ctf objective <objective-id>');
   }
  if(action==='plan'){console.log(JSON.stringify(await campaign.plan(root),null,2));return;}
  if(action==='analyze'&&['portal','objPortal'].includes(process.argv[4])){console.log(JSON.stringify(await require('./portal-cheat-analysis.cjs').dossier(root),null,2));return;}
  if(action==='inspect'&&['portal','objPortal'].includes(process.argv[4])){
   const host='portal.2026.holidayhackchallenge.com';
   const tabs=page.context().pages().filter(p=>{try{return new URL(p.url()).hostname===host;}catch{return false;}});
   if(tabs.length!==1)throw Error('Expected one existing Portal tab; use campaign scout portal to open it. Found '+tabs.length);
   await recon.start(root,'godot-inspect-portal');let status='failed';
   try{const report=await require('./godot-inspector.cjs').inspect(tabs[0],root,{record:recon.event,useModel:process.argv.includes('--model'),model:process.env.HHC_OLLAMA_MODEL||'qwen3.5:4b'});status=report.status;console.log(JSON.stringify(report,null,2));}
   finally{await recon.finish(status);}return;
  }
  if(action==='run'){
   const chosen=(await campaign.plan(root)).next;
   if(!chosen){console.log(JSON.stringify({status:'no-ready-task',next:'advance'},null,2));return;}
   if(chosen.specialist==='whetstone'){
    await recon.start(root,'campaign-solve-whetstone');let status='failed';
    try{const result=await require('./challenge-orchestrator.cjs').run(page,root,{mode:'solve',referencePolicy:process.argv.includes('--independent')?'deny':'allow',record:recon.event,screenshot,state,navigate,talk});status=result.status;console.log(JSON.stringify(result,null,2));}
    finally{await recon.finish(status);}return;
   }
   await recon.start(root,'campaign-scout-'+chosen.objectiveId);let status='failed';
   try{const result=await campaign.scout(page,root,chosen.objectiveId,{state,navigate,screenshot,record:recon.event});status=result.status;console.log(JSON.stringify({...result,nextAction:'specialist-required',note:'No autonomous solver for this runtime is installed yet'},null,2));}
   finally{await recon.finish(status);}return;
  }
  if(action==='scout'||action==='next'){
   let objectiveId=process.argv[4];
   if(action==='next')objectiveId=(await campaign.plan(root)).next?.objectiveId;
   if(objectiveId==='portal')objectiveId='objPortal';
   if(objectiveId==='whetstone')objectiveId='objWhetstone';
   if(!objectiveId)throw Error('No ready objective has been identified; continue exploration using advance');
   await recon.start(root,'campaign-scout-'+objectiveId);let status='failed';
   try{const result=await campaign.scout(page,root,objectiveId,{state,navigate,screenshot,record:recon.event});status=result.status;console.log(JSON.stringify(result,null,2));}
   finally{await recon.finish(status);}return;
  }
  throw Error('Use campaign plan, campaign run, campaign next, campaign scout portal, campaign inspect portal, or campaign analyze portal');
 }
 if(command==='challenge'&&['whetstone','cli-whetstone'].includes(process.argv[3])){
  const mode=process.argv.includes('--learn')?'learn':'solve';
  await recon.start(root,'challenge-whetstone-'+mode);let status='failed';
  try{const result=await require('./challenge-orchestrator.cjs').run(page,root,{mode,referencePolicy:process.argv.includes('--independent')?'deny':'allow',record:recon.event,screenshot,state,navigate,talk});status=result.status;console.log(JSON.stringify(result,null,2));}
  finally{await recon.finish(status);}return;
 }
 if(command==='dialogue'){
  if(process.argv[3]==='close'){await closeDialogue(page);console.log(JSON.stringify({status:'dialogue-closed'},null,2));return;}
  console.log(JSON.stringify(await saveDialogue(page,root,screenshot),null,2));return;
 }
 if(command==='navigate-cell'){
  const x=Number(process.argv[3]),y=Number(process.argv[4]);
  if(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>1000||Math.abs(y)>1000)
   throw Error('Use navigate-cell <integer-x> <integer-y>');
  await navigate(page,{x,y});
  const observed=await state(page);
  console.log(JSON.stringify({status:dist(observed.player,{x,y})===1?'adjacent':'unverified',area:observed.area,player:observed.player,target:{x,y}},null,2));return;
 }
 if(command==='pickup'){
  const itemId=process.argv[3];
  if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(itemId||''))throw Error('Use pickup <item-id>');
  let scene=await state(page);
  if(scene.progression?.tokens?.includes(`${itemId}_found`)){
   console.log(JSON.stringify({status:'already-collected',itemId,area:scene.area},null,2));return;
  }
  const matches=scene.itemCandidates.filter(item=>item.itemId===itemId&&item.source==='world-dom'&&/^-?\d+,-?\d+$/.test(item.location||''));
  if(matches.length!==1)throw Error('Item is not uniquely located in the current scene');
  const [x,y]=matches[0].location.split(',').map(Number);
  await recon.start(root,'pickup-'+itemId);let status='unverified';
  try{
   await navigate(page,{x,y});
   const clicker=page.locator(`.item-clicker.${itemId}`);
   if(await clicker.count()!==1)throw Error('Item pickup control is not unique');
   await clicker.click({timeout:5000});
   for(let i=0;i<30;i++){
    scene=await state(page);
    if(scene.progression?.tokens?.includes(`${itemId}_found`)){status='collected';break;}
    await delay(100);
   }
   await recon.event('item_pickup',{itemId,status,area:scene.area});
   console.log(JSON.stringify({status,itemId,area:scene.area},null,2));
  }finally{await recon.finish(status);}
  return;
 }
 if(command==='printer-reference-evidence'){
  console.log(JSON.stringify(await require('./printer-reference-evidence.cjs').prepare(page,root),null,2));return;
 }
 if(command==='scan'){console.log(JSON.stringify(await scan(page,root,state,screenshot),null,2));return;}
 if(command==='open-terminal'){
  const pattern=process.argv[3];if(!pattern)throw Error('Use open-terminal <terminal id or name>');
  const escaped=pattern.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const {trusted,safeLocation}=require('./challenge-session.cjs');
  const surfaces=()=>page.context().pages().flatMap(candidate=>candidate.frames().filter(frame=>trusted(frame.url())).map(frame=>({page:candidate,frame,location:safeLocation(frame.url())})));
  const before=new Map(surfaces().map(item=>[item.frame,item.location]));
  const activation=await require('./campaign.cjs').openTerminal(page,{state,navigate,terminal:new RegExp(`^${escaped}(?:\\s|$)`,'i')});
  if(activation.status!=='terminal-clicked'){console.log(JSON.stringify(activation,null,2));return;}
  let observed=[];const deadline=Date.now()+5000;
  while(Date.now()<deadline){observed=surfaces().filter(item=>item.location!==safeLocation(page.url())&&(!before.has(item.frame)||before.get(item.frame)!==item.location));if(observed.length)break;await delay(100);}
  if(observed.length===1)await observed[0].page.bringToFront();
  console.log(JSON.stringify({status:observed.length===1?'challenge-surface-opened':observed.length>1?'challenge-surface-ambiguous':'terminal-click-unverified',terminal:activation.terminal,surfaces:observed.map(item=>item.location)},null,2));return;
 }
 if(command==='explore'){await explore(page,root,{state,screenshot,navigate,talk});return;}
 if(['exits','travel','discover','resume','status'].includes(command)){const {worldCommand}=require('./world.cjs');await worldCommand(command,process.argv[3],page,root,{state,screenshot,navigate,talk,explore,scan,closeDialogue});return;}
 let s=await state(page);if(command==='npcs'){console.log(JSON.stringify({area:s.area,npcs:s.npcs,globalNpcs:s.globalNpcs,progression:s.progression},null,2));return;}if(command==='fixtures'){console.log(JSON.stringify({area:s.area,fixtures:s.fixtures},null,2));return;}console.log(JSON.stringify({...s,fixtures:undefined},null,2));
 if(command==='inspect')return;
 if(!['plan','navigate','talk'].includes(command))throw Error('Use inspect, plan, navigate, talk, dialogue, scan or explore');
 
 const name=process.argv[3]||'jingleringford';const target=s.npcs.find(n=>n.id===name||n.aliases?.includes(name));if(!target)throw Error('NPC not found');
 if(command==='talk'){const result=await talk(page,target.id);console.log(JSON.stringify(result,null,2));if(result.status==='blocked')throw Error(result.error);return;}
 console.log('Route:',route(s,s.player,target));if(command==='plan')return;
 await navigate(page,target);
}
async function navigate(page,target,options={}){
 const startArea=(await state(page)).area;await page.bringToFront();console.log('Before:',await screenshot(page,'before'));
 let drifts=0;for(let i=0;i<500;i++){
  const s=await state(page);if(s.area!==startArea||s.view!=='open'||s.focusBlocked||s.rotation!==0||await page.locator('.npc-dialog:visible').count())throw Error('Scene not open, dialogue open, focus blocked or rotated');
  const steps=route(s,s.player,target,{exact:options.exact===true});if(!steps.length)break;
  const next=steps[0],old=id(s.player),keyToPress=require('./world.cjs').movementKey(s,next.key);await recon.event('input',{key:keyToPress,area:s.area,from:s.player,target:next});await page.keyboard.press(keyToPress,{delay:250});let updated;
  for(let j=0;j<30;j++){await delay(50);updated=await state(page);if(updated.area!==s.area)throw Error('Unexpected scene transition');if(id(updated.player)!==old)break;}
  if(id(updated.player)!==id(next)){
   await delay(250);const settled=await state(page);
   if(memory.stationary(s,settled)&&!await page.locator('.npc-dialog:visible').count()){await memory.remember(root,s,next);continue;}
   if(settled.area!==s.area)throw Error('Unexpected area during movement');
   if(id(settled.player)!==id(next)){
    await releaseMovement(page);
    const observed=await observeSettled(page,state,{area:s.area});
    if(observed.status!=='settled')throw Error('Unsafe movement recovery');
    const decision=driftDecision(id(observed.state.player),id(next),{count:drifts});
    await recon.event('movement_drift',{area:s.area,expected:id(next),actual:id(observed.state.player),decision:decision.status});
    if(decision.status==='exhausted')throw Error('Repeated unexpected movement; recovery exhausted');
    drifts=decision.count;continue;
   }
  }
  await delay(250);const settled=await state(page);if(settled.area!==s.area)throw Error('Unexpected area after key release');
  if(id(settled.player)!==id(next)){
   await releaseMovement(page);
   const observed=await observeSettled(page,state,{area:s.area});
   if(observed.status!=='settled')throw Error('Unsafe movement recovery');
   const decision=driftDecision(id(observed.state.player),id(next),{count:drifts});
   await recon.event('movement_drift',{area:s.area,expected:id(next),actual:id(observed.state.player),decision:decision.status});
   if(decision.status==='exhausted')throw Error('Repeated unexpected movement; recovery exhausted');
   drifts=decision.count;continue;
  }
  drifts=0;console.log('Verified:',id(settled.player));
 }
 const s=await state(page);if(options.exact===true?id(s.player)!==id(target):dist(s.player,target)!==1)throw Error(options.exact===true?'Did not reach destination cell':'Not adjacent to target');console.log('Arrived:',await screenshot(page,'arrived'));
}
async function talk(page,name){
 const {exhaustDialogue}=require('./exploration.cjs');
 return exhaustDialogue(page,root,{state,screenshot,navigate},name);
}
main().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1);});

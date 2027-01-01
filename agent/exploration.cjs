'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {collect,bounded}=require('./dialogue-cycle.cjs');
const {phaseFor}=require('./discovery-dom.cjs');
const {nearest}=require('./navigation.cjs');
const recon=require('./recon.cjs');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function save(root,group,value){
 const dir=path.join(root,'world',group);await fs.mkdir(dir,{recursive:true});
 const file=path.join(dir,`${Date.now()}-${randomUUID().slice(0,8)}.json`);
 await fs.writeFile(file,JSON.stringify(value,null,2),'utf8');return file;
}
function inventory(s){
 const objects=Object.entries(s.fixtures||{}).flatMap(([kind,items])=>items.map((f,index)=>({kind,index,...f})));
 return {area:s.area,areaName:s.areaName||null,player:s.player,rows:s.rows,origin:s.origin,npcs:s.npcs,terminals:s.terminals,exits:s.exits,objects,globalNpcs:s.globalNpcs||[],progression:s.progression||null,interactiveObjects:s.interactiveObjects||[],itemCandidates:s.itemCandidates||[],reduxNpcs:s.reduxNpcs||[],activeExits:s.activeExits||[],inscriptions:s.inscriptions||[],doorInstructions:s.doorInstructions||[],viewMode:s.viewMode||null};
}
async function scan(page,root,state,screenshot){
 const s=await state(page);
 const result={phase:phaseFor(s,process.env.HHC_PHASE),timestamp:new Date().toISOString(),...inventory(s),evidence:await screenshot(page,'scan')};
 const file=await save(root,'scans',result);return {...result,file};
}
// A repeated message is evidence only if a fresh response was observed.
async function waitForDialogue(sample,{baseline=null,timeout=10000,responseTimeout=2000,interval=100,stableSamples=4,sleep=delay}={}){
 const start=Date.now(),deadline=start+timeout;let previous='',stable=0,changed=baseline===null,seenText=false,seenPending=false,activity=false;
 do{
  const d=await sample(),value=d?.text?.trim()||'';
  const pending=!value||value==='...'||value==='…';
  if(pending){seenPending=true;changed=true;stable=0;previous='';}
  else{
   seenText=true;if(value!==baseline){changed=true;activity=true;}
   if(baseline!==null&&seenPending)activity=true;
   stable=value===previous?stable+1:1;previous=value;
   if(changed&&stable>=stableSamples)return {...d,text:value};
  }
  if(Date.now()>=deadline||(!activity&&Date.now()-start>=responseTimeout))break;await sleep(interval);
 }while(Date.now()<deadline);
 if(!seenText)throw Error(seenPending?'No completed dialogue response':'No dialogue appeared');
 if(!changed)throw Error('No fresh dialogue response confirmed (unchanged text)');
 throw Error('Dialogue text did not stabilize');
}
async function readDialogue(page,baseline=null,responseTimeout=2000){
 return waitForDialogue(async()=>{
  const box=page.locator('.npc-dialog:visible');if(!await box.count())return null;
  return box.evaluate(el=>({speaker:el.querySelector('h1')?.innerText?.trim()||null,text:el.querySelector('.dialog-text')?.innerText?.trim()||''}),undefined,{timeout:1000});
 },{baseline,responseTimeout});
}
async function saveDialogue(page,root,screenshot){
 const result={timestamp:new Date().toISOString(),...await readDialogue(page),evidence:await screenshot(page,'dialogue')};
 const file=await save(root,'dialogues',result);return {...result,file};
}
async function closeDialogue(page){
 const box=page.locator('.npc-dialog:visible');
 if(await box.count()){await box.getByRole('button',{name:'⤬ Close',exact:true}).click({timeout:3000});await box.waitFor({state:'hidden',timeout:5000});}
}
async function dialogMatches(page,name){
 return (await page.locator(`.npc-dialog:visible .source .ent.npc.npc-${name}`).count())===1;
}
async function attemptInteraction(methods,perform,attempts=[],log=()=>{}){
 let noResponse=false;
 for(const method of methods){
  log(`Interaction via ${method}`);const entry={method,timestamp:new Date().toISOString()};attempts.push(entry);
  try{await perform(method);entry.status='response';log('Dialogue received');return;}
  catch(e){entry.error=e.message;entry.status=e.code==='NO_RESPONSE'?'no_response':'interaction_failed';log(`${entry.status}: ${e.message}`);if(e.code==='NO_RESPONSE')noResponse=true;else if(!/Timeout|timeout/.test(e.message))throw e;}
 }
 const e=Error(noResponse?'No completed fresh dialogue after available interaction methods':'All interaction clicks failed');if(noResponse)e.code='NO_RESPONSE';throw e;
}
async function exhaustDialogue(page,root,{state,screenshot,navigate},name){
 if(!/^[\w-]+$/.test(name))throw Error('Invalid NPC identifier');
 const maxInteractions=bounded(process.env.HHC_DIALOGUE_MAX,20,100),repeatLimit=bounded(process.env.HHC_DIALOGUE_REPEATS,2,20);
 const first=await state(page),target=first.npcs.find(n=>n.id===name);
 if(!target)throw Error('NPC unavailable in current area');
 let initial=await dialogMatches(page,name);
 if(await page.locator('.npc-dialog:visible').count()&&!initial){await saveDialogue(page,root,screenshot);await closeDialogue(page);}
 if(!initial)await navigate(page,target);
 const dir=path.join(root,'world','npc-history',first.area,name);await fs.mkdir(dir,{recursive:true});
 const file=path.join(dir,`${Date.now()}-${randomUUID().slice(0,8)}.json`);
 const check=async()=>{const s=await state(page);if(s.area!==first.area||s.player.x!==position.x||s.player.y!==position.y)throw Error('Scene or player changed during dialogue; stopping');};
 const position=(await state(page)).player;
 const log=message=>console.log(`[NPC ${name}] ${message}`);
 const attempts=[];let response;
 const preferenceFile=path.join(dir,'interaction-stats.json');let stats={};
 try{stats=JSON.parse(await fs.readFile(preferenceFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 const score=m=>{const a=stats[m]||{};return ((a.success||0)+1)/((a.success||0)+(a.failure||0)+2);};
 const updateStats=async entries=>{for(const a of entries){const v=stats[a.method]||={success:0,failure:0};v[a.status==='response'?'success':'failure']++;}const tmp=preferenceFile+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(stats,null,2));await fs.rename(tmp,preferenceFile);};
 const readVerified=async(baseline=null,method)=>{
  const responseTimeout= Math.min(6000,Math.max(2000,Math.ceil((stats[method]?.responseMs||0)*2)));
  const d=await readDialogue(page,baseline,responseTimeout);await check();
  if(!await dialogMatches(page,name))throw Error('Unexpected dialogue speaker');
  const links=await page.locator('.npc-dialog:visible .dialog-text a').allTextContents();
  return {...d,links:links.map(t=>t.trim()).filter(Boolean)};
 };
 const result=await collect({initial,maxInteractions,repeatLimit,log,
  advance:async()=>{
   await check();response=null;
   const selector=`.viewport .ent.npc.npc-${name}[data-location]`;
   const openForNpc=await dialogMatches(page,name);
   // A dialogue bubble can cover the NPC's name and even its portrait.
   // Close the bubble before using the avatar; reserve portrait for fallback.
   const methods=['avatar','username'];
   if(openForNpc)methods.push('portrait');
   methods.sort((a,b)=>{
    const penalty=m=>(openForNpc&&m==='portrait'?0.35:0);
    return (score(b)-penalty(b))-(score(a)-penalty(a));
   });const offset=attempts.length;
   try{await attemptInteraction(methods,async method=>{
    await check();await recon.event('npc_interaction',{area:first.area,npc:name,method});let baseline=null;const started=Date.now();
    if(method==='portrait'){
     baseline=(await page.locator('.npc-dialog:visible .dialog-text').innerText({timeout:1500})).trim();
     await page.locator(`.npc-dialog:visible .source .npc-${name} .npc-avatar`).click({timeout:1500});
    }else{
     await closeDialogue(page);
     await page.locator(`${selector} .npc-${method}`).click({timeout:3000});
    }
    try{response=await readVerified(baseline,method);const v=stats[method]||={success:0,failure:0};const elapsed=Date.now()-started;v.responseMs=v.responseMs?Math.round(v.responseMs*0.7+elapsed*0.3):elapsed;}catch(e){if(/^(No completed dialogue response|No dialogue appeared|No fresh dialogue response confirmed|Dialogue text did not stabilize)/.test(e.message))e.code='NO_RESPONSE';throw e;}
   },attempts,log);}finally{await updateStats(attempts.slice(offset));}
  },
  read:async()=>response||await readVerified(),
  record:async(d,hash)=>{
   const entry={...d,phase:phaseFor(first,process.env.HHC_PHASE),npcId:name,area:first.area,hash,timestamp:new Date().toISOString(),evidence:await screenshot(page,'dialogue')};
   await recon.npcEvidence(page,first,target,entry,screenshot);const evidenceFile=await save(root,'dialogues',entry);return {...entry,file:evidenceFile};
  },
  checkpoint:async(r)=>{await fs.writeFile(file,JSON.stringify({...r,attempts,phase:phaseFor(first,process.env.HHC_PHASE),area:first.area,npcId:name,limits:{maxInteractions,repeatLimit}},null,2),'utf8');}
 });
 for(const line of require('./story-console.cjs').dialogueLines({...result,npcId:name}))console.log(line);
 return {...result,attempts,area:first.area,npcId:name,file};
}
async function explore(page,root,{state,screenshot,navigate,talk}){
 const first=await scan(page,root,state,screenshot);
 const report={phase:phaseFor(first,process.env.HHC_PHASE),area:first.area,started:new Date().toISOString(),scan:first.file,dialogues:[],terminals:first.terminals,exits:first.exits,status:'running'};
 const npcs=[...first.npcs];
 const key=n=>n.id||`unknown@${n.x},${n.y}`;const discovered=new Map(npcs.map(n=>[key(n),n]));const attempted=new Set();
 const coverage=()=>({discovered:[...discovered.values()],attempted:[...attempted],unattempted:[...discovered.keys()].filter(k=>!attempted.has(k)),results:report.dialogues.map(d=>({npcId:d.npcId,status:d.status,error:d.error||null,observations:d.observations||0}))});
 try{
  // Never skip an NPC merely because its first message was already open.
  for(let i=0;i<npcs.length;i++)if(npcs[i].id&&await dialogMatches(page,npcs[i].id)){npcs.unshift(npcs.splice(i,1)[0]);break;}
  for(let i=0;i<npcs.length&&i<100;i++){
   const currentState=await state(page);
   if(!(i===0&&npcs[i].id&&await dialogMatches(page,npcs[i].id))){const chosen=nearest(currentState,npcs.slice(i));const index=npcs.indexOf(chosen,i);if(index>i)[npcs[i],npcs[index]]=[npcs[index],npcs[i]];}
   const npc=npcs[i];if(attempted.has(key(npc)))continue;attempted.add(key(npc));
   if(!npc.id){report.dialogues.push({npcId:key(npc),status:'blocked',error:'NPC lacks identifier'});continue;}
   let d;
   try{d=await talk(page,npc.id);}catch(e){d={npcId:npc.id,status:'blocked',error:e.message};}
   report.dialogues.push(d);console.log('Dialogue investigation:',npc.id,d.status,`observations=${d.observations||0}`,d.error||'',d.file||'');
   await closeDialogue(page);
   const current=await state(page);if(current.area!==first.area||current.view!=='open')throw Error('Area changed or unavailable during exploration');
   for(const n of current.npcs)if(!discovered.has(key(n))){discovered.set(key(n),n);npcs.push(n);}
  }
  const final=await scan(page,root,state,screenshot);report.finalScan=final.file;
  for(const n of final.npcs)discovered.set(key(n),n);
  report.coverage=coverage();
  report.status=report.coverage.unattempted.length===0&&report.dialogues.every(d=>d.status==='repetition-detected')?'inventory-and-dialogue-repetition-detected':'incomplete';
 }catch(e){report.status='blocked';report.error=e.message;throw e;}
 finally{report.coverage=coverage();report.finished=new Date().toISOString();report.file=await save(root,'explorations',report);console.log('Exploration report:',report.file);await recon.areaEvidence(report,first);if(recon.isActive())await recon.objectives(page,screenshot);}
 return report;
}
module.exports={attemptInteraction,waitForDialogue,inventory,scan,readDialogue,saveDialogue,closeDialogue,exhaustDialogue,explore};

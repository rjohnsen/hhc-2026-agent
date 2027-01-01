'use strict';
// Evidence-first campaign scheduler. Never marks an objective completed from an
// NPC introduction, page visit, or an unverified model prediction.
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {registry}=require('./challenge-registry.cjs');
const {article}=require('./knowledge.cjs');
const {ChallengeSessionManager,safeLocation}=require('./challenge-session.cjs');
const {graph,route,id:cellId,dist:cellDistance}=require('./navigation.cjs');

const adapterRegistry=require('./challenge-adapters.cjs').defaultRegistry();
const SPECIALISTS=Object.freeze(Object.fromEntries(adapterRegistry.list().map(adapter=>adapter.objectiveIds.map(id=>[id,adapter.id])).flat()));
const TARGETS=Object.freeze({
 objPortal:{hostname:'portal.2026.holidayhackchallenge.com',area:'passageway',terminal:/portal/i,npc:/alabastersnowball/i},
 objWhetstone:{hostname:'whetstone.2026.holidayhackchallenge.com',area:'passageway',terminal:/whetstone/i,npc:/bubblelightington/i}
});
const validId=id=>registry.some(r=>r.objectiveId===id);
async function readJson(file){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function completed(status){return status?.status==='completed'||status?.status==='verified'||(status?.sessionKind!=='rehearsal'&&status?.serverResult?.won===true&&status?.followup?.objectiveToken===true);}
// Recover older Whetstone results: v0.8.x persisted the NPC follow-up but
// accidentally omitted serverResult from challenge-status, even though the
// server-confirmed FINAL result was saved in the individual run summary.
async function restoredStatus(root,id,status){
 if(id!=='objWhetstone'||!status||completed(status)||status.status!=='challenge-win-observed'||status.followup?.objectiveToken!==true)return status;
 const base=path.resolve(root,'runs','challenge-whetstone');
 const runDir=typeof status.runDir==='string'?path.resolve(status.runDir):null;
 if(!runDir||!runDir.startsWith(base+path.sep))return status;
 const summary=await readJson(path.join(runDir,'summary.json'));
 if(summary?.status==='win-observed'&&summary.result?.won===true){
  return {...status,serverResult:summary.result,completionEvidence:'recovered-from-run-summary'};
 }
 return status;
}
async function plan(root){
 const world=await readJson(path.join(root,'world','discovery-state.json'))||{areas:{},progressionTokens:[]};
 const tokens=new Set(world.progressionTokens||[]),areas=Object.keys(world.areas||{});
 const report=[];
 for(const entry of registry){
  const id=entry.objectiveId, stored=id?await readJson(path.join(root,'world','challenge-status',id+'.json')):null;
  const status=await restoredStatus(root,id,stored);
  const orientation=!id&&tokens.has('objOrientation_completed');
  const done=orientation||(id&&tokens.has(id+'_completed'))||completed(status);
  const target=TARGETS[id];
  let readiness='unlocated';
  if(done)readiness='completed';
  else if(target&&areas.includes(target.area))readiness='ready-to-investigate';
  else if(target)readiness='area-not-visited';
  else if((entry.prerequisites||[]).length)readiness='dependencies-unknown';
  const specialist=SPECIALISTS[id]||null;
  report.push({objectiveId:id,title:entry.title,slug:entry.slug,completed:Boolean(done),readiness,specialist,area:target?.area||null,prerequisites:entry.prerequisites||[]});
 }
 const ready=report.filter(r=>!r.completed&&r.readiness==='ready-to-investigate');
 // Prefer a known adapter; otherwise prefer the first encountered challenge.
 ready.sort((a,b)=>Number(Boolean(b.specialist))-Number(Boolean(a.specialist)));
 return {version:1,generatedAt:new Date().toISOString(),completed:report.filter(r=>r.completed).length,total:report.length,visitedAreas:areas,next:ready[0]||null,objectives:report};
}
const normalize=x=>String(x||'').replace(/\s+/g,' ').trim().slice(0,220);
// A newly created tab can expose its URL before the HTML loader has finished.
// Wait for stable document readiness, not for Godot to download the entire PCK.
async function awaitDocument(frame,{timeoutMs=20000,pollMs=250}={}){
 const deadline=Date.now()+timeoutMs;let last={readyState:'unknown',title:'',scriptCount:0,canvasCount:0};
 do{
  try{last=await frame.evaluate(()=>({readyState:document.readyState,title:document.title||'',scriptCount:document.scripts.length,canvasCount:document.querySelectorAll('canvas').length}));}
  catch(e){last={readyState:'navigating',error:String(e.name||'Error').slice(0,60)};}
  if(last.readyState==='complete'||(last.readyState==='interactive'&&last.scriptCount))return {...last,timedOut:false};
  await new Promise(r=>setTimeout(r,pollMs));
 }while(Date.now()<deadline);
 return {...last,timedOut:true};
}

async function inspectFrame(frame){return frame.evaluate(()=>{
 const text=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,180);
 const controls=[...document.querySelectorAll('a,button,input,[role="button"],[tabindex]:not([tabindex="-1"])')].filter(el=>{
  const b=el.getBoundingClientRect(),style=getComputedStyle(el);return b.width>0&&b.height>0&&style.visibility!=='hidden'&&style.display!=='none';
 }).slice(0,80).map(el=>({tag:el.tagName.toLowerCase(),label:text(el.getAttribute('aria-label')||el.innerText||el.value||el.title),href:el.tagName==='A'?new URL(el.href).pathname:null}));
 const scripts=[...document.scripts].map(el=>{try{return el.src?new URL(el.src).pathname:null;}catch{return null;}}).filter(Boolean).slice(0,80);
 const sources=[...document.querySelectorAll('iframe,object,embed,canvas')].slice(0,40).map(el=>({tag:el.tagName.toLowerCase(),source:(()=>{try{return new URL(el.src||el.data).pathname;}catch{return null;}})()}));
 const resourceTypes=[...performance.getEntriesByType('resource')].slice(0,150).map(e=>({type:e.initiatorType,path:(()=>{try{return new URL(e.name).pathname;}catch{return null;}})()})).filter(x=>x.path);
 const inline=[...document.scripts].filter(el=>!el.src).map(el=>el.textContent||'').join('\n');
 const namedResources=[...new Set((inline.match(/(?:index\.pck(?:\.manifest\.json)?|index\.wasm|[\w-]+\.pck(?:\.manifest\.json)?)/g)||[]))].slice(0,25);
 const godot=Boolean(/GODOT_CONFIG|Engine\s*\(|loadChunkedPck|godot/i.test(inline)||resourceTypes.some(r=>/\.(wasm|pck)(?:\.|$)/.test(r.path||'')));
 return {title:text(document.title),readyState:document.readyState,bodyPreview:text(document.body?.innerText).slice(0,450),controls,scripts,sources,resources:resourceTypes,canvasCount:document.querySelectorAll('canvas').length,engine:{godotCandidate:godot,referencedResources:namedResources}};
 });}
async function openTerminal(game,{state,navigate,terminal}){
 if(typeof state!=='function'||typeof navigate!=='function')return {status:'navigation-not-configured'};
 const s=await state(game);
 const candidates=s.terminals.filter(t=>terminal.test([t.id,t.name].join(' ')));
 if(candidates.length!==1)return {status:'terminal-ambiguous-or-missing',area:s.area,candidates:candidates.map(x=>x.id)};
 const t=candidates[0];
 try{await navigate(game,t);}
 catch(error){
  const current=await state(game),nodes=graph(current),exits=new Set((current.exits||[]).map(cellId));let best=null;
  for(const p of nodes.values()){
   if(exits.has(cellId(p)))continue;
   try{const path=route(current,current.player,p,{exact:true}),d=cellDistance(p,t);if(!best||d<best.d||(d===best.d&&path.length<best.len))best={p,d,len:path.length};}catch{}
  }
  if(!best)throw error;
  await navigate(game,best.p,{exact:true});
 }
 const hit=await game.locator('.viewport .ent.type-terminal[data-location]').evaluateAll((nodes,expected)=>{
  const list=nodes.filter(n=>n.dataset.location===expected.location&&n.classList.contains('terminal-'+expected.id));
  if(list.length!==1)return null;
  const terminal=list[0],child=terminal.querySelector('.clicky-bit.'+expected.id);
  if(!child)return null;
  for(const el of [child,child.parentElement,terminal]){
   const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
   const x=Math.max(1,Math.min(innerWidth-2,r.x+r.width/2)),y=Math.max(1,Math.min(innerHeight-2,r.y+r.height/2));
   const under=document.elementFromPoint(x,y);
   if(under&&(terminal===under||terminal.contains(under)))return {x,y};
  }return null;
 },{id:t.id,location:`${t.x},${t.y}`});
 if(!hit)return {status:'no-safe-terminal-hit',terminal:t.id};
 await game.mouse.click(hit.x,hit.y,{delay:90});
 return {status:'terminal-clicked',terminal:t.id};
}
async function scout(game,root,id,{state,navigate,screenshot=async()=>null,record=async()=>{}}={}){
 if(!validId(id)||!TARGETS[id])throw Error('No scout configuration for objective');
 const config=TARGETS[id],source=registry.find(r=>r.objectiveId===id);
 const doc=await article(source.slug);
 const manager=await new ChallengeSessionManager(game,{objectiveId:id,record}).start();
 try{
  const matching=()=>manager.frames({challengeOnly:true}).filter(f=>{try{return new URL(f.frame.url()).hostname===config.hostname;}catch{return false;}});
  let matches=matching(),activation=null;
  if(!matches.length){activation=await openTerminal(game,{state,navigate,terminal:config.terminal});
   if(activation.status==='terminal-clicked')for(let i=0;i<60&&!matches.length;i++){await new Promise(r=>setTimeout(r,150));matches=matching();}}
  const dir=path.join(root,'runs','campaign-scout',source.slug,new Date().toISOString().replace(/[.:]/g,'-')+'-'+crypto.randomBytes(3).toString('hex'));
  await fs.mkdir(dir,{recursive:true});
  const report={objectiveId:id,slug:source.slug,at:new Date().toISOString(),sourceWriteupHash:doc.sha256,activation,surfaces:[],status:matches.length===1?'observed':matches.length?'ambiguous-surfaces':'not-open'};
  for(const match of matches.slice(0,5)){
   const found={kind:match.main?'tab':'iframe',location:safeLocation(match.frame.url())};
   try{
    found.readiness=await awaitDocument(match.frame);
    found.observation=await inspectFrame(match.frame);
    // Godot may be downloading a large pack long after DOMContentLoaded.
    // Capture a second resource snapshot to distinguish loading from inert canvas.
    if(found.observation.engine?.godotCandidate&&found.observation.resources.length<2){
     await new Promise(r=>setTimeout(r,1250));
     found.observation=await inspectFrame(match.frame);
    }
   }catch(e){found.error=String(e.name||'InspectionError').slice(0,80);}
   if(matches.length===1)try{const file=path.join(dir,'challenge.png');await match.page.screenshot({path:file,timeout:5000});found.screenshot=file;}catch{}
   report.surfaces.push(found);
  }
  await fs.writeFile(path.join(dir,'report.json'),JSON.stringify(report,null,2));
  await record('campaign_scout_complete',{objectiveId:id,status:report.status,runDir:dir});
  return {status:report.status,objectiveId:id,runDir:dir,activation,surfaces:report.surfaces};
 }finally{await manager.stop();}
}
async function runObjective(root,id,options={}){
 const source=registry.find(entry=>entry.objectiveId===id);
 if(!source)throw Error('Unknown objective ID');
 return require('./objective-orchestrator.cjs').runObjective(root,id,{objectiveSummary:source.title,source:'campaign-registry',...options});
}
module.exports={plan,completed,restoredStatus,scout,runObjective,awaitDocument,inspectFrame,openTerminal,TARGETS,SPECIALISTS};

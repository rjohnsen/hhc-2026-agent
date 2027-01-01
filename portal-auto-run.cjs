#!/usr/bin/env node
'use strict';
// One-level, fail-closed orchestration: preserve session bridge, fresh page,
// install original controller, optionally click known canvas coordinates.
const fs=require('node:fs');
const path=require('node:path');
const BASE='https://portal.2026.holidayhackchallenge.com/';
const BRIDGE='__hhcPortalProgressBridgeV1';
const core=require('./portal-level-controller.cjs');
const {installWorkerTransport}=require('./portal-worker-transport.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function parseArgs(args){
 const get=(k,d)=>{let i=args.indexOf(k);return i<0?d:args[i+1]};
 const level=Number(get('--level',NaN)), delayMs=Number(get('--delay-ms',50));
 if(!Number.isInteger(level)||level<1||level>99)throw Error('--level must be 1..99');
 if(!Number.isInteger(delayMs)||delayMs<0||delayMs>1000)throw Error('--delay-ms must be 0..1000');
 const readyTimeoutMs=Number(get('--ready-timeout-ms',45000));
 if(!Number.isInteger(readyTimeoutMs)||readyTimeoutMs<5000||readyTimeoutMs>180000)throw Error('--ready-timeout-ms must be 5000..180000');
 const workerTransport=args.includes('--worker-transport');
 const workerSmoke=args.includes('--worker-smoke');
 if(workerSmoke&&!workerTransport)throw Error('--worker-smoke requires --worker-transport');
 const xy=get('--room-point',null);
 let point=null;
 if(xy!==null){const parts=xy.split(',').map(Number);if(parts.length!==2||!parts.every(Number.isFinite)||parts.some(n=>n<0||n>1))throw Error('--room-point must be normalized x,y (0..1)');point=parts}
 return {level,index:level-1,delayMs,point,player:get('--player','example-player'),diagnose:args.includes('--diagnose'),auto:args.includes('--auto-room'),seconds:Number(get('--seconds',60)),readyTimeoutMs,workerTransport,workerSmoke};
}
async function openCleanTab(old,context,{allowUnbridged=false}={}){
 const source=await old.evaluate(()=>{const raw=sessionStorage.getItem('__hhcPortalProgressBridgeV1');try{const p=JSON.parse(raw);return {exists:!!p,highest:p?.highest??null}}catch{return {exists:false,highest:null}}});
 if(!source.exists&&!allowUnbridged)throw Error('No progress bridge in current tab; refusing to change anything');
 const pop=context.waitForEvent('page',{timeout:10000});
 const opened=await old.evaluate(()=>window.open(window.location.href,'_blank'));
 if(!opened)throw Error('Popup blocked; allow popups for Portal and retry');
 const fresh=await pop;
 await fresh.waitForLoadState('domcontentloaded',{timeout:30000});
 if(!fresh.url().startsWith(BASE))throw Error('Unexpected popup URL');
 const copied=await fresh.evaluate(()=>{try{const p=JSON.parse(sessionStorage.getItem('__hhcPortalProgressBridgeV1')||'null');return {highest:p?.highest??null,hookPresent:!!window.__hhcLevelController}}catch{return {highest:null,hookPresent:true}}});
 if(copied.highest!==source.highest||copied.hookPresent)throw Error(`Clean-tab verification failed: ${JSON.stringify(copied)}; source tab kept`);
 return {fresh,source,copied};
}
async function locateRoom(page){
 return page.evaluate(()=>{
  const tags=['button','[role=button]','input[type=button]','input[type=submit]'];
  return [...document.querySelectorAll(tags.join(','))].filter(el=>{
   const r=el.getBoundingClientRect(),s=getComputedStyle(el);
   return r.width>4&&r.height>4&&s.visibility!=='hidden'&&s.display!=='none';
  }).slice(0,60).map(el=>({text:(el.innerText||el.value||el.getAttribute('aria-label')||'').trim().slice(0,90),tag:el.tagName,role:el.getAttribute('role')}));
 });
}

// The Godot 4 canvas appears early, while the WebGL loading screen is still visible.
// Sample three pixels from the lower part of a full-page screenshot: during the
// Holiday Portal loading splash they are almost black; on the actual landing
// screen they belong to the bright snow. Two consecutive checks are required.
// This is a *scene-specific readiness heuristic*, not a generic Godot readiness API.
function sceneLooksReady(rgb){
 if(!Array.isArray(rgb)||rgb.length!==3)return false;
 return rgb.filter(v=>Number.isFinite(v)&&v>=90).length>=2;
}
async function screenshotBottomBrightness(page,png){
 // Decode on Chrome's canvas 2D implementation, no extra npm package required.
 const base64=png.toString('base64');
 return page.evaluate(async data=>{
  const img=new Image();
  img.src='data:image/png;base64,'+data;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Screenshot decode failed'))});
  const canvas=document.createElement('canvas');canvas.width=3;canvas.height=1;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<3;i++)ctx.drawImage(img,Math.round(img.width*[0.1,0.5,0.9][i]),Math.round(img.height*0.88),1,1,i,0,1,1);
  const rgba=ctx.getImageData(0,0,3,1).data;
  return [0,1,2].map(i=>Math.round((rgba[i*4]+rgba[i*4+1]+rgba[i*4+2])/3));
 },base64);
}
async function waitForPortalMenu(page,{timeoutMs=45000,output,intervalMs=600}={}){
 const deadline=Date.now()+timeoutMs;
 let consecutive=0,attempts=0,lastRgb=null,lastError=null;
 while(Date.now()<deadline){
  attempts++;
  try{
   const box=await page.locator('#canvas').boundingBox({timeout:3000});
   if(box&&box.width>=100&&box.height>=100){
    const screenshot=await page.screenshot({timeout:10000});
    const rgb=await screenshotBottomBrightness(page,screenshot);
    lastRgb=rgb;
    consecutive=sceneLooksReady(rgb)?consecutive+1:0;
    if(consecutive>=2)return {attempts,bounds:box,bottomBrightness:rgb};
   }else consecutive=0;
  }catch(e){lastError=String(e).slice(0,240);consecutive=0}
  await sleep(intervalMs);
 }
 const screenshotPath=output?path.join(output,'portal-not-ready.png'):null;
 if(screenshotPath)try{await page.screenshot({path:screenshotPath,timeout:5000})}catch{}
 throw Error(`Godot landing screen did not become ready within ${timeoutMs}ms; attempts=${attempts}, bottomBrightness=${JSON.stringify(lastRgb)}, lastError=${lastError}, screenshot=${screenshotPath}`);
}

// Select the one tab with the highest valid bridge; never guess between ties.
async function selectProgressPortal(context,{cleanup=false,allowUnbridged=false}={}){
 const pages=context.pages().filter(p=>{
  try{return new URL(p.url()).origin===new URL(BASE).origin&&new URL(p.url()).pathname==='/'}catch{return false}
 });
 if(!pages.length)throw Error('No Portal tab; open the logged-in Portal first');
 const states=[];
 for(const page of pages){
  let highest=null,tokenPresent=false;
  try{const state=await page.evaluate(key=>{try{const b=JSON.parse(sessionStorage.getItem(key)||'null');return {highest:b?.highest??null,tokenPresent:typeof b?.token==='string'&&b.token.length>10}}catch{return {highest:null,tokenPresent:false}}},BRIDGE);highest=state.highest;tokenPresent=state.tokenPresent}catch{}
  states.push({page,highest,tokenPresent});
 }
 const valid=states.filter(x=>x.tokenPresent&&Number.isInteger(x.highest));
 if(!valid.length){
  if(allowUnbridged&&states.length===1)return states[0].page;
  throw Error('No Portal tab with valid progress bridge');
 }
 const max=Math.max(...valid.map(x=>x.highest));
 const winners=valid.filter(x=>x.highest===max);
 if(winners.length!==1)throw Error(`Ambiguous Portal tabs: ${winners.length} have equal highest=${max}. Close the unused duplicate manually; no tabs changed.`);
 const chosen=winners[0];
 if(cleanup){
  for(const stale of states.filter(x=>x.page!==chosen.page)){
   if(stale.tokenPresent&&Number.isInteger(stale.highest)&&stale.highest>=max)throw Error('Refusing to close Portal tab with equal or higher progress');
   // Never close uninspectable tabs: they might hold unique unsaved state.
   if(!stale.tokenPresent)throw Error('A Portal tab has no readable bridge. Close that tab manually after checking its state.');
  }
  for(const stale of states.filter(x=>x.page!==chosen.page)){
   console.log(`STALE_PORTAL_CLEANUP: closing older tab highest=${stale.highest}; keeping highest=${max}`);
   await stale.page.close();
  }
 }
 return chosen.page;
}
async function run(argv=process.argv.slice(2)){
 const opt=parseArgs(argv);if(!Number.isFinite(opt.seconds)||opt.seconds<15||opt.seconds>300)throw Error('--seconds must be 15..300');
 const output=path.resolve('runs/portal-auto-run/'+new Date().toISOString().replace(/[:.]/g,'-'));
 fs.mkdirSync(output,{recursive:true});
 const {chromium}=require('playwright-core');
 const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 try {
 const context=browser.contexts()[0];
 const old=await selectProgressPortal(context,{cleanup:true,allowUnbridged:opt.index===0});
 const probe=await old.evaluate(()=>({hook:window.__hhcLevelController?.mode??null,highest:(()=>{try{return JSON.parse(sessionStorage.getItem('__hhcPortalProgressBridgeV1')||'null')?.highest??null}catch{return null}})()}));
 if(opt.index>0&&(!Number.isInteger(probe.highest)||probe.highest<opt.index-1))throw Error(`Insufficient progress: highest=${probe.highest}; need >=${opt.index-1}`);
 console.log('Current tab:',JSON.stringify(probe));
 if(opt.diagnose){const buttons=await locateRoom(old);const screenshot=path.join(output,'room-ui.png');await old.screenshot({path:screenshot});console.log('Visible HTML controls:',JSON.stringify(buttons));console.log('Screenshot:',screenshot);return}
 // Auto mode prefers the visible HTML Create Room button; an explicit point is a fallback only.
 // Every run starts a fresh popup with cloned sessionStorage, avoiding stale init scripts.
 const {fresh,copied}=await openCleanTab(old,context,{allowUnbridged:opt.index===0});
 console.log('Fresh Portal tab; bridge:',copied.highest,'previous hook:',copied.hookPresent);
 // Keep the source tab intact until the new hook is positively verified.
 const runId=require('node:crypto').randomUUID();
 const cfg={index:opt.index,mode:opt.workerSmoke?'dry-run':opt.workerTransport?'worker-complete':'timed-complete',delayMs:opt.delayMs,runId};
 if(opt.workerTransport){
   await fresh.addInitScript(installWorkerTransport);
   await fresh.reload({waitUntil:'domcontentloaded',timeout:30000});
   const bridgeCheck=await fresh.evaluate(()=>JSON.parse(sessionStorage.getItem('__hhcPortalProgressBridgeV1')||'null')?.highest??null);
   if(bridgeCheck!==copied.highest)throw Error('Progress bridge changed on transport reload');
   const transport=await fresh.evaluate(()=>window.__hhcWorkerTransport?.installed===true);
   if(!transport)throw Error('Worker transport missing after reload');
   console.log('WORKER_TRANSPORT_READY');
 }
 await fresh.addInitScript(core.pageInstall,cfg);
 const install=await fresh.evaluate(core.pageInstall,cfg);
 if(!install?.ok)throw Error(`Failed to install clean hook: ${JSON.stringify(install)}`);
 const armed=await fresh.evaluate(()=>({index:window.__hhcLevelController?.index,mode:window.__hhcLevelController?.mode,phase:window.__hhcLevelController?.phase}));
 if(armed.index!==opt.index||armed.mode!==cfg.mode||armed.phase!=='armed')throw Error(`Wrong hook: ${JSON.stringify(armed)}`);
 console.log('ARMED:',JSON.stringify(armed));
 await old.close();
 if(opt.auto){
   // Do not confuse an existing <canvas> with the ready Godot menu.
   // The screenshot heuristic checks that the dark loading splash has gone.
   const ready=await waitForPortalMenu(fresh,{timeoutMs:opt.readyTimeoutMs,output});
   console.log('PORTAL_READY:',JSON.stringify(ready));
   const box=await fresh.locator('#canvas').boundingBox();
   if(!box||box.width<100||box.height<100)throw Error('Canvas disappeared after menu readiness');
   // Viewport size can change between sessions. Keep the proven normalized point,
   // and fail closed unless the resulting click triggers CreateRoom.
   const knownAspect=1457/1053;
   const currentAspect=box.width/box.height;
   if(Math.abs(currentAspect-knownAspect)>0.035){
     console.log('CANVAS_ASPECT_WARNING:',JSON.stringify({observed:currentAspect,calibrated:knownAspect,action:'attempt-calibrated-click-and-verify-CreateRoom'}));
   }
   const [rx,ry]=opt.point||[0.455,0.626];
   const x=box.x+box.width*rx,y=box.y+box.height*ry;
   const pre=await fresh.evaluate(core.pageSnapshot);
   if(pre?.phase!=='armed'||pre?.events?.length)throw Error('Controller not armed/clean before room click');
   console.log('AUTO_ROOM:',JSON.stringify({method:'godot-canvas',bounds:box,normalized:[rx,ry],click:{x,y},verifiedAspect:Math.abs(currentAspect-knownAspect)<=0.035}));
   await fresh.mouse.click(x,y);
   console.log('AUTO_ROOM_CLICKED: Godot canvas');
   // Confirm the actual network action, not merely a successful mouse event.
   const verifyUntil=Date.now()+10000;
   let created=false;
   while(Date.now()<verifyUntil){
     const v=await fresh.evaluate(core.pageSnapshot);
     if(v?.events?.some(e=>e.kind==='create-room')){created=true;break}
     if(v?.error||v?.serverError)break;
     await sleep(100);
   }
   if(!created){
     const image=path.join(output,'canvas-room-no-create.png');
     await fresh.screenshot({path:image});
     throw Error(`Canvas click did not trigger CreateRoom within 10s. Screenshot: ${image}`);
   }
   console.log('AUTO_ROOM_VERIFIED: CreateRoom observed');
 }else console.log('Manual room creation: click Create Private Room once in the NEW Portal tab.');
 const until=Date.now()+opt.seconds*1000;let snap=null;
 while(Date.now()<until){
  try{snap=await fresh.evaluate(core.pageSnapshot)}catch(e){if(core.navError(e)){await sleep(200);continue}throw e}
  if(snap?.runId!==runId)throw Error('Hook changed during run');
  if(snap.reply||snap.error||snap.serverError||(opt.workerSmoke&&snap.phase==='captured'))break;
  await sleep(100);
 }
 const events=snap?.events??[];
 const result={at:new Date().toISOString(),level:opt.level,index:opt.index,mode:cfg.mode,requestedDelayMs:opt.delayMs,issuedHighest:snap?.issuedHighest??null,bridgedHighest:snap?.bridgedHighest??null,status:opt.workerSmoke&&snap?.phase==='captured'?'transport-smoke-ok':snap?.reply?.accepted?'server-accepted':snap?.error?'local-error':snap?.serverError?'server-error':'timeout',response:snap?.reply??null,error:snap?.error??snap?.serverError??null,events,timing:core.timingSummary(events),timerDiagnostics:core.timerDiagnostics(events,snap?.longTasks??[],snap?.longTaskSupport??'unknown'),workerTransport:opt.workerTransport?await fresh.evaluate(()=>({created:window.__hhcWorkerTransport?.created,opened:window.__hhcWorkerTransport?.opened,sendResults:window.__hhcWorkerTransport?.workerSendResults,errors:window.__hhcWorkerTransport?.transportErrors})):null};
 // Read-only check of preexisting leaderboard page. Do not create or mutate any scores.
 if(result.status==='server-accepted'){
  for(const candidate of context.pages()){
   try{
    if(!/Holiday Portal Leaderboards/i.test(await candidate.title()))continue;
    await candidate.reload({waitUntil:'domcontentloaded',timeout:20000});
    const board=await candidate.evaluate(({level,player})=>{
      const section=[...document.querySelectorAll('section')].find(s=>s.querySelector('h2')?.textContent?.trim()===`Level ${level}`);
      if(!section)return {found:false};
      const rows=[...section.querySelectorAll('tbody tr')].map(tr=>{
        const tds=[...tr.querySelectorAll('td')];return {rank:tds[0]?.textContent?.trim()??'',name:tds[1]?.childNodes?.[0]?.textContent?.trim()??'',time:tds[2]?.textContent?.trim()??''};
      });
      return {found:true,playerRows:rows.filter(r=>r.name.toLowerCase()===player.toLowerCase()),entries:rows.length};
    },{level:opt.level,player:opt.player});
    result.leaderboard=board;
    console.log('Leaderboard:',JSON.stringify(board));
    break;
   }catch(e){result.leaderboardError=String(e).slice(0,200);}
  }
 }
 const report=path.join(output,'controller.json');fs.writeFileSync(report,JSON.stringify(result,null,2));
 console.log('Result:',result.status,'issuedHighest:',snap?.issuedHighest??null,'timing:',JSON.stringify(result.timing.durationsMs));
 console.log('Saved:',report);
 if(result.status!=='server-accepted'&&result.status!=='transport-smoke-ok')process.exitCode=2;
 } finally {
  // This is a CDP-attached Chrome: close our Playwright connection, not the user's tab/session.
  // Otherwise its open transport keeps the Node child alive after controller.json is saved.
  await browser.close();
 }
}
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={parseArgs,openCleanTab,locateRoom,sceneLooksReady,waitForPortalMenu,selectProgressPortal};

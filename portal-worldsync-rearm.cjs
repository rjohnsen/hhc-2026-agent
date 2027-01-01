#!/usr/bin/env node
'use strict';
// Re-arm the EXACT existing Holiday Portal WorldSync one-shot hook.
// Does not install WebSocket.prototype.send again or change application storage.
const fs = require('node:fs');
const path = require('node:path');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const BASE='https://portal.2026.holidayhackchallenge.com/';
function options(argv){
 const take=(key,d)=>{const i=argv.indexOf(key);return i<0?d:argv[i+1]};
 const seconds=Number(take('--seconds','90'));
 if(!Number.isInteger(seconds)||seconds<15||seconds>300)throw Error('--seconds must be 15..300');
 return {seconds,active:argv.includes('--send-once'),out:path.resolve(take('--out','runs/portal-worldsync-rearm/'+new Date().toISOString().replace(/[:.]/g,'-')))};
}
// Functions executed in Chrome must be self-contained (no outer references).
function rearmInPage({active}){
 const s=window.__hhcWorldSyncProbe;
 if(!s?.installed) return {ok:false,reason:'Original WorldSync hook is missing. Do not refresh; first install original probe in a new session.'};
 if(s.intercepted!==true || !['sent-modified-worldsync','dry-run-captured'].includes(s.status))
  return {ok:false,reason:'Previous one-shot is not completed; refusing to re-arm'};
 if(!(s.createSeen instanceof WeakSet))return {ok:false,reason:'Unexpected hook version (createSeen is not a WeakSet)'};
 if(!Array.isArray(s.events))return {ok:false,reason:'Unexpected hook version (events missing)'};
 // A previous connection may be closed, as is expected when returning to the lobby.
 // Refuse while it's open: this prevents modifying an already live room before a clean new-room handshake.
 const oldState=s.observedSocket?.readyState ?? null;
 if(oldState===WebSocket.OPEN || oldState===WebSocket.CONNECTING)
  return {ok:false,reason:'Previous observed socket is still open/connecting. Return to lobby and close the old room first.',socketState:oldState};
 const lastEvent=s.events.at(-1)?.kind||null;
 const previousEvents=s.events.length;
 // The send wrapper closes over `s` and reads these properties on each send.
 // Replacing the WeakSet is essential: it erases eligibility of prior sockets.
 s.createSeen=new WeakSet();
 s.observedSocket=null;
 s.armedSockets=0;
 s.intercepted=false;
 s.active=Boolean(active);
 s.lastError=null;
 s.status='rearmed-awaiting-new-room';
 s.rearmedAt=Date.now();
 s.rearmCount=(s.rearmCount||0)+1;
 s.events.push({at:Date.now(),kind:'rearmed',active:s.active,rearmCount:s.rearmCount});
 if(s.events.length>40)s.events.splice(0,s.events.length-40);
 return {ok:true,status:s.status,active:s.active,previousEvents,lastEvent,previousSocketState:oldState,rearmCount:s.rearmCount,rearmedAt:s.rearmedAt};
}
function observeInPage(){
 const s=window.__hhcWorldSyncProbe;
 if(!s)return null;
 return {status:s.status,active:s.active,intercepted:s.intercepted,armedSockets:s.armedSockets,observedSocketState:s.observedSocket?.readyState??null,rearmCount:s.rearmCount||0,rearmedAt:s.rearmedAt||null,events:(s.events||[]).filter(e=>e.at>=s.rearmedAt),lastError:s.lastError};
}
async function main(argv=process.argv.slice(2)){
 const o=options(argv);
 fs.mkdirSync(o.out,{recursive:true});
 const {chromium}=require('playwright-core');
 const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith(BASE));
 if(!page)throw Error('Existing Holiday Portal tab was not found in Chrome CDP');
 const ready=await page.evaluate(rearmInPage,{active:o.active});
 if(!ready.ok)throw Error(ready.reason+(ready.socketState===undefined?'':` (socketState=${ready.socketState})`));
 console.log('Re-armed original WebSocket hook:',JSON.stringify(ready));
 console.log(o.active?'ONE-SHOT ACTIVE: the next NEW private room WorldSync will be modified once.':'DRY RUN: the next NEW private room WorldSync will be captured without modifications.');
 console.log('NOW create a NEW PRIVATE room in the existing Portal tab. Do NOT refresh.');
 let snapshot=null,prev=0;const start=Date.now();
 while(Date.now()-start<o.seconds*1000){
  snapshot=await page.evaluate(observeInPage);
  if(snapshot?.intercepted){console.log('Captured:',JSON.stringify(snapshot));break;}
  if(Date.now()-prev>10000){prev=Date.now();console.log('Waiting:',JSON.stringify({status:snapshot?.status,newRoomEvents:snapshot?.events?.filter(e=>e.kind==='create-room-observed').length,observedSocketState:snapshot?.observedSocketState,lastError:snapshot?.lastError}));}
  await sleep(400);
 }
 if(snapshot?.intercepted&&o.active){console.log('Observing server messages for 12 seconds; no additional frames are sent by this tool.');await sleep(12000);snapshot=await page.evaluate(observeInPage);}
 const report={at:new Date().toISOString(),mode:o.active?'active':'dry-run',status:snapshot?.status||'not-observed',intercepted:!!snapshot?.intercepted,rearmCount:snapshot?.rearmCount||0,events:snapshot?.events||[],lastError:snapshot?.lastError||null,serverAcceptance:'not-proven-by-this-test'};
 const out=path.join(o.out,'worldsync-rearm-result.json');fs.writeFileSync(out,JSON.stringify(report,null,2));
 console.log('Status:',report.status,'Saved:',out);
 if(o.active)console.log('A transmitted WorldSync does not prove server acceptance. Compare the server-message event.');
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
module.exports={options,rearmInPage,observeInPage};

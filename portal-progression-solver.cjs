#!/usr/bin/env node
'use strict';
// CTF-only Holiday Portal progression experiment, using the existing user's Chrome WebSocket.
// One completion per observed level/token; stop on any rejection, unexpected result, or missing level announcement.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {decode}=require('./portal-ws-observer.cjs');
const BASE='https://portal.2026.holidayhackchallenge.com/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex').slice(0,12);
function varint(n){if(!Number.isSafeInteger(n)||n<0)throw Error('invalid nonnegative integer');const out=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;out.push(b);}while(n);return Buffer.from(out)}
function field(n,wire){return varint(8*n+wire)}
function strField(n,s){const b=Buffer.from(s,'utf8');return Buffer.concat([field(n,2),varint(b.length),b]);}
function uintField(n,v){return Buffer.concat([field(n,0),varint(v)])}
function floatField(n,v){if(!Number.isFinite(v))throw Error('invalid coordinate');const b=Buffer.allocUnsafe(4);b.writeFloatLE(v);return Buffer.concat([field(n,5),b])}
function makeCompletion(token,level,xyz){if(typeof token!=='string'||!token||!Number.isInteger(level)||level<0||level>8)throw Error('invalid level/token');const b=Buffer.concat([strField(1,token),uintField(2,level),floatField(3,xyz.x),floatField(4,xyz.y),floatField(5,xyz.z)]);return Buffer.concat([field(16,2),varint(b.length),b]);}
function decodeSeal(token,level,seal){if(typeof token!=='string'||!token||!Number.isInteger(level)||!seal||!Array.isArray(seal.v)||seal.v.length!==3||!Number.isInteger(seal.m)||seal.m<=0||!Number.isFinite(seal.r))return null;
 let key=173;for(const c of token)key=(key*31+c.codePointAt(0))%1000003;key+=level*4099;
 const pos={x:(seal.v[0]-key)/seal.m,y:(seal.v[1]-key-7919)/seal.m,z:(seal.v[2]-key-15838)/seal.m};const radius=(seal.r-key-23757)/seal.m;
 return Object.values(pos).every(Number.isFinite)&&radius>=1&&radius<=100?{...pos,radius}:null;}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function validateSnapshot(snapshot,{minimumLevel=2,maxLevel=8,now=Date.now(),lastCompleted=-1,priorTokens=new Set(),requireSeparation=true}={}){
 if(!snapshot?.level)throw Error('no fresh __level_state__ announcement; use Reset Level or restart a private room');
 const l=snapshot.level;
 if(!Number.isInteger(l.level)||l.level<minimumLevel||l.level>maxLevel)throw Error('observed level outside requested range: '+l.level);
 if(l.level<=lastCompleted)throw Error('already processed level '+l.level);
 if(priorTokens.has(l.token))throw Error('already processed level token');
 if(!l.token||now-l.at>120000||l.at>now+2000)throw Error('stale level announcement');
 if(!snapshot.socketReady)throw Error('WebSocket not open');
 if(!snapshot.player||now-snapshot.player.at>5000||snapshot.player.at>now+2000)throw Error('stale player state');
 const pos=decodeSeal(l.token,l.level,l.seal);if(!pos)throw Error('unable to decode exit seal');
 const delta=distance(snapshot.player,pos),minimum=pos.radius+5;
 if(requireSeparation&&delta<=minimum)throw Error('player too close to exit');
 return {level:l.level,token:l.token,exit:pos,player:snapshot.player,distance:delta,minimum};
}
// Executed only inside the user's existing browser tab, not a newly created session.
function installBrowserHook(){
 // Wrap the current send implementation once per page, including when upgrading
 // a hook installed by an older release. Observe socket identity BEFORE the
 // previous hook overwrites `s.socket`.
 function installLifecycleGuard(s){
  if(s.lifecycleGuardInstalled)return;
  const previousSend=WebSocket.prototype.send;
  WebSocket.prototype.send=function(...args){
   if(s.socket&&s.socket!==this){
    s.socket=this;
    s.levelState=null;
    s.playerState=null;
    s.responseObserver=null;
    s.recoveredFromProbe=false;
    s.connectionEpoch=(s.connectionEpoch||0)+1;
    s.connectionChangedAt=Date.now();
   }
   return previousSend.apply(this,args);
  };
  s.lifecycleGuardInstalled=true;
 }
 if(window.__hhcProgressionSolver?.installed){
  const existing=window.__hhcProgressionSolver;
  const prior=window.__hhcCompletionProbe;
  // Upgrade an existing hook from the earlier solver version in place.
  if(prior?.installed&&prior.socket?.readyState===WebSocket.OPEN&&
     prior.levelState&&(!existing.levelState||prior.levelState.at>existing.levelState.at)){
   existing.levelState=prior.levelState;
   existing.recoveredFromProbe=true;
  }
  if(prior?.installed&&prior.socket?.readyState===WebSocket.OPEN){
   if(!existing.socket)existing.socket=prior.socket;
   if(!existing.playerState||prior.playerState?.at>existing.playerState.at)existing.playerState=prior.playerState;
  }
  if(existing.responseObserver?.results?.some(r=>r.accepted&&r.finalComplete))existing.finalVerified=true;
  installLifecycleGuard(existing);
  return {installed:true,reused:true,recoveredFromProbe:!!existing.recoveredFromProbe,
   recoveredLevel:existing.levelState?.level??null};
 }
 const prior=window.__hhcCompletionProbe;
 // The one-shot probe was installed before level 1 was completed. Its wrapper may
 // already hold the level-2 announcement that this later-installed hook missed.
 const canBorrow=prior?.installed&&prior.socket?.readyState===WebSocket.OPEN;
 const s={installed:true,levelState:canBorrow?prior.levelState:null,
  playerState:canBorrow?prior.playerState:null,socket:canBorrow?prior.socket:null,
  recoveredFromProbe:!!(canBorrow&&prior.levelState),seen:0,usedTokens:[],startedAt:Date.now()};
 function vi(u,i){let n=0,m=1;for(let j=0;j<9&&i<u.length;j++){const b=u[i++];n+=(b&127)*m;if(!(b&128))return [n,i];m*=128;}throw Error('bad varint')}
 function fields(u){const a=[];let i=0;while(i<u.length){let t;[t,i]=vi(u,i);const f=Math.floor(t/8),w=t&7;let v;if(w===0)[v,i]=vi(u,i);else if(w===2){let len;[len,i]=vi(u,i);if(i+len>u.length)throw Error('invalid length');v=u.slice(i,i+len);i+=len;}else if(w===5){if(i+4>u.length)throw Error('invalid float');v=new DataView(u.buffer,u.byteOffset+i,4).getFloat32(0,true);i+=4;}else if(w===1){i+=8;continue;}else throw Error('wire unsupported');a.push({f,w,v});}return a;}
 const txt=new TextDecoder(),str=v=>v instanceof Uint8Array?txt.decode(v):'';
 const oldSend=WebSocket.prototype.send;
 WebSocket.prototype.send=function(data){try{if(data instanceof ArrayBuffer||ArrayBuffer.isView(data)){const u=data instanceof ArrayBuffer?new Uint8Array(data):new Uint8Array(data.buffer,data.byteOffset,data.byteLength);const a=fields(u).find(x=>x.f===8||x.f===12);if(a?.v instanceof Uint8Array){s.socket=this;const f=fields(a.v),get=n=>f.find(x=>x.f===n)?.v;if(a.f===8){s.playerState={x:get(2),y:get(3),z:get(4),at:Date.now()};}if(a.f===12&&str(get(3))==='__level_state__'){const p=JSON.parse(str(get(10)));s.levelState={token:str(get(2)),level:p.level_index,seal:p.seal,at:Date.now(),payloadKeys:Object.keys(p)};}s.seen++;}}}catch(e){s.lastError=String(e).slice(0,160);}return oldSend.apply(this,arguments)};
 s.originalSend=oldSend;window.__hhcProgressionSolver=s;installLifecycleGuard(s);return {installed:true,reused:false,recoveredFromProbe:s.recoveredFromProbe,recoveredLevel:s.levelState?.level??null};
}
function snapshotPage(){const s=window.__hhcProgressionSolver;
 if(!s)return null;
 const open=s.socket?.readyState===WebSocket.OPEN;
 // Stale WorldSync and player state must NEVER be usable on a dead socket.
 return {level:open?s.levelState:null,player:open?s.playerState:null,
  socketReady:open,socketState:s.socket?.readyState??null,
  connectionEpoch:s.connectionEpoch||0,connectionChangedAt:s.connectionChangedAt||null,
  seen:s.seen,usedTokens:s.usedTokens.length,recoveredFromProbe:s.recoveredFromProbe,
  finalVerified:!!s.finalVerified,lastError:s.lastError};
}
function transmitPage({token,level,levelAt,exit,minimum,base64}){const s=window.__hhcProgressionSolver;
 if(!s?.socket||s.socket.readyState!==WebSocket.OPEN)return {sent:false,reason:'socket unavailable'};
 if(s.finalVerified)return {sent:false,reason:'final completion already server-confirmed in this tab'};
 // PlayerState updates frequently during normal movement. Do not require the
 // player timestamp to equal the earlier snapshot; validate the latest state.
 if(s.levelState?.token!==token||s.levelState?.level!==level||s.levelState?.at!==levelAt)return {sent:false,reason:'level token or announcement changed'};
 const player=s.playerState,now=Date.now();
 if(!player||!Number.isFinite(player.at)||now-player.at>5000||player.at>now+2000)return {sent:false,reason:'player position stale'};
 if(!exit||![player.x,player.y,player.z,exit.x,exit.y,exit.z,minimum].every(Number.isFinite)||minimum<=0)return {sent:false,reason:'invalid player or exit position'};
 const separation=Math.hypot(player.x-exit.x,player.y-exit.y,player.z-exit.z);
 if(separation<=minimum)return {sent:false,reason:'player too close to exit',distance:separation};
 if(s.usedTokens.includes(token))return {sent:false,reason:'token already used'};
 const raw=atob(base64),b=Uint8Array.from(raw,c=>c.charCodeAt(0));
 s.usedTokens.push(token);s.originalSend.call(s.socket,b);return {sent:true,bytes:b.length,distance:separation};
}
// Observe incoming messages on the existing WebSocket. CDP can miss frames on
// WebSockets opened before Network.enable; the browser's message event does not.
function installResponseObserver(){
 const s=window.__hhcProgressionSolver;
 if(!s?.socket||s.socket.readyState!==WebSocket.OPEN)return {installed:false,reason:'game socket unavailable'};
 if(s.responseObserver?.socket===s.socket)return {installed:true,reused:true};
 const o={socket:s.socket,results:[],errors:0};
 function vi(u,i){let n=0,m=1;for(let j=0;j<9&&i<u.length;j++){const b=u[i++];n+=(b&127)*m;if(!(b&128))return [n,i];m*=128;}throw Error('invalid varint');}
 function fields(u){let i=0;const a=[];while(i<u.length){let tag;[tag,i]=vi(u,i);const f=Math.floor(tag/8),w=tag&7;let v;
  if(w===0)[v,i]=vi(u,i);
  else if(w===2){let len;[len,i]=vi(u,i);if(len<0||i+len>u.length)throw Error('invalid length');v=u.slice(i,i+len);i+=len;}
  else if(w===5){if(i+4>u.length)throw Error('short float');v=new DataView(u.buffer,u.byteOffset+i,4).getFloat32(0,true);i+=4;}
  else if(w===1){if(i+8>u.length)throw Error('short fixed64');i+=8;continue;}
  else throw Error('unsupported wire');a.push({f,v});}return a;}
 const decoder=new TextDecoder();
 async function onMessage(e){try{
  const u=e.data instanceof ArrayBuffer?new Uint8Array(e.data):e.data instanceof Blob?new Uint8Array(await e.data.arrayBuffer()):ArrayBuffer.isView(e.data)?new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength):null;
  if(!u)return;
  const outer=fields(u).find(x=>x.f===17&&x.v instanceof Uint8Array);if(!outer)return;
  const inner=fields(outer.v),get=n=>inner.find(x=>x.f===n)?.v;
  const text=get(5) instanceof Uint8Array?decoder.decode(get(5)):'';
  o.results.push({at:Date.now(),type:'level_complete_result',accepted:!!get(1),levelIndex:get(2)??0,nextLevelIndex:get(3)??0,finalComplete:!!get(4),message:text.startsWith('progress_token:')?'progress_token:[REDACTED]':text.slice(0,240),source:'browser-message'});
  if(o.results.length>30)o.results.shift();
  if(!!get(1)&&!!get(4))s.finalVerified=true;
 }catch{ o.errors++;}}
 s.socket.addEventListener('message',onMessage);
 s.responseObserver=o;
 return {installed:true,reused:false};
}
function readBrowserResponses(){const s=window.__hhcProgressionSolver;return {results:s?.responseObserver?.results||[],errors:s?.responseObserver?.errors||0,connected:s?.responseObserver?.socket?.readyState===WebSocket.OPEN};}
function reconcileCompletionEvidence({browserResults=[],cdpResults=[],sentObserved=false,level,sendAt}){
 const valid=r=>r&&r.at>=sendAt&&r.levelIndex===level&&r.type==='level_complete_result';
 const b=browserResults.find(valid)||null,c=cdpResults.find(valid)||null;
 if(b&&c&&(b.accepted!==c.accepted||b.nextLevelIndex!==c.nextLevelIndex||b.finalComplete!==c.finalComplete))return {result:null,source:'conflicting-responses',outgoingCdpObserved:sentObserved,error:'CDP/browser response conflict'};
 return {result:b||c,source:b?'browser-message':c?'cdp':null,outgoingCdpObserved:sentObserved,error:null};
}
function option(args,k,d){const i=args.indexOf(k);return i<0?d:args[i+1];}
function parseArgs(argv){
 const active=argv.includes('--send');
 const auto=argv.includes('--auto')||!argv.includes('--from');
 const first=Number(option(argv,'--from','0'));
 const last=Number(option(argv,'--through','8'));
 const timeout=Number(option(argv,'--level-timeout','45'));
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>8||first>last||!Number.isInteger(timeout)||timeout<10||timeout>300)throw Error('invalid range / timeout (levels 0..8; 10..300 seconds)');
 return {active,auto,first,last,timeout,out:path.resolve(option(argv,'--out','runs/portal-progression/'+new Date().toISOString().replace(/[:.]/g,'-')))};
}
function classifyLevel(observed,{expected=null,from=0,through=8,completed=new Set(),announcementAt=null,expectedSince=null}={}){
 if(!Number.isInteger(observed))return {action:'wait',reason:'no __level_state__'};
 if(observed<0||observed>8)return {action:'stop',reason:`invalid observed level ${observed}`};
 if(observed>through)return {action:'done',reason:`observed level ${observed} exceeds target ${through}`};
 if(observed<from)return {action:'stop',reason:`observed level ${observed} is below minimum ${from}`};
 if(expected!==null&&observed<expected){
  if(expectedSince!==null&&announcementAt!==null&&announcementAt<=expectedSince)return {action:'wait',reason:`waiting for level ${expected} announcement; previous level ${observed} is stale`};
  return {action:'stop',reason:`server progression expected ${expected} but game announced earlier level ${observed}; room/reset may have rolled back`};
 }
 if(expected!==null&&observed>expected)return {action:'stop',reason:`server progression expected ${expected} but game announced later level ${observed}; cannot skip verification`};
 if(completed.has(observed))return {action:'stop',reason:`level ${observed} already accepted during this run`};
 return {action:'ready',level:observed};
}
async function run(argv=process.argv.slice(2)){
 const opts=parseArgs(argv);fs.mkdirSync(opts.out,{recursive:true});const playwright=require('playwright-core');const browser=await playwright.chromium.connectOverCDP('http://127.0.0.1:9222');const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith(BASE));if(!page)throw Error('Existing Holiday Portal tab not found');
 const cdp=await page.context().newCDPSession(page);await cdp.send('Network.enable');const received=[];const sent=[];const started=Date.now();
 cdp.on('Network.webSocketFrameReceived',e=>{try{if(e.response.opcode!==2)return;const r=decode(Buffer.from(e.response.payloadData,'base64'));if(r?.type==='level_complete_result')received.push({at:Date.now(),...r});}catch{}});
 cdp.on('Network.webSocketFrameSent',e=>{try{if(e.response.opcode!==2)return;const r=decode(Buffer.from(e.response.payloadData,'base64'));if(r?.type==='level_complete_request')sent.push({at:Date.now(),...r});}catch{}});
 const hook=await page.evaluate(installBrowserHook);const report={at:new Date().toISOString(),mode:opts.active?'active':'dry-run',auto:opts.auto,from:opts.first,through:opts.last,status:'started',hook,levels:[],stopReason:null};const file=path.join(opts.out,'portal-progression.json');
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2));save();console.log('Attached to existing Portal tab; '+(opts.active?'ACTIVE: one request per validated level':'DRY RUN: sends nothing'));
 console.log('Hook:',JSON.stringify(hook));
 try{
 let lastCompleted=-1;const used=new Set(),completed=new Set();
 let expected=opts.auto?null:opts.first;
 let expectedSince=null;
 let attempts=0;
 while(attempts<=9){
  const wantedText=expected===null?'current level (auto)':`level ${expected}`;
  console.log(`Waiting for ${wantedText} WorldSync (up to ${opts.timeout}s). Use in-game Reset Level if needed.`);
  let ready=null,reason='no valid state observed',snap=null,lastStatus=0,selected=null,decision=null;
  const deadline=Date.now()+opts.timeout*1000;
  while(Date.now()<deadline){
   await sleep(500);snap=await page.evaluate(snapshotPage);
   if(Date.now()-lastStatus>10000){lastStatus=Date.now();
    console.log('[Portal state]',JSON.stringify({expected,observedLevel:snap?.level?.level??null,
      levelAgeSec:snap?.level?Math.round((Date.now()-snap.level.at)/1000):null,
      playerAgeSec:snap?.player?Math.round((Date.now()-snap.player.at)/1000):null,
      socketOpen:!!snap?.socketReady,framesSeen:snap?.seen??0,
      connectionEpoch:snap?.connectionEpoch??0,socketState:snap?.socketState??null,
      finalVerified:!!snap?.finalVerified,recoveredFromProbe:!!snap?.recoveredFromProbe,lastError:snap?.lastError??null}));}
   if(snap?.finalVerified){report.status='final-server-complete';reason='server final completion previously confirmed in this browser tab';break;}
   decision=classifyLevel(snap?.level?.level,{expected,from:opts.first,through:opts.last,completed,announcementAt:snap?.level?.at??null,expectedSince});
   if(decision.action==='done'){report.status='reached-requested-limit';break;}
   if(decision.action==='stop'){reason=decision.reason;break;}
   if(decision.action==='wait'){reason=!snap?.socketReady?'waiting for a new open game WebSocket':decision.reason;continue;}
   try{
    ready=validateSnapshot(snap,{minimumLevel:decision.level,maxLevel:decision.level,lastCompleted,priorTokens:used});
    selected=decision.level;break;
   }catch(e){reason=e.message;
    if(/already processed|outside requested/.test(reason))break;
   }
  }
  if(report.status==='reached-requested-limit'||report.status==='final-server-complete')break;
  if(!ready){report.stopReason=`${wantedText}: ${reason}`;
   report.lastObservation={observedLevel:snap?.level?.level??null,framesSeen:snap?.seen??0,
    socketOpen:!!snap?.socketReady,recoveredFromProbe:!!snap?.recoveredFromProbe,
    levelAgeSec:snap?.level?Math.round((Date.now()-snap.level.at)/1000):null};break;}
  const entry={level:selected,levelTokenHash:hash(ready.token),exit:ready.exit,
   player:{x:ready.player.x,y:ready.player.y,z:ready.player.z},distance:ready.distance,
   safetySeparation:ready.minimum,requestSent:false,serverResult:null};
  report.levels.push(entry);save();
  console.log('Validated:',JSON.stringify({level:selected,exit:ready.exit,distance:+ready.distance.toFixed(2)}));
  if(!opts.active){report.status='ready-dry-run';break;}
  const observer=await page.evaluate(installResponseObserver);
  if(!observer.installed){report.stopReason=`level ${selected}: response observer unavailable (${observer.reason})`;break;}
  const packet=makeCompletion(ready.token,selected,ready.exit),sendAt=Date.now();
  const outcome=await page.evaluate(transmitPage,{token:ready.token,level:selected,
   levelAt:snap.level.at,exit:ready.exit,minimum:ready.minimum,base64:packet.toString('base64')});
  if(!outcome.sent){report.stopReason=`level ${selected}: ${outcome.reason}`;break;}
  entry.requestSent=true;entry.packetBytes=outcome.bytes;entry.distanceAtSend=outcome.distance;save();
  console.log('Sent one completion request for level',selected);
  const responseDeadline=Date.now()+12000;let evidence=null;
  while(Date.now()<responseDeadline){await sleep(150);
   const browserData=await page.evaluate(readBrowserResponses);
   evidence=reconcileCompletionEvidence({browserResults:browserData.results,cdpResults:received,
    sentObserved:sent.some(x=>x.at>=sendAt&&x.levelIndex===selected&&x.levelTokenHash===hash(ready.token)),level:selected,sendAt});
   if(evidence.error||evidence.result)break;
  }
  const result=evidence?.result||null;
  entry.requestObservedByCdp=!!evidence?.outgoingCdpObserved;
  entry.responseSource=evidence?.source||null;
  entry.serverResult=result?{accepted:result.accepted,levelIndex:result.levelIndex,
   nextLevelIndex:result.nextLevelIndex,finalComplete:result.finalComplete,
   progressTokenIssued:result.message==='progress_token:[REDACTED]',message:result.message}:null;
  save();
  if(evidence?.error){report.stopReason=`level ${selected}: ${evidence.error}`;break;}
  if(!result){report.stopReason=`level ${selected}: no server completion response captured (CDP outgoing frame may be invisible on a pre-existing socket)`;break;}
  console.log('Server:',JSON.stringify(entry.serverResult),'via',entry.responseSource);
  if(!result.accepted){report.stopReason=`level ${selected}: server rejected request`;break;}
  if(result.finalComplete){report.status='final-server-complete';break;}
  if(result.nextLevelIndex!==selected+1){report.stopReason=`level ${selected}: unexpected next level ${result.nextLevelIndex}`;break;}
  if(result.message!=='progress_token:[REDACTED]'){report.stopReason=`level ${selected}: no server-issued progress proof observed`;break;}
  lastCompleted=selected;completed.add(selected);used.add(ready.token);
  expected=result.nextLevelIndex;expectedSince=Date.now();attempts++;report.status='progressing';save();
  if(selected>=opts.last){report.status='reached-requested-limit';break;}
 }
 if(report.status==='progressing'&&expected>opts.last)report.status='reached-requested-limit';
 if(report.status==='progressing'&&!report.stopReason)report.stopReason='stopped without a verified terminal state';
 if(report.status==='started')report.status='stopped';
 }catch(e){report.status='error';report.stopReason=String(e.stack||e);}
 finally{report.elapsedMs=Date.now()-started;save();await cdp.detach();console.log('Status:',report.status,'Reason:',report.stopReason||'none');console.log('Saved:',file);}
 return report;
}
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={varint,makeCompletion,decodeSeal,distance,validateSnapshot,parseArgs,classifyLevel,reconcileCompletionEvidence};

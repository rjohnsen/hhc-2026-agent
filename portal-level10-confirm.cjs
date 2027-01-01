#!/usr/bin/env node
'use strict';
// HHC 2026 private-room experiment: ONE levelIndex 9 completion on the
// socket that previously carried a modified WorldSync, no retries.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {decodeSeal}=require('./portal-progression-solver.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex').slice(0,12);
const BASE='https://portal.2026.holidayhackchallenge.com/';
function vi(n){if(!Number.isSafeInteger(n)||n<0)throw Error('bad varint');const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b);}while(n);return Buffer.from(a);}
function field(n,w){return vi(n*8+w)}
function frame(token,index,position){
 if(!/^\d+:\d+$/.test(token)||index!==9||![position.x,position.y,position.z].every(Number.isFinite))throw Error('invalid completion inputs');
 const text=Buffer.from(token,'utf8');
 const f32=(n,v)=>{const b=Buffer.alloc(4);b.writeFloatLE(v);return Buffer.concat([field(n,5),b]);};
 const msg=Buffer.concat([field(1,2),vi(text.length),text,field(2,0),vi(index),f32(3,position.x),f32(4,position.y),f32(5,position.z)]);
 return Buffer.concat([field(16,2),vi(msg.length),msg]);
}
function parseOptions(args){const i=args.indexOf('--wait'),wait=i<0?30:Number(args[i+1]);if(!Number.isInteger(wait)||wait<5||wait>120)throw Error('--wait 5..120');
 const o=args.indexOf('--out');return {send:args.includes('--send-once'),wait,out:o<0?path.resolve('runs/portal-level10-confirm/'+new Date().toISOString().replace(/[:.]/g,'-')):path.resolve(args[o+1])};}
// These functions are serialized by Playwright into the existing Chrome tab.
function snapshotInPage(){
 const w=window.__hhcWorldSyncProbe,s=window.__hhcProgressionSolver;
 const modified=(w?.events||[]).filter(e=>e.kind==='modified-worldsync-sent').at(-1)||null;
 const socket=w?.observedSocket||null;
 const level=s?.levelState||null;
 const player=s?.playerState||null;
 const base={worldHook:!!w?.installed,progressHook:!!s?.installed,socketOpen:socket?.readyState===WebSocket.OPEN,
  socketState:socket?.readyState??null,sameSocket:!!socket&&s?.socket===socket,
  worldStatus:w?.status??null,lastModifiedAt:modified?.at??null,
  modifiedLevel:modified?.toIndex??null,modifiedCount:modified?.toCount??null,
  originalLevel:level?.level??null,levelAt:level?.at??null,
  tokenPresent:!!level?.token,tokenFormatValid:typeof level?.token==='string'&&/^0:\d+$/.test(level.token),
  playerAgeSec:player?.at==null?null:Math.round((Date.now()-player.at)/1000),
  finalVerifiedInOlderHook:!!s?.finalVerified,alreadySent:!!w?.__level10Confirm?.sent,
  errors:w?.lastError??null};
 return base;
}
function checkSnapshot(x,now=Date.now()){
 if(!x.worldHook||!x.progressHook)return 'Missing WorldSync or progression hook; do not refresh the active tab';
 if(!x.socketOpen||!x.sameSocket)return 'No matching open socket for the modified WorldSync room';
 if(x.worldStatus!=='sent-modified-worldsync'||x.modifiedLevel!==9||x.modifiedCount!==10)return 'No confirmed modified WorldSync for levelIndex 9';
 if(!Number.isFinite(x.lastModifiedAt)||now-x.lastModifiedAt>7200000||x.lastModifiedAt>now+2000)return 'WorldSync experiment is older than 2 hours; start a fresh private room experiment';
 if(x.originalLevel!==0||!x.tokenPresent||!x.tokenFormatValid)return 'Fresh source level token not observed on this same socket';
 if(!Number.isFinite(x.levelAt)||Math.abs(x.levelAt-x.lastModifiedAt)>5000)return 'Source level announcement does not match the modified WorldSync';
 if(x.playerAgeSec===null||x.playerAgeSec>5||x.playerAgeSec<0)return 'No fresh PlayerState on this socket';
 if(x.alreadySent)return 'One-shot already sent in this room';
 if(x.errors)return 'WorldSync hook reports error: '+String(x.errors).slice(0,120);
 return null;
}
function sendInPage({packetB64,tokenHash,modifiedAt}){
 const w=window.__hhcWorldSyncProbe,s=window.__hhcProgressionSolver;
 if(!w?.installed||!s?.installed)return {sent:false,reason:'hooks absent'};
 const sock=w.observedSocket;
 if(!sock||sock.readyState!==WebSocket.OPEN||sock!==s.socket)return {sent:false,reason:'socket changed'};
 const last=(w.events||[]).filter(e=>e.kind==='modified-worldsync-sent').at(-1);
 if(!last||last.at!==modifiedAt||last.toIndex!==9||last.toCount!==10||w.status!=='sent-modified-worldsync')return {sent:false,reason:'WorldSync metadata changed'};
 const l=s.levelState,p=s.playerState,now=Date.now();
 if(!l||l.level!==0||!/^0:\d+$/.test(l.token)||Math.abs(l.at-modifiedAt)>5000)return {sent:false,reason:'level announcement changed'};
 if(!p||now-p.at>5000||p.at>now+2000)return {sent:false,reason:'player data stale'};
 if(w.__level10Confirm?.sent)return {sent:false,reason:'already sent'};
 // Browser check against the actual raw packet token bytes. The Node preflight
 // only receives a hash; token is never exported in logs or Playwright return.
 const raw=Uint8Array.from(atob(packetB64),c=>c.charCodeAt(0));
 if(raw[0]!==0x82||raw[1]!==0x01)return {sent:false,reason:'bad packet wrapper'};
 // Verify nested protobuf token & levelIndex before releasing the frame.
 const varint=(a,i)=>{let n=0,m=1;for(let j=0;j<9&&i<a.length;j++){const b=a[i++];n+=(b&127)*m;if(!(b&128))return [n,i];m*=128;}throw Error('varint invalid')};
 const fields=a=>{let i=0,r=[];while(i<a.length){let t;[t,i]=varint(a,i);const k=Math.floor(t/8),wire=t&7;let v;if(wire===0)[v,i]=varint(a,i);else if(wire===2){let len;[len,i]=varint(a,i);if(i+len>a.length)throw Error('overflow');v=a.slice(i,i+len);i+=len;}else if(wire===5){if(i+4>a.length)throw Error('overflow');v=new DataView(a.buffer,a.byteOffset+i,4).getFloat32(0,true);i+=4;}else throw Error('unexpected wire');r.push({k,v});}return r;};
 const body=fields(raw).find(f=>f.k===16)?.v;if(!(body instanceof Uint8Array))return {sent:false,reason:'not completion packet'};
 const inner=fields(body),get=n=>inner.find(f=>f.k===n)?.v;
 if(new TextDecoder().decode(get(1))!==l.token||get(2)!==9)return {sent:false,reason:'token or level mismatch in packet'};
 const coordinates={x:get(3),y:get(4),z:get(5)};
 if(!Object.values(coordinates).every(Number.isFinite))return {sent:false,reason:'invalid position'};
 const o={sent:true,sentAt:now,socket:sock,results:[],errors:0};
 sock.addEventListener('message',async ev=>{try{
  const a=ev.data instanceof ArrayBuffer?new Uint8Array(ev.data):ArrayBuffer.isView(ev.data)?new Uint8Array(ev.data.buffer,ev.data.byteOffset,ev.data.byteLength):ev.data instanceof Blob?new Uint8Array(await ev.data.arrayBuffer()):null;
  if(!a)return;
  const f=fields(a).find(x=>x.k===17);if(!f||!(f.v instanceof Uint8Array))return;
  const parsed=fields(f.v),g=n=>parsed.find(x=>x.k===n)?.v;
  const msg=g(5) instanceof Uint8Array?new TextDecoder().decode(g(5)):'';
  o.results.push({at:Date.now(),accepted:!!g(1),levelIndex:g(2)??null,nextLevelIndex:g(3)??null,finalComplete:!!g(4),
   progressTokenIssued:msg.startsWith('progress_token:'),message:msg.startsWith('progress_token:')?'progress_token:[REDACTED]':msg.slice(0,240)});
 }catch(_){o.errors++}});
 // Set sent flag before invoking network send to prevent repeated sends on failures.
 w.__level10Confirm=o;
 try{sock.send(raw);}catch(err){o.sendError=String(err).slice(0,100);return {sent:false,reason:'WebSocket send failed: '+o.sendError};}
 return {sent:true,sentAt:now,packetBytes:raw.length,requestedLevelIndex:9,sourceLevel:0};
}
function responseInPage(){const o=window.__hhcWorldSyncProbe?.__level10Confirm;return {sent:!!o?.sent,responses:o?.results??[],errors:o?.errors??0,socketOpen:o?.socket?.readyState===WebSocket.OPEN};}
async function main(argv=process.argv.slice(2)){
 const opts=parseOptions(argv);fs.mkdirSync(opts.out,{recursive:true});
 const file=path.join(opts.out,'level10-confirm.json');
 const report={started:new Date().toISOString(),mode:opts.send?'one-shot':'dry-run',status:'waiting',request:null,response:null,diagnostics:null};
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2));save();
 const {chromium}=require('playwright-core');const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith(BASE));
 if(!page)throw Error('Existing Holiday Portal tab not found');
 console.log(opts.send?'ONE-SHOT: one LevelCompleteRequest for levelIndex 9':'DRY RUN: no network messages sent');
 let s,err;const deadline=Date.now()+opts.wait*1000;
 try{
  while(Date.now()<deadline){s=await page.evaluate(snapshotInPage);err=checkSnapshot(s);if(!err)break;await sleep(500);}
  report.diagnostics=s;report.status=err?'preflight-failed':'ready';
  console.log('Preflight:',JSON.stringify({status:report.status,reason:err||null,...s}));
  if(err)return;
  if(!opts.send){report.status='ready-dry-run';return;}
  // Retrieve raw source token only for packet assembly. Never persist it.
  const evidence=await page.evaluate(()=>({token:window.__hhcProgressionSolver?.levelState?.token,
   levelAt:window.__hhcProgressionSolver?.levelState?.at,
   seal:window.__hhcProgressionSolver?.levelState?.seal,
   modifiedAt:window.__hhcWorldSyncProbe?.events?.filter(e=>e.kind==='modified-worldsync-sent').at(-1)?.at}));
  if(!evidence.token||evidence.levelAt!==s.levelAt||evidence.modifiedAt!==s.lastModifiedAt){report.status='preflight-changed';return;}
  // Derive actual exit from this room's seal; never guess or hardcode coordinates.
  const position=decodeSeal(evidence.token,0,evidence.seal);
  if(!position){report.status='preflight-failed';report.reason='Could not decode current room exit seal';return;}
  const packet=frame(evidence.token,9,position);
  const send=await page.evaluate(sendInPage,{packetB64:packet.toString('base64'),tokenHash:hash(evidence.token),modifiedAt:s.lastModifiedAt});
  if(!send.sent){report.status='send-blocked';report.reason=send.reason;return;}
  report.request={levelIndex:9,sourceLevel:0,sentAt:new Date(send.sentAt).toISOString(),packetBytes:send.packetBytes,tokenHash:hash(evidence.token)};
  report.status='sent-awaiting-server';save();console.log('Sent ONE LevelCompleteRequest(levelIndex=9) on the modified room socket.');
  const end=Date.now()+12000;
  while(Date.now()<end){await sleep(150);const r=await page.evaluate(responseInPage);if(r.responses.length){report.response=r.responses[0];break;}if(!r.socketOpen){report.reason='socket closed during response wait';break;}}
  report.status=report.response?(report.response.accepted?'server-accepted':'server-rejected'):'no-confirmed-response';
  console.log('Server:',report.response?JSON.stringify(report.response):report.reason||'no response in 12 seconds');
 }finally{save();console.log('Status:',report.status);console.log('Saved:',file);}
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={parseOptions,frame,checkSnapshot};

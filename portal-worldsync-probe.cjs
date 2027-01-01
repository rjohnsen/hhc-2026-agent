#!/usr/bin/env node
'use strict';
// Holiday Portal HHC 2026: one-shot, private-room WorldSync metadata experiment.
// Intercepts precisely one initial __level_state__ from a newly created private room.
// Never sends LevelCompleteRequest or touches the leaderboard.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BASE = 'https://portal.2026.holidayhackchallenge.com/';
function opts(argv) {
  const read = (key, def) => { const i=argv.indexOf(key);return i===-1?def:argv[i+1]; };
  const seconds=Number(read('--seconds','90'));
  if (!Number.isInteger(seconds)||seconds<15||seconds>300) throw Error('--seconds must be 15..300');
  const active=argv.includes('--send-once');
  return {seconds,active,out:path.resolve(read('--out','runs/portal-worldsync-probe/'+new Date().toISOString().replace(/[:.]/g,'-')))};
}
function vi(n){ if(!Number.isSafeInteger(n)||n<0)throw Error('invalid varint');const o=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;o.push(b);}while(n);return Uint8Array.from(o); }
function parse(buf){let u=buf instanceof Uint8Array?buf:new Uint8Array(buf),i=0,out=[];while(i<u.length){let start=i,t=0,m=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('varint EOF');let b=u[i++];t+=(b&127)*m;if(!(b&128))break;m*=128;}const n=Math.floor(t/8),w=t&7;if(!n)throw Error('invalid field');let payload=null;
if(w===2){let len=0;let mult=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('length EOF');const b=u[i++];len+=(b&127)*mult;if(!(b&128))break;mult*=128;}if(len>1e6||i+len>u.length)throw Error('bad length');payload=u.slice(i,i+len);i+=len;}
else if(w===0){for(let j=0;j<10;j++){if(i>=u.length)throw Error('int EOF');if(!(u[i++]&128))break;}}
else if(w===5){i+=4;if(i>u.length)throw Error('fixed32 EOF');}
else if(w===1){i+=8;if(i>u.length)throw Error('fixed64 EOF');}
else throw Error('unsupported wire');out.push({n,w,payload,raw:u.slice(start,i)});if(out.length>200)throw Error('too many fields');}return out;}
const enc=(n,p)=>{const t=vi(n*8+2),l=vi(p.length),b=new Uint8Array(t.length+l.length+p.length);b.set(t);b.set(l,t.length);b.set(p,t.length+l.length);return b;};
const concat=arr=>{let n=arr.reduce((a,b)=>a+b.length,0),r=new Uint8Array(n),i=0;for(const a of arr){r.set(a,i);i+=a.length;}return r;};
const dec=new TextDecoder(),utf=s=>new TextEncoder().encode(s);
function packetType(bytes){const f=parse(bytes).find(x=>x.w===2);return f?.n??null;}
function rewriteLevelState(bytes,{active}){
 const p=parse(bytes),outer=p.find(x=>x.n===12&&x.w===2);if(!outer)return {kind:'not-worldsync'};
 const inner=parse(outer.payload),o=inner.find(x=>x.n===3&&x.w===2);if(!o||dec.decode(o.payload)!=='__level_state__')return {kind:'not-levelstate'};
 const state=inner.find(x=>x.n===10&&x.w===2);if(!state)return {kind:'missing-json'};
 let obj;try{obj=JSON.parse(dec.decode(state.payload));}catch{return {kind:'bad-json'};}
 if(obj.level_index!==0||obj.level_count!==9)return {kind:'unexpected-base',levelIndex:obj.level_index,levelCount:obj.level_count};
 const tokenField=inner.find(x=>x.n===2&&x.w===2),token=tokenField?dec.decode(tokenField.payload):'';
 if(!/^0:\d+$/.test(token))return {kind:'unexpected-token'};
 const summary={kind:'ready',fromIndex:obj.level_index,fromCount:obj.level_count,toIndex:9,toCount:10,tokenUnchanged:true,packetBytes:bytes.length,tokenFingerprint:null};
 if(!active)return summary;
 // Preserve every serialized field byte-for-byte except WorldSync field 10.
 // Leave actual level token, seal, player ID, sequence and other metadata unchanged.
 const modified={...obj,level_index:9,level_count:10};
 const rebuiltInner=concat(inner.map(x=>x===state?enc(10,utf(JSON.stringify(modified))):x.raw));
 const rebuilt=concat(p.map(x=>x===outer?enc(12,rebuiltInner):x.raw));
 return {...summary,kind:'mutated',bytes:rebuilt};
}
function inject({active}){
 const sym='__hhcWorldSyncProbe';
 if(window[sym]?.installed)return {installed:false,reason:'probe already installed: refresh Portal tab to reset'};
 const native=WebSocket.prototype.send;
 const session={installed:true,active,createSeen:new WeakSet(),armedSockets:0,intercepted:false,
  status:'armed',events:[],lastError:null,installedAt:Date.now()};
 function vi(n){if(!Number.isSafeInteger(n)||n<0)throw Error('invalid varint');const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b);}while(n);return Uint8Array.from(a)}
 function parse(u){let i=0,a=[];while(i<u.length){const start=i;let t=0,m=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('short tag');const b=u[i++];t+=(b&127)*m;if(!(b&128))break;m*=128;}const n=Math.floor(t/8),w=t&7;if(!n)throw Error('field 0');let payload=null;if(w===2){let l=0,m=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('short length');const b=u[i++];l+=(b&127)*m;if(!(b&128))break;m*=128;}if(l>1e6||i+l>u.length)throw Error('length error');payload=u.slice(i,i+l);i+=l;}else if(w===0){for(let j=0;j<10;j++){if(i>=u.length)throw Error('short int');if(!(u[i++]&128))break;}}else if(w===5){i+=4;if(i>u.length)throw Error('short float');}else if(w===1){i+=8;if(i>u.length)throw Error('short fixed64');}else throw Error('wire type');a.push({n,w,payload,raw:u.slice(start,i)});if(a.length>200)throw Error('fields too many');}return a;}
 const concat=arr=>{const u=new Uint8Array(arr.reduce((a,b)=>a+b.length,0));let i=0;for(const v of arr){u.set(v,i);i+=v.length;}return u};
 const field=(n,v)=>concat([vi(n*8+2),vi(v.length),v]);const td=new TextDecoder(),te=new TextEncoder();
 function event(x){session.events.push({at:Date.now(),...x});if(session.events.length>40)session.events.shift();}
 function attachIncoming(sock){if(session.observedSocket===sock)return;session.observedSocket=sock;sock.addEventListener('message',async e=>{try{let b=e.data instanceof ArrayBuffer?new Uint8Array(e.data):ArrayBuffer.isView(e.data)?new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength):e.data instanceof Blob?new Uint8Array(await e.data.arrayBuffer()):null;if(!b)return;const f=parse(b).find(x=>x.n===10&&x.w===2);if(f){const i=parse(f.payload),msg=i.find(x=>x.n===1&&x.w===2);const err=i.find(x=>x.n===2);event({kind:'server-message',message:msg?td.decode(msg.payload).slice(0,180):'',isError:err?.raw?.some(x=>x===1)??false});}}catch(e){session.lastError=String(e).slice(0,120)}});}
 WebSocket.prototype.send=function(data){
  let outbound=data;
  try{
   const u=data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):null;
   if(u){const f=parse(u).find(x=>x.w===2);if(f?.n===2){session.createSeen.add(this);session.armedSockets++;attachIncoming(this);event({kind:'create-room-observed'});}
    if(f?.n===12&&session.createSeen.has(this)&&!session.intercepted){
     const all=parse(f.payload),objId=all.find(x=>x.n===3&&x.w===2),json=all.find(x=>x.n===10&&x.w===2);
     if(objId&&td.decode(objId.payload)==='__level_state__'&&json){
      const state=JSON.parse(td.decode(json.payload)),tokenField=all.find(x=>x.n===2&&x.w===2),token=tokenField?td.decode(tokenField.payload):'';
      if(state.level_index===0&&state.level_count===9&&/^0:\d+$/.test(token)){
       session.intercepted=true;
       event({kind:'worldsync-captured',levelIndex:0,levelCount:9,tokenFormatValid:true});
       if(active){const replacement=field(10,te.encode(JSON.stringify({...state,level_index:9,level_count:10})));
        outbound=concat(parse(u).map(x=>x.n===12?field(12,concat(all.map(y=>y===json?replacement:y.raw))):x.raw));
        session.status='sent-modified-worldsync';event({kind:'modified-worldsync-sent',toIndex:9,toCount:10,tokenUnchanged:true});
       }else{session.status='dry-run-captured';}
      }else{event({kind:'unexpected-level-state',levelIndex:state.level_index,levelCount:state.level_count});}
     }
    }
   }
  }catch(e){session.lastError=String(e).slice(0,160);event({kind:'intercept-error'});}
  return native.call(this,outbound);
 };
 window[sym]=session;
 return {installed:true,active};
}
function readProbe(){const s=window.__hhcWorldSyncProbe;return s?{status:s.status,intercepted:s.intercepted,armedSockets:s.armedSockets,events:s.events,lastError:s.lastError}:null;}
async function main(argv=process.argv.slice(2)){
 const o=opts(argv);fs.mkdirSync(o.out,{recursive:true});const file=path.join(o.out,'worldsync-probe.json');
 const {chromium}=require('playwright-core'),browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith(BASE));
 if(!page)throw Error('Open Holiday Portal in connected Chrome before running');
 const installed=await page.evaluate(inject,{active:o.active});if(!installed.installed)throw Error(installed.reason);
 console.log(o.active?'ONE-SHOT ACTIVE: changes only next new-room WorldSync; sends no completion':'DRY RUN: observes only, sends no modified frames');
 console.log('NOW: Return to lobby and create a NEW PRIVATE room. Do not refresh the tab while this command runs.');
 console.log('The hook must see CreateRoom and the subsequent WorldSync on the same socket.');
 const start=Date.now();let prev=0,snapshot=null;
 while(Date.now()-start<o.seconds*1000){snapshot=await page.evaluate(readProbe);if(snapshot?.intercepted){console.log('Observed:',JSON.stringify(snapshot));break;}
  if(Date.now()-prev>=10000){prev=Date.now();console.log('Waiting:',JSON.stringify({status:snapshot?.status,createRoomSeen:!!snapshot?.armedSockets,lastError:snapshot?.lastError}));}await sleep(400);}
 if(snapshot?.intercepted&&o.active){console.log('Observing server messages for 12 seconds (no additional frames sent by this tool).');await sleep(12000);snapshot=await page.evaluate(readProbe);}
 const report={at:new Date().toISOString(),mode:o.active?'active':'dry-run',status:snapshot?.status||'unknown',intercepted:!!snapshot?.intercepted,observations:snapshot?.events||[],lastError:snapshot?.lastError||null,serverAcceptance:'not-proven-by-this-test'};
 fs.writeFileSync(file,JSON.stringify(report,null,2));console.log('Saved:',file);console.log('Status:',report.status);
 if(o.active)console.log('WorldSync transmission alone does NOT prove server accepted the claimed level.');
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={opts,parse,packetType,rewriteLevelState};

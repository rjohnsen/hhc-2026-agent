#!/usr/bin/env node
'use strict';
/* Holiday Portal 2026 v1.6: instrumented timer latency and browser long tasks. */
const fs = require('node:fs');
const path = require('node:path');
const sleep = ms => new Promise(r => setTimeout(r,ms));
const BASE = 'https://portal.2026.holidayhackchallenge.com/';
function args(argv) {
  const value = (name,def) => { const n=argv.indexOf(name); return n<0?def:argv[n+1]; };
  const level = Number(value('--level',NaN));
  const seconds = Number(value('--seconds',90));
  if (!Number.isInteger(level)||level<1||level>99) throw Error('--level requires an integer in 1..99');
  if (!Number.isInteger(seconds)||seconds<15||seconds>300) throw Error('--seconds requires 15..300');
  const dry = argv.includes('--dry-run'), announce=argv.includes('--send-once'), complete=argv.includes('--complete-once'), fast=argv.includes('--fast-complete'), timed=argv.includes('--timed-complete');
  const delayMs = Number(value('--delay-ms',50));
  if (timed && (!Number.isInteger(delayMs)||delayMs<0||delayMs>1000)) throw Error('--delay-ms requires integer 0..1000 in timed mode');
  if (!timed && argv.includes('--delay-ms')) throw Error('--delay-ms requires --timed-complete');
  if ([dry,announce,complete,fast,timed].filter(Boolean).length!==1) throw Error('Choose exactly one of --dry-run, --send-once, --complete-once, --fast-complete, --timed-complete');
  return {level,index:level-1,seconds,mode:dry?'dry-run':complete?'complete-once':fast?'fast-complete':timed?'timed-complete':'send-once', delayMs:timed?delayMs:null,
    output:path.resolve('runs/portal-level-controller/'+new Date().toISOString().replace(/[:.]/g,'-'))};
}
function varint(n){if(!Number.isSafeInteger(n)||n<0)throw Error('invalid varint');const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b)}while(n);return Uint8Array.from(a)}
function cat(parts){const result=new Uint8Array(parts.reduce((v,x)=>v+x.length,0));let p=0;for(const x of parts){result.set(x,p);p+=x.length}return result}
function field(n,data){return cat([varint(n*8+2),varint(data.length),data])}
function parse(u){let i=0,a=[];function read(){let v=0,m=1;for(let k=0;k<10;k++){if(i>=u.length)throw Error('truncated varint');const x=u[i++];v+=(x&127)*m;if(!(x&128))return v;m*=128}throw Error('invalid varint')}
 while(i<u.length){const at=i,t=read(),n=Math.floor(t/8),w=t&7;let val=null;
  if(!n)throw Error('field zero');if(w===2){const l=read();if(l>1048576||i+l>u.length)throw Error('bad length');val=u.slice(i,i+l);i+=l}
  else if(w===0)val=read();else if(w===5){if(i+4>u.length)throw Error('short fixed32');val=new DataView(u.buffer,u.byteOffset+i,4).getFloat32(0,true);i+=4}
  else if(w===1){i+=8;if(i>u.length)throw Error('short fixed64')}else throw Error('unsupported wire');
  a.push({n,w,val,raw:u.slice(at,i)});if(a.length>150)throw Error('too many fields');
 }return a}
function key(token,index){let k=173;for(const ch of token)k=(k*31+ch.codePointAt(0))%1000003;return k+4099*index}
function decodeSeal(token,index,s){if(s?.m!==1000||!Array.isArray(s.v)||s.v.length!==3||!Number.isFinite(s.r)||!s.v.every(Number.isFinite))throw Error('bad seal');const k=key(token,index);const p={x:(s.v[0]-k)/1000,y:(s.v[1]-k-7919)/1000,z:(s.v[2]-k-15838)/1000,radius:(s.r-k-23757)/1000};if(!Object.values(p).every(Number.isFinite)||p.radius<1||p.radius>100)throw Error('bad exit');return p}
function encodeSeal(token,index,p){const k=key(token,index),r=x=>Math.round(x*1000);return {m:1000,v:[r(p.x)+k,r(p.y)+k+7919,r(p.z)+k+15838],r:r(p.radius)+k+23757}}
function highestFromProgressToken(token){if(typeof token!=='string'||!token.startsWith('hp1.'))return null;const hex=token.split('.')[1];if(!hex||!/^(?:[0-9a-f]{2})+$/i.test(hex)||hex.length>8192)return null;try{const s=Buffer.from(hex,'hex').toString('utf8');const n=JSON.parse(s).highest;return Number.isInteger(n)?n:null}catch{return null}}
function completion(token,index,p){if(!/^\d+:\d+$/.test(token)||!Object.values(p).every(Number.isFinite))throw Error('invalid completion');const f32=(n,x)=>{const a=new Uint8Array(4);new DataView(a.buffer).setFloat32(0,x,true);return cat([varint(n*8+5),a])};return field(16,cat([field(1,new TextEncoder().encode(token)),varint(16),varint(index),f32(3,p.x),f32(4,p.y),f32(5,p.z)]))}
function rewrite(u,index,{mutate=true}={}){const outer=parse(u),w=outer.find(x=>x.n===12&&x.w===2);if(!w)return {status:'other'};const inner=parse(w.val),get=n=>inner.find(x=>x.n===n&&x.w===2),name=get(3),tok=get(2),payload=get(10),td=new TextDecoder();if(!name||!tok||!payload||td.decode(name.val)!=='__level_state__')return {status:'other'};
 const state=JSON.parse(td.decode(payload.val)),t=td.decode(tok.val);if(state.level_index!==0||state.level_count!==9||!/^0:\d+$/.test(t))return {status:'unexpected',index:state.level_index};const highest=highestFromProgressToken(state.progress_token);if(index>=9 && (highest===null||highest<index-1))return {status:'progress-insufficient',highest,required:index-1};const pos=decodeSeal(t,0,state.seal),newToken=t.replace(/^0:/,`${index}:`);if(!mutate)return {status:'ready',highest,pos,toIndex:index};const newState={...state,level_index:index,level_count:Math.max(9,index+1),seal:encodeSeal(newToken,index,pos)};const te=new TextEncoder();const rebuilt=cat(inner.map(x=>x===tok?field(2,te.encode(newToken)):x===payload?field(10,te.encode(JSON.stringify(newState))):x.raw));return {status:'modified',highest,pos,toIndex:index,newToken,bytes:cat(outer.map(x=>x===w?field(12,rebuilt):x.raw))}}

// This function is serialized into the page's MAIN JS world by Playwright.
// All helpers are intentionally local: a reload has no dependency on Node globals.
function pageInstall(config) {
 const LEGACY=['__hhcWorldSyncProbe','__hhcProgressionSolver','__hhcConsistentLevel10','__hhcConsistentLevel11'];
 if(window.__hhcLevelController?.installed){const old=window.__hhcLevelController;return old.runId===config.runId?{ok:true,reused:true}:{ok:false,reason:'stale-controller',previousIndex:old.index,previousMode:old.mode};}
 const found=LEGACY.filter(x=>window[x]?.installed);
 if(found.length)return {ok:false,reason:'legacy-hooks',found};
 // The preexisting wrapper may have survived in a non-enumerable namespace. Do not stack wrappers.
 if(window.WebSocket.prototype.send.name!=='send' && !window.WebSocket.prototype.send.toString().includes('[native code]'))return {ok:false,reason:'non-native-websocket-send'};
 const native=WebSocket.prototype.send,td=new TextDecoder(),te=new TextEncoder();
 // Session-scoped, same-origin token bridge. Never exported to Node reports.
 const BRIDGE_KEY='__hhcPortalProgressBridgeV1', BRIDGE_TTL=30*60*1000;
 function highest(t){if(typeof t!=='string'||!t.startsWith('hp1.'))return null;const h=t.split('.')[1];if(!h||!/^(?:[0-9a-fA-F]{2})+$/.test(h)||h.length>8192)return null;try{let s='';for(let i=0;i<h.length;i+=2)s+=String.fromCharCode(parseInt(h.slice(i,i+2),16));const n=JSON.parse(s).highest;return Number.isInteger(n)?n:null}catch{return null}}
 function readBridge(){try{const v=JSON.parse(window.sessionStorage.getItem(BRIDGE_KEY)||'null');if(!v||!Number.isInteger(v.at)||Date.now()-v.at>BRIDGE_TTL||v.at>Date.now()+60000||highest(v.token)!==v.highest){window.sessionStorage.removeItem(BRIDGE_KEY);return null}return v}catch{return null}}
 function writeBridge(token){try{const n=highest(token);if(n===null)return false;const prior=readBridge();if(prior&&prior.highest>n)return false;window.sessionStorage.setItem(BRIDGE_KEY,JSON.stringify({token,highest:n,at:Date.now()}));return true}catch{return false}}

 const obj={installed:true,runId:config.runId,mode:config.mode,index:config.index,phase:'armed',events:[],roomSocket:null,socket:null,token:null,position:null,highest:null,reply:null,serverError:null,error:null,completionSent:false,createdAt:Date.now(),modifiedAt:null,completionAt:null,fastDelayMs:null,requestedDelayMs:config.delayMs??null,progressSource:null,issuedHighest:null,bridgedHighest:null};
 const record=(kind,extra={})=>{obj.events.push({at:Date.now(),monoMs:Math.round(performance.now()*1000)/1000,kind,...extra});if(obj.events.length>55)obj.events.shift()};
 // Observer must be installed before gameplay. Keep only timing metadata, never URLs or tokens.
 obj.longTasks=[];obj.longTaskSupport='unavailable';
 try{
  if(typeof PerformanceObserver==='function' && PerformanceObserver.supportedEntryTypes?.includes('longtask')){
   obj.longTaskSupport='supported';
   const observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
     obj.longTasks.push({startMs:Math.round(entry.startTime*1000)/1000,durationMs:Math.round(entry.duration*1000)/1000});
     if(obj.longTasks.length>50)obj.longTasks.shift();
    }
   });observer.observe({type:'longtask',buffered:true});obj.longTaskObserver=observer;
  }
 }catch(e){obj.longTaskSupport='observer-error:'+String(e).slice(0,100)}
 const visibility=()=>({visibility:typeof document!=='undefined'?document.visibilityState:'unavailable',focused:typeof document!=='undefined'&&typeof document.hasFocus==='function'?document.hasFocus():null});
 function vi(n){const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b)}while(n);return Uint8Array.from(a)}
 function join(arr){const o=new Uint8Array(arr.reduce((v,x)=>v+x.length,0));let k=0;for(const x of arr){o.set(x,k);k+=x.length}return o}
 const f=(n,u)=>join([vi(n*8+2),vi(u.length),u]);
 function read(u){let i=0,a=[];function v(){let n=0,m=1;for(let k=0;k<10;k++){if(i>=u.length)throw Error('truncated');const x=u[i++];n+=(x&127)*m;if(!(x&128))return n;m*=128}throw Error('long varint')}
  while(i<u.length){const st=i,t=v(),n=Math.floor(t/8),w=t&7;let val=null;if(n===0)throw Error('field zero');if(w===2){const l=v();if(l>1048576||i+l>u.length)throw Error('bad length');val=u.slice(i,i+l);i+=l}else if(w===0)val=v();else if(w===5){if(i+4>u.length)throw Error('short float');val=new DataView(u.buffer,u.byteOffset+i,4).getFloat32(0,true);i+=4}else if(w===1){i+=8;if(i>u.length)throw Error('short 64')}else throw Error('wire');a.push({n,w,val,raw:u.slice(st,i)});if(a.length>150)throw Error('too many fields')}
  return a;
 }
 function kfor(token,index){let k=173;for(const c of token)k=(k*31+c.codePointAt(0))%1000003;return k+index*4099}
 function getExit(token,index,s){if(s?.m!==1000||!Array.isArray(s.v)||s.v.length!==3)throw Error('invalid seal');const k=kfor(token,index),p={x:(s.v[0]-k)/1000,y:(s.v[1]-k-7919)/1000,z:(s.v[2]-k-15838)/1000,radius:(s.r-k-23757)/1000};if(!Object.values(p).every(Number.isFinite)||p.radius<1||p.radius>100)throw Error('invalid exit');return p}
 function sealFor(token,index,p){const k=kfor(token,index),r=n=>Math.round(n*1000);return {m:1000,v:[r(p.x)+k,r(p.y)+k+7919,r(p.z)+k+15838],r:r(p.radius)+k+23757}}
 // Fast path: encode the completion packet entirely inside the browser main world.
 // Do not use Playwright/Node round trips. Must be called only after the
 // modified WorldSync has been handed to the native WebSocket sender.
 function fastFrame(token,index,p){
  if(!/^\d+:\d+$/.test(token)||![p.x,p.y,p.z].every(Number.isFinite))throw Error('invalid fast completion');
  const f32=(n,x)=>{const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,x,true);return join([vi(n*8+5),b])};
  return f(16,join([f(1,te.encode(token)),vi(16),vi(index),f32(3,p.x),f32(4,p.y),f32(5,p.z)]));
 }


 async function onMessage(event){try{
  let u=event.data instanceof ArrayBuffer?new Uint8Array(event.data):ArrayBuffer.isView(event.data)?new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength):event.data instanceof Blob?new Uint8Array(await event.data.arrayBuffer()):null;
  if(!u)return;const packets=read(u);const created=packets.find(x=>x.n===3&&x.w===2);if(created){const a=read(created.val),id=a.find(x=>x.n===2&&x.w===2)?.val;if(id instanceof Uint8Array)obj.playerId=td.decode(id)}const response=packets.find(x=>x.n===17&&x.w===2);if(response){const a=read(response.val),g=n=>a.find(x=>x.n===n),m=g(5)?.val,txt=m instanceof Uint8Array?td.decode(m):'';obj.reply={accepted:!!g(1)?.val,levelIndex:g(2)?.val??0,nextLevelIndex:g(3)?.val??null,finalComplete:!!g(4)?.val,progressTokenIssued:txt.startsWith('progress_token:'),message:txt.startsWith('progress_token:')?'progress_token:[REDACTED]':txt.slice(0,180)};
   if(obj.reply.accepted&&obj.reply.levelIndex===obj.index&&txt.startsWith('progress_token:')){
     const issued=txt.slice('progress_token:'.length).trim();const n=highest(issued);
     if(n!==null&&n>=obj.index&&writeBridge(issued)){obj.issuedHighest=n;record('progress-bridge-saved',{highest:n,storage:'sessionStorage'})}
     else record('progress-bridge-not-saved',{reason:n===null?'invalid-format':n<obj.index?'unexpected-highest':'storage-or-older-token'});
   }
   record('server-completion-result',{accepted:obj.reply.accepted,levelIndex:obj.reply.levelIndex});}
  const err=packets.find(x=>x.n===10&&x.w===2);if(err){const a=read(err.val),m=a.find(x=>x.n===1&&x.w===2);if(m){const msg=td.decode(m.val).slice(0,180);record('server-message',{message:msg});if(/locked|invalid|mismatch|denied|error/i.test(msg))obj.serverError=msg}}
 }catch(e){record('receive-parse-error',{message:String(e).slice(0,120)})}}
 WebSocket.prototype.send=function(data){let outbound=data;try{
  const u=data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):null;
  if(!u||obj.phase!=='armed')return native.call(this,outbound);
  const packets=read(u);if(packets.some(x=>x.n===2&&x.w===2)){
   if(obj.roomSocket&&obj.roomSocket!==this){obj.phase='error';obj.error='second CreateRoom before capture';record('ambiguous-room');return native.call(this,outbound)}
   obj.roomSocket=this;if(!obj.listenerAttached){this.addEventListener('message',onMessage);obj.listenerAttached=true}record('create-room');return native.call(this,outbound);
  }
  const w=packets.find(x=>x.n===12&&x.w===2);
  if(w&&this===obj.roomSocket){const inner=read(w.val),g=n=>inner.find(x=>x.n===n&&x.w===2),name=g(3),tok=g(2),json=g(10);
   if(name&&tok&&json&&td.decode(name.val)==='__level_state__'){
    const state=JSON.parse(td.decode(json.val)),token=td.decode(tok.val);
    if(state.level_index!==0||state.level_count!==9||!/^0:\d+$/.test(token)){
      obj.error='Unexpected base level metadata';obj.phase='error';record('invalid-base-level',{index:state.level_index,count:state.level_count});return native.call(this,outbound);
    }
    const fromGame=highest(state.progress_token),bridge=readBridge();
    const fromBridge=bridge?.highest??null;
    const useBridge=fromBridge!==null&&(fromGame===null||fromBridge>fromGame);
    const progress=useBridge?fromBridge:fromGame,need=obj.index-1;
    obj.progressSource=useBridge?'bridge':'game';obj.bridgedHighest=fromBridge;

    if(obj.index>=9&&(progress===null||progress<need)){
      obj.error=`Progress proof insufficient: highest=${progress} required=${need}`;obj.phase='error';record('insufficient-progress',{highest:progress,required:need});return native.call(this,outbound);
    }
    const originalExit=getExit(token,0,state.seal),newToken=token.replace(/^0:/,`${obj.index}:`);
    obj.socket=this;obj.token=newToken;obj.position=originalExit;obj.highest=progress;
    record('level-state-captured',{sourceLevel:0,highest:progress,progressSource:obj.progressSource,targetIndex:obj.index});
    if(obj.mode!=='dry-run'){
      const newState={...state,level_index:obj.index,level_count:Math.max(9,obj.index+1),seal:sealFor(newToken,obj.index,originalExit),progress_token:useBridge?bridge.token:state.progress_token};
      const nextInner=join(inner.map(x=>x===tok?f(2,te.encode(newToken)):x===json?f(10,te.encode(JSON.stringify(newState))):x.raw));outbound=join(packets.map(x=>x===w?f(12,nextInner):x.raw));
      obj.phase='announced';obj.modifiedAt=Date.now();obj.modifiedMonoAt=performance.now();record('modified-worldsync-sent',{index:obj.index,count:Math.max(9,obj.index+1),tokenUpdated:true,sealUpdated:true});
    }else{obj.phase='captured';record('dry-run-captured')}
   }
  }
 }catch(e){obj.error=String(e).slice(0,180);obj.phase='error';record('hook-error',{message:obj.error})}
 // Preserve packet ordering on the same socket. At zero delay, hand both frames
 // to the worker in one message so no main/worker queue hop separates them.
 let sent;
 if(obj.mode==='worker-complete'&&obj.phase==='announced'&&!obj.completionSent&&obj.requestedDelayMs===0&&this===obj.roomSocket&&typeof this.__primeAndComplete==='function'){
  obj.completionSent=true;
  const frame=fastFrame(obj.token,obj.index,obj.position);
  this.__primeAndComplete(outbound,frame,20);
  record('worker-primed-worldsync-completion',{requestedDelayMs:0,primeMs:20,bytes:frame.length});
 }else sent=native.call(this,outbound);
 if((obj.mode==='fast-complete'||obj.mode==='timed-complete'||obj.mode==='worker-complete')&&obj.phase==='announced'&&!obj.completionSent&&this===obj.roomSocket){
  obj.completionSent=true; // Reserve the sole request before any asynchronous delay.
  const socket=this, expectedToken=obj.token, expectedIndex=obj.index;
  const scheduledAt=performance.now();
  record('completion-timer-scheduled',{requestedDelayMs:obj.requestedDelayMs,...visibility()});
  const transmit=()=>{
   const callbackAt=performance.now();
   record('completion-timer-fired',{requestedDelayMs:obj.requestedDelayMs,elapsedMs:Math.round((callbackAt-scheduledAt)*1000)/1000,lateByMs:obj.requestedDelayMs===null?null:Math.round((callbackAt-scheduledAt-obj.requestedDelayMs)*1000)/1000,...visibility()});
   try{
    if(obj.phase!=='announced'||obj.reply||obj.serverError||obj.error)throw Error('state changed before completion');
    if(obj.roomSocket!==socket||socket.readyState!==WebSocket.OPEN)throw Error('socket closed or room changed');
    if(obj.token!==expectedToken||obj.index!==expectedIndex)throw Error('level token changed');
    const bytes=fastFrame(expectedToken,expectedIndex,obj.position);
    if(bytes.length>256)throw Error('unexpected completion packet size');
    obj.completionAt=Date.now();obj.fastDelayMs=Math.round((performance.now()-obj.modifiedMonoAt)*1000)/1000;
    native.call(socket,bytes);
    record(obj.mode==='timed-complete'?'timed-completion-sent':'fast-completion-sent',{index:obj.index,delayMs:obj.fastDelayMs,requestedDelayMs:obj.requestedDelayMs,bytes:bytes.length});
   }catch(e){obj.error=String(e).slice(0,180);obj.phase='error';record('completion-send-failed',{message:obj.error})}
  };
  if(obj.mode==='worker-complete'){
   try {
    if(typeof socket.__scheduleCompletion!=='function')throw Error('Worker-owned transport not active');
    const frame=fastFrame(expectedToken,expectedIndex,obj.position);
    socket.__scheduleCompletion(frame,obj.requestedDelayMs);
    record('worker-completion-scheduled',{requestedDelayMs:obj.requestedDelayMs,bytes:frame.length});
   }catch(e){obj.error=String(e).slice(0,180);obj.phase='error';record('completion-send-failed',{message:obj.error})}
  }else if(obj.mode==='timed-complete'){
   // Diagnostic only: a dedicated worker can time independently, but it cannot
   // call the game's WebSocket.send(). Returning its signal to the page is
   // still subject to main-thread congestion. Do not claim this speeds up sends.
   try {
    const source='self.onmessage=e=>{const t=performance.now();setTimeout(()=>self.postMessage({elapsedMs:performance.now()-t}),e.data.delayMs)}';
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const worker=new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage=e=>{
     record('worker-timer-delivered',{workerElapsedMs:Math.round(e.data.elapsedMs*1000)/1000,mainElapsedMs:Math.round((performance.now()-scheduledAt)*1000)/1000});
     worker.terminate();
    };
    worker.onerror=e=>{record('worker-timer-error',{message:String(e.message||'worker failed').slice(0,120)});worker.terminate()};
    worker.postMessage({delayMs:obj.requestedDelayMs});
   }catch(e){record('worker-timer-unavailable',{message:String(e).slice(0,120)})}
   setTimeout(transmit,obj.requestedDelayMs);
  }else transmit();
 }
 return sent;
 };
 window.__hhcLevelController=obj;
 return {ok:true,installed:true};
}
function pageSnapshot(){const s=window.__hhcLevelController;if(!s)return null;return {installed:true,runId:s.runId,mode:s.mode,index:s.index,phase:s.phase,events:s.events.slice(-30),reply:s.reply,serverError:s.serverError,error:s.error,connectionOpen:s.socket?.readyState===WebSocket.OPEN,roomSocketOpen:s.roomSocket?.readyState===WebSocket.OPEN,highest:s.highest,progressSource:s.progressSource,bridgedHighest:s.bridgedHighest,issuedHighest:s.issuedHighest,position:s.position,completionSent:s.completionSent,completionAt:s.completionAt,fastDelayMs:s.fastDelayMs,requestedDelayMs:s.requestedDelayMs,hasToken:!!s.token,modifiedAt:s.modifiedAt,longTasks:s.longTasks?.slice(-50)??[],longTaskSupport:s.longTaskSupport??'unknown'};}
function pageComplete(frameBase64){const s=window.__hhcLevelController;if(!s||s.phase!=='announced'||s.completionSent||s.serverError||s.reply||s.socket?.readyState!==WebSocket.OPEN)return {sent:false,reason:'not-eligible'};
 const raw=Uint8Array.from(atob(frameBase64),x=>x.charCodeAt(0));if(raw.length>256||raw[0]!==0x82||raw[1]!==0x01)return {sent:false,reason:'bad-frame'};
 const t=new TextEncoder().encode(s.token);let present=false;for(let i=0;i<=raw.length-t.length;i++)if(t.every((x,j)=>raw[i+j]===x)){present=true;break}if(!present)return {sent:false,reason:'token-mismatch'};
 s.completionSent=true;s.events.push({kind:'completion-request-sent',at:Date.now(),index:s.index});try{s.socket.send(raw);return {sent:true}}catch(e){s.error=String(e).slice(0,120);return {sent:false,reason:s.error}}
}
function timerDiagnostics(events,longTasks=[],longTaskSupport='unknown') {
 const scheduled=events.find(e=>e.kind==='completion-timer-scheduled');
 const fired=events.find(e=>e.kind==='completion-timer-fired');
 const sent=events.find(e=>e.kind==='timed-completion-sent');
 const start=scheduled?.monoMs??null,end=fired?.monoMs??null;
 const overlapping=Number.isFinite(start)&&Number.isFinite(end)?longTasks.filter(x=>Number.isFinite(x.startMs)&&Number.isFinite(x.durationMs)&&x.startMs<end&&x.startMs+x.durationMs>start).map(x=>({startMs:x.startMs,durationMs:x.durationMs,overlapMs:Math.round((Math.min(end,x.startMs+x.durationMs)-Math.max(start,x.startMs))*1000)/1000})):[];
 const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)*1000)/1000:null;
 return {requestedDelayMs:scheduled?.requestedDelayMs??null,scheduledMonoMs:start,callbackMonoMs:end,callbackDelayMs:delta(start,end),callbackLateByMs:scheduled&&Number.isFinite(end)?Math.round((end-start-scheduled.requestedDelayMs)*1000)/1000:null,callbackToSendMs:delta(end,sent?.monoMs),atSchedule:{visibility:scheduled?.visibility??null,focused:scheduled?.focused??null},atCallback:{visibility:fired?.visibility??null,focused:fired?.focused??null},longTaskSupport,overlappingLongTasks:overlapping,notes:'LongTask API reports main-thread tasks >= 50 ms when supported. A missing entry does not exclude other scheduling delays.'};
}
function timingSummary(events) {
 const markers={room:'create-room',worldSync:'modified-worldsync-sent',completion:'timed-completion-sent',response:'server-completion-result'};
 const times={};
 for(const [key,kind] of Object.entries(markers)) {
  const evt=events.find(e=>e.kind===kind || (key==='completion' && (e.kind==='fast-completion-sent'||e.kind==='completion-request-sent')));
  times[key]=evt&&Number.isFinite(evt.monoMs)?evt.monoMs:null;
 }
 const duration=(from,to)=>Number.isFinite(times[from])&&Number.isFinite(times[to])
  ?Math.round((times[to]-times[from])*1000)/1000:null;
 return {
  clock:'browser performance.now (monotonic, milliseconds)',
  timestampsMonoMs:times,
  durationsMs:{roomToWorldSync:duration('room','worldSync'),worldSyncToCompletion:duration('worldSync','completion'),completionToResponse:duration('completion','response'),roomToResponse:duration('room','response')},
  interpretation:'Client-observed timings only. Server clock, authoritative scoreboard timer start and leaderboard recording cannot be inferred.'
 };
}
function navError(e){return /Execution context was destroyed|Cannot find context with specified id|Frame was detached/i.test(String(e?.message||e))}
async function safeEvaluate(page,func,arg){try{return await page.evaluate(func,arg)}catch(e){if(navError(e))return {navigation:true};throw e}}
async function run(argv=process.argv.slice(2)){
 const opt=args(argv);const runId=require('node:crypto').randomUUID();fs.mkdirSync(opt.output,{recursive:true});const reportPath=path.join(opt.output,'controller.json');
 const {chromium}=require('playwright-core');const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 const tabs=browser.contexts().flatMap(c=>c.pages()).filter(p=>p.url().startsWith(BASE));if(tabs.length!==1)throw Error(`Expected exactly one existing Portal tab; found ${tabs.length}`);const page=tabs[0];
 // Future navigations are instrumented before Godot's JS opens its WebSocket.
 await page.addInitScript(pageInstall,{index:opt.index,mode:opt.mode,delayMs:opt.delayMs,runId});
 let setup=await safeEvaluate(page,pageInstall,{index:opt.index,mode:opt.mode,delayMs:opt.delayMs,runId});
 if(setup?.reason==='legacy-hooks'||setup?.reason==='non-native-websocket-send'||setup?.reason==='stale-controller'){
   console.log('Existing WebSocket hook cannot be reused:',JSON.stringify(setup));
   console.log('IMPORTANT: Keep this controller running; refresh ONLY the Portal tab ONCE, then create a NEW PRIVATE room. Browser login/storage remains intact.');
 }else if(setup?.ok)console.log('Single WebSocket hook armed. NOW create a NEW PRIVATE room (do not run another probe).');
 else console.log('Waiting for Portal page navigation...');
 console.log('Mode:',opt.mode,'Scoreboard level:',opt.level,'(index:',opt.index,'). One room, no retries.');
 let state=null,lastLog=0,phase=null;const until=Date.now()+opt.seconds*1000;
 while(Date.now()<until){const s=await safeEvaluate(page,pageSnapshot);if(s?.navigation){state={status:'navigation'};await sleep(250);continue}state=s;
  if(state?.runId!==runId||state.index!==opt.index||state.mode!==opt.mode){state=null;await sleep(250);continue;}
  if(state&&(state.phase==='captured'||state.phase==='announced'||state.phase==='error'))break;
  if(Date.now()-lastLog>10000){lastLog=Date.now();console.log('Waiting:',JSON.stringify({phase:state?.phase??'no-hook',events:state?.events?.length??0,legacy:!!(setup?.reason),socketOpen:state?.roomSocketOpen??null}))}
  await sleep(250)
 }
 if(state?.phase==='announced'&&(opt.mode==='fast-complete'||opt.mode==='timed-complete')){
  const untilReply=Date.now()+12000;while(Date.now()<untilReply){state=await safeEvaluate(page,pageSnapshot);if(state?.reply||state?.serverError||state?.error||state?.connectionOpen===false)break;await sleep(50)}
 }
 if(state?.phase==='announced'&&(opt.mode==='complete-once'||opt.mode==='send-once')){
  // Passive interval gives the server time to reject the advertised level.
  const precheckUntil=Date.now()+2500;
  while(Date.now()<precheckUntil){await sleep(200);state=await safeEvaluate(page,pageSnapshot);if(state?.serverError||state?.error||!state?.connectionOpen)break}
  if(opt.mode==='complete-once'&&state?.phase==='announced'&&!state?.serverError&&!state?.error&&state?.connectionOpen){
    const tok=await safeEvaluate(page,()=>window.__hhcLevelController?.token);
    if(typeof tok==='string'&&state.position){const frame=completion(tok,opt.index,state.position);const result=await safeEvaluate(page,pageComplete,Buffer.from(frame).toString('base64'));console.log('Completion send:',JSON.stringify(result));if(result?.sent){const untilReply=Date.now()+12000;while(Date.now()<untilReply){state=await safeEvaluate(page,pageSnapshot);if(state?.reply||state?.serverError||state?.error||state?.connectionOpen===false)break;await sleep(200)}}}
  }
 }
 const current=await safeEvaluate(page,pageSnapshot);if(current&&!current.navigation&&current.runId===runId&&current.index===opt.index&&current.mode===opt.mode)state=current;
 const status=state?.reply?(state.reply.accepted?'server-accepted':'server-rejected'):state?.serverError?'server-error':state?.error?'local-error':state?.phase==='captured'?'ready-dry-run':state?.phase==='announced'?'announced-unconfirmed':state?.navigation?'navigation':'not-captured';
 const playerIdHash=state?.playerId?require('node:crypto').createHash('sha256').update(state.playerId).digest('hex').slice(0,8):null;
 const report={at:new Date().toISOString(),level:opt.level,index:opt.index,mode:opt.mode,status,playerIdHash,events:state?.events??[],response:state?.reply??null,serverError:state?.serverError??null,error:state?.error??null,highest:state?.highest??null,progressSource:state?.progressSource??null,bridgedHighest:state?.bridgedHighest??null,issuedHighest:state?.issuedHighest??null,fastDelayMs:state?.fastDelayMs??null,requestedDelayMs:opt.delayMs,completionSent:state?.completionSent??false,connectionOpen:state?.connectionOpen??false,timing:timingSummary(state?.events??[]),timerDiagnostics:timerDiagnostics(state?.events??[],state?.longTasks??[],state?.longTaskSupport??'unknown')};
 fs.writeFileSync(reportPath,JSON.stringify(report,null,2));console.log('Status:',status,'Server:',JSON.stringify(report.response),'Error:',report.serverError??report.error??'none');console.log('Timing (client ms):',JSON.stringify(report.timing.durationsMs));console.log('Timer diagnostics:',JSON.stringify(report.timerDiagnostics));console.log('Saved:',reportPath);
 if(status==='local-error'||status==='not-captured')process.exitCode=2;
}
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={args,varint,cat,field,parse,key,decodeSeal,encodeSeal,highestFromProgressToken,completion,rewrite,navError,pageInstall,pageSnapshot,pageComplete,timingSummary,timerDiagnostics};

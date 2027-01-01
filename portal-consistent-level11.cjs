#!/usr/bin/env node
'use strict';
// HHC 2026 / Holiday Portal, controlled one-room protocol research.
// Intercepts the next NEW private-room level announcement. Optionally sends
// one completion after observing server messages. No enumeration or retries.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const BASE='https://portal.2026.holidayhackchallenge.com/';
const sleep=t=>new Promise(r=>setTimeout(r,t));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,12);
function options(argv){
 const i=argv.indexOf('--seconds'), seconds=i<0?90:Number(argv[i+1]);
 if(!Number.isInteger(seconds)||seconds<15||seconds>300)throw Error('--seconds must be 15..300');
 return {seconds,active:argv.includes('--send-once'),completion:argv.includes('--complete-once'),out:path.resolve('runs/portal-consistent-level11/'+new Date().toISOString().replace(/[:.]/g,'-'))};
}
function varint(n){if(!Number.isSafeInteger(n)||n<0)throw Error('invalid varint');const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b)}while(n);return Uint8Array.from(a)}
function concat(a){const r=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;for(const x of a){r.set(x,p);p+=x.length;}return r}
function field(n,data){return concat([varint(8*n+2),varint(data.length),data])}
function parse(u){let i=0, out=[];function vi(){let x=0,m=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('truncated varint');const b=u[i++];x+=(b&127)*m;if(!(b&128))return x;m*=128}throw Error('overlong varint')}
 while(i<u.length){const from=i,t=vi(),n=Math.floor(t/8),w=t&7;let val=null;
 if(!n)throw Error('field zero');if(w===2){const len=vi();if(len>1e6||i+len>u.length)throw Error('bad length');val=u.slice(i,i+len);i+=len;}else if(w===0)val=vi();else if(w===5){if(i+4>u.length)throw Error('short float');val=new DataView(u.buffer,u.byteOffset+i,4).getFloat32(0,true);i+=4;}else if(w===1){i+=8;if(i>u.length)throw Error('short fixed64')}else throw Error('bad wire');out.push({n,w,val,raw:u.slice(from,i)});if(out.length>150)throw Error('too many fields')}
 return out;}
function keyFor(token,index){let k=173;for(const c of token)k=(k*31+c.codePointAt(0))%1000003;return k+index*4099;}
function decodeSeal(token,index,seal){if(!seal||seal.m!==1000||!Array.isArray(seal.v)||seal.v.length!==3||!Number.isFinite(seal.r)||!seal.v.every(Number.isFinite))throw Error('bad seal');const k=keyFor(token,index);const p={x:(seal.v[0]-k)/seal.m,y:(seal.v[1]-k-7919)/seal.m,z:(seal.v[2]-k-15838)/seal.m,radius:(seal.r-k-23757)/seal.m};if(!Object.values(p).every(Number.isFinite)||p.radius<1||p.radius>100)throw Error('invalid exit');return p;}
function encodeSeal(token,index,p){const k=keyFor(token,index);const rnd=x=>Math.round(x*1000);return {m:1000,v:[rnd(p.x)+k,rnd(p.y)+k+7919,rnd(p.z)+k+15838],r:rnd(p.radius)+k+23757};}
function rewrite(u,{active=true}={}){const outer=parse(u),ws=outer.find(x=>x.n===12&&x.w===2);if(!ws)return {status:'other'};const inner=parse(ws.val),get=n=>inner.find(x=>x.n===n&&x.w===2),name=get(3),payload=get(10),tokenField=get(2);const txt=new TextDecoder();if(!name||txt.decode(name.val)!=='__level_state__'||!payload||!tokenField)return {status:'other'};
 const state=JSON.parse(txt.decode(payload.val)),token=txt.decode(tokenField.val);if(state.level_index!==0||state.level_count!==9||!/^0:\d+$/.test(token))return {status:'unexpected',level:state.level_index};const exit=decodeSeal(token,0,state.seal);const newToken=token.replace(/^0:/,'10:');const newSeal=encodeSeal(newToken,10,exit);const result={status:'ready',exit,fromIndex:0,toIndex:10,oldSeal:state.seal,newSeal,progressTokenPresent:typeof state.progress_token==='string'&&state.progress_token.length>0};if(!active)return result;
 const newState={...state,level_index:10,level_count:11,seal:newSeal};const te=new TextEncoder();const rebuiltInner=concat(inner.map(x=>x===tokenField?field(2,te.encode(newToken)):x===payload?field(10,te.encode(JSON.stringify(newState))):x.raw));const rebuilt=concat(outer.map(x=>x===ws?field(12,rebuiltInner):x.raw));return {...result,status:'modified',bytes:rebuilt,newToken};}
function completion(token,p){if(!/^10:\d+$/.test(token)||!Object.values(p).every(Number.isFinite))throw Error('bad completion');const te=new TextEncoder(),t=te.encode(token),v=n=>varint(n),f=(n,x)=>{const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,x,true);return concat([v(n*8+5),b]);};const data=concat([field(1,t),v(16),v(10),f(3,p.x),f(4,p.y),f(5,p.z)]);return field(16,data);}
function installInPage({active,allowStandalone=false}){
 if(window.__hhcConsistentLevel11?.installed)return {ok:false,reason:'already installed; do not double-wrap'};
 const old=window.__hhcWorldSyncProbe;
 if(!old?.installed&&!allowStandalone)return {ok:false,reason:'original WorldSync hook missing; set it up before this probe'};
 if(old?.observedSocket?.readyState===WebSocket.OPEN||old?.observedSocket?.readyState===WebSocket.CONNECTING)return {ok:false,reason:'old room is still open; return to lobby before arming'};
 const native=WebSocket.prototype.send;const obj={installed:true,active,armed:true,createSocket:null,socket:null,intercepted:false,events:[],error:null,at:Date.now(),reply:null,completionSent:false,originalNative:native};
 const events=(e)=>{obj.events.push({at:Date.now(),...e});if(obj.events.length>25)obj.events.shift()};
 const td=new TextDecoder();
 function parse(u){let i=0, a=[];const vi=()=>{let n=0,m=1;for(let j=0;j<10;j++){if(i>=u.length)throw Error('truncated varint');const b=u[i++];n+=(b&127)*m;if(!(b&128))return n;m*=128}throw Error('invalid varint')};while(i<u.length){const start=i,t=vi(),n=Math.floor(t/8),w=t&7;let val=null;if(w===2){const len=vi();if(len>1e6||i+len>u.length)throw Error('bad length');val=u.slice(i,i+len);i+=len;}else if(w===0)val=vi();else if(w===5){i+=4;if(i>u.length)throw Error('bad float')}else if(w===1){i+=8;if(i>u.length)throw Error('bad 64')}else throw Error('bad wire');a.push({n,w,val,raw:u.slice(start,i)});}return a}
 function vi(n){const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b)}while(n);return Uint8Array.from(a)}
 function cat(a){const b=new Uint8Array(a.reduce((x,y)=>x+y.length,0));let i=0;for(const x of a){b.set(x,i);i+=x.length}return b}
 function f(n,data){return cat([vi(8*n+2),vi(data.length),data])}
 function key(token,i){let k=173;for(const c of token)k=(k*31+c.codePointAt(0))%1000003;return k+i*4099}
 function readSeal(token,idx,s){if(s.m!==1000||!Array.isArray(s.v)||s.v.length!==3)throw Error('seal mismatch');const k=key(token,idx);const p={x:(s.v[0]-k)/1000,y:(s.v[1]-k-7919)/1000,z:(s.v[2]-k-15838)/1000,radius:(s.r-k-23757)/1000};if(!Object.values(p).every(Number.isFinite)||p.radius<1||p.radius>100)throw Error('invalid seal values');return p}
 function writeSeal(token,idx,p){const k=key(token,idx),r=n=>Math.round(n*1000);return {m:1000,v:[r(p.x)+k,r(p.y)+k+7919,r(p.z)+k+15838],r:r(p.radius)+k+23757}}
 WebSocket.prototype.send=function(data){let outbound=data;try{
  const u=data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):null;
  if(u&&obj.armed){const fields=parse(u),first=fields.find(x=>x.w===2);if(first?.n===2){obj.createSocket=this;events({type:'create-room'});}
   const w=fields.find(x=>x.n===12&&x.w===2);if(w&&this===obj.createSocket&&!obj.intercepted){const inner=parse(w.val),get=n=>inner.find(x=>x.n===n&&x.w===2),name=get(3),json=get(10),tokenEntry=get(2);
    if(name&&json&&tokenEntry&&td.decode(name.val)==='__level_state__'){
     const state=JSON.parse(td.decode(json.val)),token=td.decode(tokenEntry.val);
     if(state.level_index===0&&state.level_count===9&&/^0:\d+$/.test(token)){
      const pt=state.progress_token;
      let highest=-1;
      if(typeof pt==='string'&&pt.startsWith('hp1.')){
       try{const hex=pt.split('.')[1];if(/^(?:[0-9a-fA-F]{2})+$/.test(hex)){let str='';for(let j=0;j<hex.length;j+=2)str+=String.fromCharCode(parseInt(hex.slice(j,j+2),16));highest=Number(JSON.parse(str).highest??-1)}}catch(_e){}
      }
      if(!Number.isInteger(highest)||highest<9){events({type:'progress-proof-insufficient',highest});obj.error='Progress token does not demonstrate completed level 10';obj.armed=false;return native.call(this,outbound)}
      obj.progressHighest=highest;
      const exit=readSeal(token,0,state.seal);obj.intercepted=true;obj.socket=this;obj.exit=exit;obj.token=token.replace(/^0:/,'10:');obj.progressTokenPresent=!!state.progress_token;events({type:'level-state-captured',index:0,progressTokenPresent:obj.progressTokenPresent});
      this.addEventListener('message',async e=>{try{const x=e.data instanceof ArrayBuffer?new Uint8Array(e.data):ArrayBuffer.isView(e.data)?new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength):e.data instanceof Blob?new Uint8Array(await e.data.arrayBuffer()):null;if(!x)return;const outer=parse(x);let sr=outer.find(z=>z.n===10&&z.w===2);if(sr){const a=parse(sr.val),msg=a.find(z=>z.n===1&&z.w===2);if(msg){const m=td.decode(msg.val).slice(0,200);events({type:'server-message',message:m});if(/locked|invalid|mismatch|denied|error/i.test(m))obj.serverError=m;}}
       let cr=outer.find(z=>z.n===17&&z.w===2);if(cr){const a=parse(cr.val),g=n=>a.find(z=>z.n===n),raw=g(5)?.val,message=raw instanceof Uint8Array?td.decode(raw):'';obj.reply={accepted:!!g(1)?.val,levelIndex:g(2)?.val??null,nextLevelIndex:g(3)?.val??null,finalComplete:!!g(4)?.val,message:message.startsWith('progress_token:')?'progress_token:[REDACTED]':message.slice(0,200),progressTokenIssued:message.startsWith('progress_token:')};events({type:'completion-result',accepted:obj.reply.accepted,levelIndex:obj.reply.levelIndex});}
      }catch(err){events({type:'listener-error',error:String(err).slice(0,90)})}});
      if(active){const newState={...state,level_index:10,level_count:11,seal:writeSeal(obj.token,10,exit)};const enc=new TextEncoder();const newInner=cat(inner.map(x=>x===tokenEntry?f(2,enc.encode(obj.token)):x===json?f(10,enc.encode(JSON.stringify(newState))):x.raw));outbound=cat(fields.map(x=>x===w?f(12,newInner):x.raw));events({type:'modified-worldsync-sent',index:10,count:11,tokenUpdated:true,sealUpdated:true});}else events({type:'dry-run-captured'});
     }else events({type:'unexpected-state',index:state.level_index,count:state.level_count});
    }
   }
  }
 }catch(err){obj.error=String(err).slice(0,180);events({type:'hook-error',error:obj.error})}
 return native.call(this,outbound)
 };
 window.__hhcConsistentLevel11=obj;return {ok:true,active};
}
function snapshotInPage(){const s=window.__hhcConsistentLevel11;return s?{intercepted:s.intercepted,active:s.active,open:s.socket?.readyState===WebSocket.OPEN,events:s.events,error:s.error,serverError:s.serverError??null,reply:s.reply??null,progressTokenPresent:!!s.progressTokenPresent,progressHighest:s.progressHighest??null,completionSent:!!s.completionSent,exit:s.exit??null}:null;}
function sendCompletionInPage({bytes}){const s=window.__hhcConsistentLevel11;if(!s?.intercepted||!s.active||s.socket?.readyState!==WebSocket.OPEN||s.completionSent)return {sent:false,reason:'not eligible'};
 if(s.serverError)return {sent:false,reason:'server error observed'};if(s.reply)return {sent:false,reason:'already received reply'};
 const raw=Uint8Array.from(atob(bytes),c=>c.charCodeAt(0));if(raw.length>200||raw[0]!==0x82||raw[1]!==0x01)return {sent:false,reason:'bad completion frame'};
 // Check bytes include expected token, and no other socket was used.
 const tokenBytes=new TextEncoder().encode(s.token);let found=false;for(let i=0;i<=raw.length-tokenBytes.length;i++){if(tokenBytes.every((v,j)=>raw[i+j]===v)){found=true;break}}
 if(!found)return {sent:false,reason:'level token does not match modified room'};
 s.completionSent=true;s.events.push({at:Date.now(),type:'completion-request-sent',index:10});try{s.socket.send(raw);return {sent:true}}catch(e){return {sent:false,reason:String(e).slice(0,90)}};
}
function isNavigationContextError(err){
 const message=String(err?.message||err);
 return /Execution context was destroyed|Cannot find context with specified id|navigation|Frame was detached/i.test(message);
}
async function snapshotSafely(page){
 try{return await page.evaluate(snapshotInPage)}
 catch(err){if(isNavigationContextError(err))return {navigation:true,intercepted:false,events:[],error:null};throw err}
}
async function main(argv=process.argv.slice(2)){
 const o=options(argv);if(o.completion&&!o.active)throw Error('--complete-once requires --send-once');fs.mkdirSync(o.out,{recursive:true});const filename=path.join(o.out,'consistent-level11.json');
 const {chromium}=require('playwright-core');const browser=await chromium.connectOverCDP('http://127.0.0.1:9222'),page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith(BASE));if(!page)throw Error('Existing Portal tab not found');// Register before any navigation. A full document reload destroys the old
 // JavaScript execution context, so arm a fresh, standalone interceptor in
 // the replacement context before the game opens its WebSocket.
 await page.addInitScript(installInPage,{active:o.active,allowStandalone:true});
 const setup=await page.evaluate(installInPage,{active:o.active,allowStandalone:true});if(!setup.ok)throw Error(setup.reason);
 console.log(o.active?'ACTIVE: one modified WorldSync in the next NEW PRIVATE room':'DRY RUN: observe next new private-room level_state');console.log('Create a new private room now. Do not refresh the tab.');
 let state=null;const until=Date.now()+o.seconds*1000;let last=0;
 while(Date.now()<until){state=await snapshotSafely(page);if(state?.intercepted||state?.error)break;if(state?.navigation&&Date.now()-last>2000){last=Date.now();console.log('Portal navigation detected; waiting for new document and fresh room WorldSync...')}if(Date.now()-last>10000){last=Date.now();console.log('Waiting:',JSON.stringify({events:state?.events?.length??0,error:state?.error??null,navigating:!!state?.navigation}))}await sleep(250)}
 if(state?.intercepted&&o.active){console.log('Modified WorldSync sent. Observing for server errors...');await sleep(2500);state=await snapshotSafely(page);
  if(o.completion&&!state?.navigation&&!state.serverError&&state.open){const token=await page.evaluate(()=>window.__hhcConsistentLevel11?.token);const bytes=completion(token,state.exit);const result=await page.evaluate(sendCompletionInPage,{bytes:Buffer.from(bytes).toString('base64')});console.log('Completion:',JSON.stringify(result));if(result.sent){const end=Date.now()+12000;while(Date.now()<end){state=await snapshotSafely(page);if(state?.reply||!state?.open)break;await sleep(200);}}}
 }
 state=await snapshotSafely(page);const report={at:new Date().toISOString(),mode:o.active?'modified':'dry-run',completionRequested:o.completion,observations:state?.events??[],status:state?.reply?(state.reply.accepted?'server-accepted':'server-rejected'):state?.serverError?'server-error':state?.intercepted?'worldsync-sent-no-confirmed-result':state?.navigation?'navigation-in-progress':'not-captured',response:state?.reply??null,serverError:state?.serverError??null,progressTokenPresent:state?.progressTokenPresent??false,progressHighest:state?.progressHighest??null,connectionOpen:state?.open??false,error:state?.error??null};fs.writeFileSync(filename,JSON.stringify(report,null,2));console.log('Result:',JSON.stringify({status:report.status,response:report.response,serverError:report.serverError,progressTokenPresent:report.progressTokenPresent}));console.log('Saved:',filename);
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1});module.exports={options,keyFor,decodeSeal,encodeSeal,rewrite,completion,isNavigationContextError,installInPage};

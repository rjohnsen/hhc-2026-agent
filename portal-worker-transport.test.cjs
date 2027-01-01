'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseArgs}=require('./portal-auto-run.cjs');
const {installWorkerTransport}=require('./portal-worker-transport.cjs');

test('worker transport opt-in only',()=>{
 const basic=parseArgs(['--level','18','--auto-room']);
 assert.equal(basic.workerTransport,false);
 assert.equal(basic.workerSmoke,false);
 const enabled=parseArgs(['--level','18','--worker-transport','--worker-smoke']);
 assert.equal(enabled.workerTransport,true);
 assert.equal(enabled.workerSmoke,true);
 assert.throws(()=>parseArgs(['--level','18','--worker-smoke']),/requires --worker-transport/);
});
test('worker transport installs WebSocket facade without changing NativeWS reference',()=>{
 const NativeWS=class WebSocket {static CONNECTING=0;static OPEN=1;static CLOSING=2;static CLOSED=3;};
 const mockURL={createObjectURL:()=> 'blob:mock',revokeObjectURL:()=>{}};
 class Worker{constructor(){this.messages=[];}postMessage(m){this.messages.push(m);}terminate(){}}
 const saved={window:global.window,URL:global.URL,Blob:global.Blob,Worker:global.Worker};
 global.window={WebSocket:NativeWS};global.URL=Object.assign(class URL extends saved.URL {},mockURL);
 global.Worker=Worker;
 try{
  installWorkerTransport();
  const Installed=window.WebSocket;
  assert.notEqual(Installed,NativeWS);
  assert.equal(Installed.OPEN,1);
  assert.equal(window.__hhcWorkerTransport.installed,true);
  const w=new Installed('wss://example.org/socket');
  assert.equal(w.readyState,0);
  assert.equal(w._worker.messages[0].type,'connect');
  w._worker.onmessage({data:{type:'open',protocol:'',extensions:''}});
  assert.equal(w.readyState,1);
  let next=null;
  w.addEventListener('message',e=>next=e.data);
  w.binaryType='arraybuffer';
  w._worker.onmessage({data:{type:'message',data:new Uint8Array([3,4]).buffer}});
  assert.deepEqual([...new Uint8Array(next)],[3,4]);
  w.send(new Uint8Array([1,2]));
  assert.equal(w._worker.messages[1].type,'send');
  w.__scheduleCompletion(new Uint8Array(26),50);
  assert.equal(w._worker.messages[2].type,'complete');
  assert.equal(w._worker.messages[2].delayMs,50);
 } finally {global.window=saved.window;global.URL=saved.URL;global.Blob=saved.Blob;global.Worker=saved.Worker;}
});
test('worker mode does not use main-thread setTimeout for completion',()=>{
 const text=fs.readFileSync(require.resolve('./portal-level-controller.cjs'),'utf8');
 assert.match(text,/if\(obj\.mode==='worker-complete'\)/);
 assert.match(text,/socket\.__scheduleCompletion\(frame,obj\.requestedDelayMs\)/);
});

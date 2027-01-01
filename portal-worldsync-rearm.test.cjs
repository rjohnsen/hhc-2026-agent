'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {options,rearmInPage,observeInPage}=require('./portal-worldsync-rearm.cjs');
function runInFakeWindow(fn,arg,init){const previous=global.window,ws=global.WebSocket;global.window={__hhcWorldSyncProbe:init};global.WebSocket={OPEN:1,CONNECTING:0};try{return fn(arg);}finally{global.window=previous;global.WebSocket=ws;}}
function sample(state=3){return {installed:true,active:true,createSeen:new WeakSet(),armedSockets:2,intercepted:true,status:'sent-modified-worldsync',events:[{at:1,kind:'modified-worldsync-sent'}],lastError:null,observedSocket:{readyState:state}};}
test('active rearm clears only one-shot state without replacing hook',()=>{const s=sample();const oldEvents=s.events;const oldWeakSet=s.createSeen;const result=runInFakeWindow(rearmInPage,{active:true},s);assert.equal(result.ok,true);assert.equal(s.intercepted,false);assert.equal(s.status,'rearmed-awaiting-new-room');assert.equal(s.active,true);assert.equal(s.observedSocket,null);assert.notEqual(s.createSeen,oldWeakSet);assert.equal(s.events,oldEvents);assert.equal(s.events.at(-1).kind,'rearmed');});
test('rearm refuses a still open socket',()=>{const s=sample(1);const result=runInFakeWindow(rearmInPage,{active:true},s);assert.equal(result.ok,false);assert.equal(s.intercepted,true);});
test('rearm refuses duplicate rearm before next event',()=>{const s=sample();runInFakeWindow(rearmInPage,{active:true},s);const result=runInFakeWindow(rearmInPage,{active:true},s);assert.equal(result.ok,false);});
test('dry-run is supported',()=>{const s=sample();const r=runInFakeWindow(rearmInPage,{active:false},s);assert.equal(r.ok,true);assert.equal(s.active,false);});
test('missing hook is rejected',()=>{const r=runInFakeWindow(rearmInPage,{active:true},null);assert.equal(r.ok,false);});
test('observation returns only new events',()=>{const s=sample();runInFakeWindow(rearmInPage,{active:true},s);s.events.push({at:s.rearmedAt,kind:'create-room-observed'});const out=runInFakeWindow(observeInPage,undefined,s);assert.equal(out.events.some(e=>e.kind==='modified-worldsync-sent'),false);assert.equal(out.events.some(e=>e.kind==='create-room-observed'),true);});
test('CLI parses timeout',()=>{assert.equal(options(['--send-once','--seconds','60']).seconds,60);assert.throws(()=>options(['--seconds','301']));});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const c=require('./portal-level-controller.cjs');
function token(highest){const json=JSON.stringify({highest});return `hp1.${Buffer.from(json).toString('hex')}.signature`}
function packet(progress){const t='0:1',state={level_index:0,level_count:9,progress_token:progress,seal:c.encodeSeal(t,0,{x:1.5,y:2.5,z:-16.25,radius:4})};return c.field(12,c.cat([c.field(2,new TextEncoder().encode(t)),c.field(3,new TextEncoder().encode('__level_state__')),c.field(10,new TextEncoder().encode(JSON.stringify(state)))]))}
test('explicit mode and bounds',()=>{assert.equal(c.args(['--level','11','--dry-run']).index,10);assert.equal(c.args(['--level','11','--complete-once']).mode,'complete-once');assert.throws(()=>c.args(['--level','100','--dry-run']));assert.throws(()=>c.args(['--level','11','--send-once','--complete-once']));});
test('seal roundtrip matches expected geometry',()=>{for(const i of [0,9,10,98]){const t=`${i}:123`;const p={x:1.501,y:-3.44,z:10.2,radius:4};const out=c.decodeSeal(t,i,c.encodeSeal(t,i,p));assert.ok(Math.abs(out.x-p.x)<.001);assert.ok(Math.abs(out.z-p.z)<.001)}});
test('protobuf roundtrip and injected level fields',()=>{const out=c.rewrite(packet(token(9)),10);assert.equal(out.status,'modified');assert.equal(out.toIndex,10);const outer=c.parse(out.bytes).find(x=>x.n===12),inner=c.parse(outer.val);const tok=new TextDecoder().decode(inner.find(x=>x.n===2).val);const state=JSON.parse(new TextDecoder().decode(inner.find(x=>x.n===10).val));assert.equal(tok,'10:1');assert.equal(state.level_index,10);assert.equal(state.level_count,11);assert.deepEqual(c.decodeSeal(tok,10,state.seal),{x:1.5,y:2.5,z:-16.25,radius:4})});
test('requires progress proof for out-of-game levels',()=>{assert.equal(c.rewrite(packet(token(8)),10).status,'progress-insufficient');assert.equal(c.rewrite(packet(undefined),10).status,'progress-insufficient');assert.equal(c.rewrite(packet(token(9)),10).status,'modified');assert.equal(c.rewrite(packet(undefined),8).status,'modified')});
test('dry run does not mutate',()=>{const p=packet(token(9));assert.equal(c.rewrite(p,10,{mutate:false}).status,'ready');assert.equal(c.rewrite(p,10,{mutate:false}).bytes,undefined)});
test('completion packet carries requested level and token',()=>{const u=c.completion('10:1',10,{x:1,y:2,z:3});const fields=c.parse(u);assert.equal(fields[0].n,16);const inner=c.parse(fields[0].val);assert.equal(new TextDecoder().decode(inner[0].val),'10:1');assert.equal(inner[1].val,10)});
test('navigation error classification',()=>{assert.equal(c.navError(new Error('Execution context was destroyed')),true);assert.equal(c.navError(new Error('Not implemented')),false)});
function page(legacy=false, storage=null){class WebSocket{constructor(){this.readyState=1;this.events={};this.sent=[]}send(u){this.sent.push(u)}addEventListener(type,fn){this.events[type]=fn}}WebSocket.OPEN=1;WebSocket.CONNECTING=0;const data=storage??new Map();const sessionStorage={getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};const window={WebSocket,sessionStorage};if(legacy)window.__hhcWorldSyncProbe={installed:true};const clock={now:0,pending:[]};const performance={now:()=>clock.now};const setTimeout=(fn,ms)=>clock.pending.push({fn,ms});const context={window,WebSocket,Uint8Array,ArrayBuffer,TextEncoder,TextDecoder,DataView,Blob,Date,JSON,Number,String,Object,Math,performance,setTimeout};return {window,WebSocket,context,clock}}
test('page refuses to stack with existing old hooks',()=>{const x=page(true);const install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);assert.equal(install({mode:'send-once',index:10}).reason,'legacy-hooks')});
test('clean hook intercepts one room, checks progress, does not repeat',()=>{const x=page(),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);assert.equal(install({mode:'send-once',index:10}).ok,true);const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(9)));let s=x.window.__hhcLevelController;assert.equal(s.phase,'announced');assert.equal(ws.sent.length,2);const state=JSON.parse(new TextDecoder().decode(c.parse(c.parse(ws.sent[1])[0].val).find(f=>f.n===10).val));assert.equal(state.level_index,10);ws.send(packet(token(9)));assert.equal(ws.sent.length,3);assert.equal(s.events.filter(e=>e.kind==='modified-worldsync-sent').length,1)});
test('page rejects insufficient proof without modifying frame',()=>{const x=page(),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);install({mode:'send-once',index:10});const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));const original=packet(token(8));ws.send(original);assert.equal(x.window.__hhcLevelController.phase,'error');assert.equal(ws.sent[1],original)});
test('legacy-free clean hook can capture in dry run without modifying',()=>{const x=page(),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);install({mode:'dry-run',index:10});const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));const original=packet(token(9));ws.send(original);assert.equal(x.window.__hhcLevelController.phase,'captured');assert.equal(ws.sent[1],original)});

test('accepted extra-level completion bridges signed progress token across reload without reporting it', async()=>{
 const storage=new Map(), a=page(false,storage);
 const installA=vm.runInNewContext('('+c.pageInstall.toString()+')',a.context);
 assert.equal(installA({mode:'complete-once',index:9}).ok,true);
 const ws=new a.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(8)));
 assert.equal(a.window.__hhcLevelController.phase,'announced');
 const issued=token(9),msg=new TextEncoder().encode('progress_token:'+issued);
 const frame=c.field(17,c.cat([c.varint(8),c.varint(1),c.varint(16),c.varint(9),c.varint(24),c.varint(10),c.field(5,msg)]));
 await ws.events.message({data:frame});
 assert.equal(a.window.__hhcLevelController.issuedHighest,9);
 assert.equal(JSON.stringify(a.window.__hhcLevelController.events).includes(issued),false);
 assert.equal(storage.size,1);
 const b=page(false,storage), installB=vm.runInNewContext('('+c.pageInstall.toString()+')',b.context);
 assert.equal(installB({mode:'complete-once',index:10}).ok,true);
 const ws2=new b.WebSocket();ws2.send(c.field(2,new Uint8Array()));ws2.send(packet(token(8)));
 const s=b.window.__hhcLevelController;
 assert.equal(s.phase,'announced');assert.equal(s.highest,9);assert.equal(s.progressSource,'bridge');
 const outer=c.parse(ws2.sent[1]),inner=c.parse(outer.find(x=>x.n===12).val);
 const announced=JSON.parse(new TextDecoder().decode(inner.find(x=>x.n===10).val));
 assert.equal(announced.progress_token,issued);assert.equal(announced.level_index,10);
});

test('expired bridge token cannot satisfy higher level',()=>{
 const storage=new Map([['__hhcPortalProgressBridgeV1',JSON.stringify({token:token(9),highest:9,at:Date.now()-31*60*1000})]]);
 const x=page(false,storage),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);install({mode:'complete-once',index:10});
 const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(8)));
 assert.equal(x.window.__hhcLevelController.phase,'error');
 assert.equal(x.window.__hhcLevelController.error,'Progress proof insufficient: highest=8 required=9');
 assert.equal(storage.size,0);
});


test('new invocation cannot reuse an old level or mode hook',()=>{
 const x=page(),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 assert.equal(install({runId:'run-one',mode:'complete-once',index:10}).ok,true);
 const stale=install({runId:'run-two',mode:'complete-once',index:9});
 assert.equal(stale.reason,'stale-controller');
 assert.equal(stale.previousIndex,10);
 assert.equal(x.window.__hhcLevelController.index,10);
 assert.equal(install({runId:'run-one',mode:'complete-once',index:10}).reused,true);
 const snap=vm.runInNewContext('('+c.pageSnapshot.toString()+')',x.context)();
 assert.equal(snap.runId,'run-one');
});

test('scoreboard Level 10 requires highest 8, not 9',()=>{
 assert.equal(c.rewrite(packet(token(8)),9).status,'modified');
 assert.equal(c.rewrite(packet(token(7)),9).required,8);
});

test('fast mode is exclusive and explicit',()=>{
 assert.equal(c.args(['--level','11','--fast-complete']).mode,'fast-complete');
 assert.throws(()=>c.args(['--level','11','--fast-complete','--complete-once']));
});
test('fast completion sends ordered frames synchronously, only once',()=>{
 const x=page(), install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 assert.equal(install({mode:'fast-complete',index:10,runId:'fast-1'}).ok,true);
 const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(9)));
 const s=x.window.__hhcLevelController;
 assert.equal(ws.sent.length,3);
 assert.equal(s.completionSent,true);
 assert.equal(s.fastDelayMs>=0,true);
 assert.equal(s.events.filter(e=>e.kind==='fast-completion-sent').length,1);
 const frame=c.parse(ws.sent[2]);assert.equal(frame[0].n,16);
 const inner=c.parse(frame[0].val);assert.equal(inner[1].val,10);
 assert.equal(new TextDecoder().decode(inner[0].val),'10:1');
 const original=packet(token(9));ws.send(original);
 assert.equal(ws.sent.length,4);
 assert.equal(s.events.filter(e=>e.kind==='fast-completion-sent').length,1);
});
test('fast mode must not send without sufficient progress',()=>{
 const x=page(), install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 install({mode:'fast-complete',index:10,runId:'fast-2'});
 const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(8)));
 assert.equal(ws.sent.length,2);
 assert.equal(x.window.__hhcLevelController.phase,'error');
 assert.equal(x.window.__hhcLevelController.completionSent,false);
});

test('timed mode accepts a bounded delay and requires explicit mode',()=>{
 assert.equal(c.args(['--level','13','--timed-complete']).delayMs,50);
 assert.equal(c.args(['--level','13','--timed-complete','--delay-ms','100']).delayMs,100);
 assert.equal(c.args(['--level','13','--timed-complete','--delay-ms','0']).delayMs,0);
 assert.throws(()=>c.args(['--level','13','--timed-complete','--delay-ms','1001']));
 assert.throws(()=>c.args(['--level','13','--fast-complete','--delay-ms','50']));
 assert.throws(()=>c.args(['--level','13','--timed-complete','--fast-complete']));
});
test('timed completion sends once after requested delay without node round-trip',()=>{
 const x=page(), install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 assert.equal(install({mode:'timed-complete',index:10,delayMs:50,runId:'timed-1'}).ok,true);
 const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(9)));
 const s=x.window.__hhcLevelController;
 assert.equal(ws.sent.length,2);assert.equal(s.completionSent,true);
 assert.equal(x.clock.pending.length,1);assert.equal(x.clock.pending[0].ms,50);
 x.clock.now=50;x.clock.pending.shift().fn();
 assert.equal(ws.sent.length,3);assert.equal(s.fastDelayMs,50);
 assert.equal(c.parse(ws.sent[2])[0].n,16);
 assert.equal(s.events.filter(e=>e.kind==='timed-completion-sent').length,1);
 ws.send(packet(token(9)));
 assert.equal(ws.sent.length,4);assert.equal(s.events.filter(e=>e.kind==='timed-completion-sent').length,1);
});
test('timed completion aborts when socket closes before send',()=>{
 const x=page(), install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 install({mode:'timed-complete',index:10,delayMs:100,runId:'timed-2'});
 const ws=new x.WebSocket();ws.send(c.field(2,new Uint8Array()));ws.send(packet(token(9)));
 ws.readyState=3;x.clock.now=100;x.clock.pending.shift().fn();
 assert.equal(ws.sent.length,2);assert.equal(x.window.__hhcLevelController.phase,'error');
});

test('timing events carry monotonic browser timestamps and summary durations',()=>{
 const x=page(),install=vm.runInNewContext('('+c.pageInstall.toString()+')',x.context);
 assert.equal(install({mode:'timed-complete',index:12,delayMs:50,runId:'timing-test'}).ok,true);
 const ws=new x.WebSocket();x.clock.now=10;ws.send(c.field(2,new Uint8Array()));
 x.clock.now=30;ws.send(packet(token(11)));
 assert.equal(x.clock.pending.length,1);
 x.clock.now=82;x.clock.pending[0].fn();
 const events=x.window.__hhcLevelController.events;
 assert.ok(events.every(e=>Number.isFinite(e.monoMs)));
 const timing=c.timingSummary(events);
 assert.equal(timing.durationsMs.roomToWorldSync,20);
 assert.equal(timing.durationsMs.worldSyncToCompletion,52);
 assert.equal(timing.durationsMs.completionToResponse,null);
 assert.equal(timing.timestampsMonoMs.room,10);
 assert.equal(timing.timestampsMonoMs.completion,82);
 assert.equal(x.window.__hhcLevelController.fastDelayMs,52);
});

test('timing summary uses received-result event, never claims server stopwatch',()=>{
 const summary=c.timingSummary([
  {kind:'create-room',monoMs:110},
  {kind:'modified-worldsync-sent',monoMs:260},
  {kind:'timed-completion-sent',monoMs:310.5},
  {kind:'server-completion-result',monoMs:495.75}
 ]);
 assert.equal(summary.durationsMs.roomToWorldSync,150);
 assert.equal(summary.durationsMs.worldSyncToCompletion,50.5);
 assert.equal(summary.durationsMs.completionToResponse,185.25);
 assert.equal(summary.durationsMs.roomToResponse,385.75);
 assert.match(summary.interpretation,/Server clock/);
});


test('timer diagnostics explain callback lag and distinguish longtask overlap',()=>{
 const events=[{kind:'completion-timer-scheduled',monoMs:100,requestedDelayMs:50,visibility:'visible',focused:false},{kind:'completion-timer-fired',monoMs:850,requestedDelayMs:50,visibility:'visible',focused:false},{kind:'timed-completion-sent',monoMs:851}];
 const result=c.timerDiagnostics(events,[{startMs:145,durationMs:700}], 'supported');
 assert.equal(result.callbackDelayMs,750);assert.equal(result.callbackLateByMs,700);assert.equal(result.callbackToSendMs,1);
 assert.equal(result.overlappingLongTasks.length,1);assert.equal(result.overlappingLongTasks[0].overlapMs,700);
 assert.equal(result.atSchedule.visibility,'visible');
});
test('timer diagnostics handle absent observer or timer events',()=>{
 const result=c.timerDiagnostics([],[],'unavailable');
 assert.equal(result.callbackDelayMs,null);assert.equal(result.callbackLateByMs,null);assert.deepEqual(result.overlappingLongTasks,[]);
});

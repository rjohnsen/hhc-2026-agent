'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const s=require('./portal-progression-solver.cjs');const {decode}=require('./portal-ws-observer.cjs');
function fixture(level=2){const token=`${level}:4`,m=1000;let k=173;for(const c of token)k=(k*31+c.codePointAt(0))%1000003;k+=level*4099;return {level:{level,token,at:1000,seal:{m,v:[k+10000,k+7919+3000,k+15838-30000],r:k+23757+4000}},player:{x:0,y:3,z:0,at:1000},socketReady:true};}
test('encodes completion packet for level 2',()=>{const d=decode(s.makeCompletion('2:4',2,{x:10,y:3,z:-30}));assert.equal(d.type,'level_complete_request');assert.equal(d.levelIndex,2);assert.deepEqual(d.position,{x:10,y:3,z:-30});});
test('rejects invalid levels/coordinates',()=>{assert.throws(()=>s.makeCompletion('t',9,{x:1,y:2,z:3}));assert.throws(()=>s.makeCompletion('t',2,{x:Infinity,y:2,z:3}));});
test('decodes current level seal',()=>{assert.deepEqual(s.decodeSeal('2:4',2,fixture().level.seal),{x:10,y:3,z:-30,radius:4});});
test('validates distance, freshness and socket',()=>{const f=fixture();assert.equal(s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:1000}).level,2);assert.throws(()=>s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:10000}),/stale player/);f.socketReady=false;assert.throws(()=>s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:1000}),/WebSocket/);});
test('rejects repeated token and completed level',()=>{const f=fixture();assert.throws(()=>s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:1000,priorTokens:new Set(['2:4'])}),/already processed level token/);assert.throws(()=>s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:1000,lastCompleted:2}),/already processed level/);});
test('rejects close proximity',()=>{const f=fixture();f.player={x:10,y:3,z:-30,at:1000};assert.throws(()=>s.validateSnapshot(f,{minimumLevel:2,maxLevel:2,now:1000}),/too close/);});
test('parse default is dry-run, bounded',()=>{const p=s.parseArgs([]);assert.equal(p.active,false);assert.equal(p.first,0);assert.equal(p.auto,true);assert.equal(p.last,8);assert.throws(()=>s.parseArgs(['--through','99']));assert.equal(s.parseArgs(['--send','--from','3','--through','5']).active,true);});
test('auto mode starts from observed level rather than assumed two',()=>{const p=s.parseArgs([]);assert.equal(p.auto,true);assert.equal(p.first,0);assert.equal(s.classifyLevel(0,{from:0,through:8}).action,'ready');assert.equal(s.classifyLevel(2,{from:0,through:8}).level,2);});
test('manual --from remains supported',()=>{const p=s.parseArgs(['--from','2']);assert.equal(p.auto,false);assert.equal(p.first,2);});
test('a stale previous level is ignored during transition',()=>{const d=s.classifyLevel(1,{expected:2,from:0,through:8,announcementAt:100,expectedSince:110});assert.equal(d.action,'wait');});
test('a reset to previously completed level after acceptance stops',()=>{const d=s.classifyLevel(0,{expected:2,from:0,through:8,announcementAt:150,expectedSince:110});assert.equal(d.action,'stop');assert.match(d.reason,/rolled back/);});
test('repeat completion and unexplained skip both stop',()=>{assert.equal(s.classifyLevel(1,{from:0,through:8,completed:new Set([1])}).action,'stop');assert.equal(s.classifyLevel(3,{expected:2,from:0,through:8}).action,'stop');});
test('reset on same level is allowed before completion',()=>{assert.equal(s.classifyLevel(2,{expected:2,from:0,through:8}).action,'ready');});
test('server response from browser WebSocket is accepted without CDP outgoing event',()=>{
 const e=s.reconcileCompletionEvidence({level:0,sendAt:100,browserResults:[{type:'level_complete_result',at:110,levelIndex:0,accepted:true,nextLevelIndex:1,finalComplete:false,message:'progress_token:[REDACTED]'}],cdpResults:[],sentObserved:false});
 assert.equal(e.result.accepted,true);assert.equal(e.source,'browser-message');assert.equal(e.outgoingCdpObserved,false);
});
test('stale and wrong-level responses are ignored',()=>{
 const e=s.reconcileCompletionEvidence({level:1,sendAt:100,browserResults:[{type:'level_complete_result',at:99,levelIndex:1,accepted:true},{type:'level_complete_result',at:110,levelIndex:0,accepted:true}]});
 assert.equal(e.result,null);
});
test('contradictory browser and CDP responses stop progression',()=>{
 const e=s.reconcileCompletionEvidence({level:2,sendAt:100,browserResults:[{type:'level_complete_result',at:110,levelIndex:2,accepted:true,nextLevelIndex:3,finalComplete:false}],cdpResults:[{type:'level_complete_result',at:111,levelIndex:2,accepted:false,nextLevelIndex:2,finalComplete:false}]});
 assert.match(e.error,/conflict/);
});
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function browserTransmitFixture(){
 const source=fs.readFileSync(path.join(__dirname,'portal-progression-solver.cjs'),'utf8');
 const body=source.slice(source.indexOf('function transmitPage('),source.indexOf('// Observe incoming messages'));
 const sent=[];const socket={readyState:1};
 const state={socket,levelState:{token:'4:7',level:4,at:1000},playerState:{x:0,y:3,z:0,at:2000},usedTokens:[],originalSend:function(b){sent.push(b)}};
 const ctx={window:{__hhcProgressionSolver:state},WebSocket:{OPEN:1},Date:{now:()=>2500},Uint8Array,Math,Number,atob:()=>String.fromCharCode(1,2)};
 const transmit=vm.runInNewContext(`${body};transmitPage`,ctx);
 return {transmit,state,sent,args:{token:'4:7',level:4,levelAt:1000,exit:{x:10,y:3,z:-30},minimum:9,base64:'AQI='}};
}
test('normal player movement after snapshot does not invalidate level token',()=>{
 const f=browserTransmitFixture();f.state.playerState={x:1,y:3,z:0,at:2400};
 const r=f.transmit(f.args);assert.equal(r.sent,true);assert.equal(f.sent.length,1);
});
test('new position near exit prevents transmission',()=>{
 const f=browserTransmitFixture();f.state.playerState={x:10,y:3,z:-30,at:2400};
 const r=f.transmit(f.args);assert.equal(r.sent,false);assert.match(r.reason,/too close/);assert.equal(f.sent.length,0);
});
test('changed level announcement or stale player prevents transmission',()=>{
 const f=browserTransmitFixture();f.state.levelState.at=2000;
 assert.match(f.transmit(f.args).reason,/level token/);
 f.state.levelState.at=1000;f.state.playerState.at=-5000;
 assert.match(f.transmit(f.args).reason,/stale/);assert.equal(f.sent.length,0);
});
test('once used token cannot be transmitted twice',()=>{
 const f=browserTransmitFixture();assert.equal(f.transmit(f.args).sent,true);
 assert.match(f.transmit(f.args).reason,/already used/);assert.equal(f.sent.length,1);
});
// Lifecycle regression tests run browser-only code with a mocked WebSocket.
function lifecycleFixture(){
 const source=fs.readFileSync(path.join(__dirname,'portal-progression-solver.cjs'),'utf8');
 const part=source.slice(source.indexOf('function installBrowserHook('),source.indexOf('function transmitPage('));
 const sent=[];
 function FakeWebSocket(){};
 FakeWebSocket.OPEN=1;
 FakeWebSocket.prototype.send=function(x){sent.push({socket:this,data:x});};
 const priorSocket=Object.assign(new FakeWebSocket(),{readyState:1});
 const nextSocket=Object.assign(new FakeWebSocket(),{readyState:1});
 const state={installed:true,socket:priorSocket,levelState:{level:0,token:'old',at:1000},playerState:{at:1000},usedTokens:['old'],seen:20,responseObserver:{socket:priorSocket,results:[]}};
 const ctx={window:{__hhcProgressionSolver:state},WebSocket:FakeWebSocket,Date,Math,JSON};
 const funcs=vm.runInNewContext(`${part};({installBrowserHook,snapshotPage})`,ctx);
 return {...funcs,priorSocket,nextSocket,state,sent};
}
test('closed socket hides stale level and player state',()=>{
 const f=lifecycleFixture();f.installBrowserHook();f.priorSocket.readyState=3;
 const snap=f.snapshotPage();
 assert.equal(snap.socketReady,false);assert.equal(snap.level,null);assert.equal(snap.player,null);
 assert.equal(snap.socketState,3);
});
test('new socket invalidates old level, player and response observer',()=>{
 const f=lifecycleFixture();f.installBrowserHook();f.nextSocket.send('other frame');
 const snap=f.snapshotPage();
 assert.equal(snap.socketReady,true);assert.equal(snap.connectionEpoch,1);
 assert.equal(snap.level,null);assert.equal(snap.player,null);
 assert.equal(f.state.responseObserver,null);
 assert.deepEqual(Array.from(f.state.usedTokens),['old']); // no token replay on reconnect
});
test('upgrading hook recognizes prior server-confirmed final result',()=>{
 const f=lifecycleFixture();f.state.responseObserver.results=[{accepted:true,finalComplete:true}];
 f.installBrowserHook();assert.equal(f.snapshotPage().finalVerified,true);
});

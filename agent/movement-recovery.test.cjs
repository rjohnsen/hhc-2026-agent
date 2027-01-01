'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {releaseMovement,observeSettled,driftDecision}=require('./movement-recovery.cjs');
const scene=(x,area='pyramid')=>({area,view:'open',focusBlocked:false,rotation:0,player:{x,y:36}});
test('drift recovery is bounded and never silently verifies wrong cell',()=>{
 assert.deepEqual(driftDecision('22,36','23,36',{count:0}),{status:'replan',count:1});
 assert.deepEqual(driftDecision('23,36','23,36',{count:2}),{status:'verified',count:0});
 assert.deepEqual(driftDecision('22,36','23,36',{count:3}),{status:'exhausted',count:3});
});
test('settled observation requires two same-cell samples',async()=>{
 const positions=[21,22,22];let i=0;
 const result=await observeSettled({},async()=>scene(positions[Math.min(i++,2)]),{area:'pyramid',sleep:async()=>{}});
 assert.equal(result.status,'settled');assert.equal(result.state.player.x,22);
});
test('area transition is never mistaken for movement drift',async()=>{
 const r=await observeSettled({},async()=>scene(0,'passageway'),{area:'pyramid',sleep:async()=>{}});
 assert.equal(r.status,'area-changed');
});
test('unsafe focus prevents continued movement',async()=>{
 const r=await observeSettled({},async()=>({...scene(2),focusBlocked:true}),{area:'pyramid'});
 assert.equal(r.status,'unsafe');
});
test('release sends key-up on each supported directional key',async()=>{
 const released=[];await releaseMovement({keyboard:{up:async k=>released.push(k)}});
 assert.deepEqual(released,['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d']);
});

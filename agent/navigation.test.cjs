const {test}=require('node:test'),assert=require('node:assert/strict');const {route}=require('./navigation.cjs');
const scene={rows:['         ','    1    ','111111111','1 1111111','111111  1','111111111','111111111','111111111','111111  1','111111111','         ','         '],origin:{x:0,y:2},exits:[{x:4,y:-1}]};
test('Orientation route to NPC adjacent cell',()=>assert.equal(route(scene,{x:4,y:3},{x:6,y:2}).length,2));
test('already adjacent',()=>assert.deepEqual(route(scene,{x:5,y:2},{x:6,y:2}),[]));
test('blocked start',()=>assert.throws(()=>route(scene,{x:6,y:2},{x:7,y:2})));
test('reverse dead end blocks direct edge',()=>{const s={rows:['111','111'],origin:{x:0,y:0},deadEnds:{'1,0':64}};assert.equal(route(s,{x:0,y:0},{x:2,y:0}).length,3);});
test('lateral transit across an explicit Up-only door reaches the far exit',()=>{
 const s={rows:['111111'],origin:{x:0,y:0},exits:[{id:'middle',x:2,y:0},{id:'far',x:5,y:0}]};
 assert.throws(()=>route(s,{x:0,y:0},{x:5,y:0},{exact:true}),/No safe route/);
 s.doorInstructions=[{exit:'middle',text:'Press Up or W to Enter Doors!'}];
 const steps=route(s,{x:0,y:0},{x:5,y:0},{exact:true});
 assert.equal(steps.length,5);
 assert.equal(steps[1].key,'ArrowRight');
});

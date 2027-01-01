const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventory,readDialogue}=require('./exploration.cjs');
test('inventory includes ambiance and duplicate scenery instances without treating them as NPCs',()=>{
 const s={area:'staging',player:{x:4,y:3},rows:['111'],origin:{x:0,y:0},npcs:[],terminals:[],exits:[],fixtures:{ambiance:[{style:'odometer',x:1,y:1}],scenery:[{id:'fence',x:0,y:0},{id:'fence',x:1,y:0}]}};
 const r=inventory(s);assert.equal(r.objects.length,3);assert.equal(r.objects[0].style,'odometer');assert.notDeepEqual(r.objects[1],r.objects[2]);assert.equal(r.npcs.length,0);
});
test('dialogue waits for stable rendered text and extracts speaker',async()=>{
 let i=0;const values=['...','Hello','Hello there','Hello there','Hello there','Hello there'];
 const box={count:async()=>1,evaluate:async()=>({speaker:'Jingle Ringford',text:values[Math.min(i++,values.length-1)]})};
 assert.deepEqual(await readDialogue({locator:()=>box}),{speaker:'Jingle Ringford',text:'Hello there'});
});

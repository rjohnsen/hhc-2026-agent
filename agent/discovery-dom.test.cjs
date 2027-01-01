const {test}=require('node:test'),assert=require('node:assert/strict');
const {readDiscoveryDOM,mergeNpcs,phaseFor}=require('./discovery-dom.cjs');
const fixture=require('./approach-fixture.json');
test('Castle Approach snapshot: all 11 NPCs, negative positions and aliases',()=>{
 const viewport={classList:fixture.tokens,querySelectorAll:s=>s.startsWith('.ent')?fixture.npcs.map(n=>({classList:n.classes,getAttribute:()=>n.location,querySelector:()=>({textContent:n.name})})):[]};
 const doc={querySelector:()=>viewport,querySelectorAll:()=>fixture.options.map(o=>({value:o.value,textContent:o.name}))};
 const d=readDiscoveryDOM(doc);assert.equal(d.npcs.length,11);assert.equal(d.globalNpcs.length,35);assert.equal(phaseFor(d),'post-endgame');assert.deepEqual(d.npcs.find(n=>n.id==='snowman').x,-12);assert.equal(d.npcs.find(n=>n.id==='jameslyne').y,16);assert.equal(d.npcs.find(n=>n.id==='noelboetie').aliases.length,2);
});
test('merge retains Redux-only NPC and resolves editor alias using Redux identity',()=>{const d=[{id:'a',aliases:['a','a-editor-123'],x:-1,y:2}];const r=mergeNpcs(d,[{id:'a-editor-123',x:-1,y:2},{id:'b',x:4,y:0}]);assert.equal(r.length,2);assert.equal(r[0].id,'a-editor-123');assert.equal(r[1].source,'redux');});
test('explicit phase overrides observed phase',()=>assert.equal(phaseFor({progression:{gameComplete:true}},'manual'),'manual'));
test('Pyramid snapshot identifies rendered exits and summit inscription',()=>{const f=require('./pyramid-dom-fixture.json');const viewport={classList:[],querySelectorAll:s=>s==='.door-clicker'?f.doors.map(classList=>({classList})):s.includes('inscription')?f.inscriptions.map(e=>({className:e.className,getAttribute:()=>e.text})):[]};const d=readDiscoveryDOM({querySelector:()=>viewport,querySelectorAll:()=>[]});assert.deepEqual(d.activeExits,['pyramid-approach','pyramid-corridor']);assert.ok(d.inscriptions[0].text.includes('WAITING TO OPEN'));});
test('Corridor DOM captures tooltip and 2D mode',()=>{const viewport={classList:['view2d'],querySelectorAll:s=>s==='.door-clicker'?[{classList:['door-clicker','one','corridor-command'],querySelector:()=>({textContent:'Press Up or W to Enter Doors!'})}]:[]};const d=readDiscoveryDOM({querySelector:()=>viewport,querySelectorAll:()=>[]});assert.equal(d.viewMode,'2d');assert.deepEqual(d.doorInstructions,[{exit:'corridor-command',text:'Press Up or W to Enter Doors!'}]);});

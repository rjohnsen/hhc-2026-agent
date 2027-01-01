'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {assess,routeToPyramid}=require('./story-pyramid-gate.cjs');

test('Pyramid remains pending until both landscape objectives have completion markers',()=>{
 const scene={area:'pyramid',progression:{tokens:['objSantaIce_completed']}};
 const pending=assess(scene);
 assert.equal(pending.status,'pyramid-objectives-pending');
 assert.deepEqual(pending.incomplete.map(item=>item.objectiveId),['objHHZ']);
 assert.equal(assess({area:'pyramid',progression:{tokens:['objSantaIce_completed','objHHZ_completed']}}).status,'pyramid-objectives-complete');
});
test('fresh Story route enters Pyramid from Castle Approach before attempting its objectives',()=>{
 assert.deepEqual(routeToPyramid('approach'),{command:['travel','approach-pyramid'],kind:'exit'});
 assert.deepEqual(routeToPyramid('passageway'),{command:['map','travel','Pyramid'],kind:'map'});
 assert.equal(routeToPyramid('pyramid'),null);
});

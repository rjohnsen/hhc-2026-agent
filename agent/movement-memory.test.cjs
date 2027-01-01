'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {signature}=require('./movement-memory.cjs');

test('a completed objective invalidates collisions learned before its gate',()=>{
 const scene={area:'approach',rows:['111'],origin:{x:0,y:0},deadEnds:{},progression:{tokens:['objHero_completed']}};
 const before=signature(scene);
 assert.notEqual(signature({...scene,progression:{tokens:['objHero_completed','objSorting_completed']}}),before);
 assert.equal(signature({...scene,progression:{tokens:['objHero_completed','giveHintDTMF1']}}),before);
});

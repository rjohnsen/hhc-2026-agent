'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {blockCount,validElapsed,LEVEL,ELAPSED_MS,solveJigsawStory}=require('./jigsaw-solver.cjs');

test('nine-level pyramid contains 285 blocks',()=>assert.equal(blockCount(9),285));
test('chosen elapsed time is inside server-derived level-nine bounds',()=>{assert.equal(validElapsed(LEVEL,ELAPSED_MS),true);assert.equal(validElapsed(9,569999),false);assert.equal(validElapsed(9,1425001),false);});
test('Story Jigsaw path requires a challenge activation route',async()=>{
 assert.deepEqual(await solveJigsawStory({},{}),{status:'challenge-activation-required'});
});

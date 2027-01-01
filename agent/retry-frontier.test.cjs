'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {nextTask}=require('./world.cjs');
test('incomplete NPC coverage is eligible for a later revisit',()=>{
 const d={areas:{pyramid:{explored:true,dialogueStatus:'incomplete',npcRetryEligible:true,exits:[]}},edges:{}};
 assert.equal(nextTask(d,'pyramid').kind,'explore');
 assert.equal(nextTask(d,'pyramid',null,null,new Set(),new Set(['pyramid'])),null);
});
test('complete NPC coverage is not reopened',()=>{
 const d={areas:{pyramid:{explored:true,dialogueStatus:'repetition-detected',exits:[]}},edges:{}};
 assert.equal(nextTask(d,'pyramid'),null);
});

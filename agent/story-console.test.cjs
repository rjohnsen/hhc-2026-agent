'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {dialogueLines,challengeLines}=require('./story-console.cjs');

test('prints observed NPC speech as bounded single-line data',()=>{
 assert.deepEqual(dialogueLines({npcId:'npc-1',unique:[{speaker:'Elf',text:'What\nnext?'}]}),
  ['[Story dialogue 1] Elf: “What next?”']);
 assert.deepEqual(dialogueLines({unique:[{text:''}]}),[]);
});

test('prints a challenge answer only after the game accepted it',()=>{
 const step={question:'Which function?',answer:'func_router',status:'step-accepted'};
 assert.deepEqual(challengeLines(step),['[Challenge question] “Which function?”','[Agent answer, accepted] “func_router”']);
 assert.deepEqual(challengeLines({...step,status:'step-unverified'}),[]);
});

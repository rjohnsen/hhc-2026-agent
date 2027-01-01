'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {PROGRAMS,ANSWERS,solveSteps}=require('./buffer-overflow-solver.cjs');
test('buffer overflow programs cover all nine steps',()=>{assert.deepEqual(Object.keys(PROGRAMS),['0','1','2','3','4','5','6','7','8']);});
test('final program uses measured offset and direct jmp esp gadget',()=>{assert.match(PROGRAMS[8],/b'A' \* 140/);assert.match(PROGRAMS[8],/0x08049220/);assert.match(PROGRAMS[8],/p\.interactive\(\)/);});
test('cyclic crash answers use measured EIP and ESP offsets',()=>{assert.equal(ANSWERS[5],'140');assert.equal(ANSWERS[6],'144');});
test('gadget answer points at jmp esp rather than function entry',()=>{assert.equal(ANSWERS[7],'0x08049220');assert.notEqual(ANSWERS[7],'0x08049213');});
test('pre-existing Buffer Overflow completion is not claimed as a fresh solve',async()=>{
 const frame={evaluate:async()=>({final_message:'done',current_step:9,completed_steps:Array(9).fill(0)})};
 assert.deepEqual(await solveSteps(frame),{status:'replay-unavailable',completed:9,submitted:0});
});

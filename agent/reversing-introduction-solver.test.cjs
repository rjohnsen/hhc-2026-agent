'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyseDecompilation,parseProgress,solveSteps,stringsText}=require('./reversing-introduction-solver.cjs');
test('waits for compiler evidence before analysing streamed strings',async()=>{
 let reads=0;
 const frame={locator:()=>({innerText:async()=>++reads===1?'x'.repeat(120):'GCC: (Ubuntu 9.4.0) 9.4.0\n'+'x'.repeat(120)})};
 const value=await stringsText(frame,{timeoutMs:1000});
 assert.match(value,/^GCC:/);
 assert.equal(reads,2);
});

test('guided answers follow a changed live call graph and changed buffer sizes',()=>{
 const sources={
  strings:'libc\nGCC: (Example OS 1.2) 8.0\nstrcpy',
  main:'int main(void) { char local_20[16]; local_10 = atoi(local_20); func_router(local_10); }',
  choice:'int func_router(int param_1) { iVar1 = func_reduce(param_1); if (iVar1 == 0) { func_diagnostics(); } }',
  math:'int func_reduce(int param_1) { return param_1 % 0x31; }',
  debug:'int func_diagnostics(void) { if (local_10 == 2) { func_verify(); } }',
  block:'int func_verify(void) { char local_a [320]; char local_b [120]; fgets(local_a,0x140,_stdin); strcpy(local_b,local_a); }'
 };
 const result=analyseDecompilation(sources);
 assert.deepEqual(Object.values(result.answers),['GCC: (Example OS 1.2) 8.0','func_router','modulo','49','func_diagnostics','func_verify','320','strcpy','120']);
 assert.throws(()=>analyseDecompilation({...sources,block:sources.block.replace('strcpy(local_b,local_a)','strcpy(local_a,local_b)')}),/Unsafe source-to-destination/);
});
test('progress parser reads active and completed steps',()=>{assert.deepEqual(parseProgress('Progress 3/9 steps completed Current Challenge Step 4: Secret number'),{completed:3,currentStep:4,challengeComplete:false});assert.deepEqual(parseProgress('Challenge Complete — 9/9 steps completed'),{completed:9,currentStep:null,challengeComplete:true});});
test('progress parser fails closed on unrelated text',()=>{assert.deepEqual(parseProgress('Welcome to the platform'),{completed:null,currentStep:null,challengeComplete:false});});
test('pre-existing platform completion is not claimed as a fresh solve',async()=>{
 const frame={locator:selector=>({innerText:async()=>selector==='body'?'Progress 9/9 steps completed Challenge Complete':'',count:async()=>0})};
 assert.deepEqual(await solveSteps(frame),{status:'replay-unavailable',completed:9,submitted:0});
});

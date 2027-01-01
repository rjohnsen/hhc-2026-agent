'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {KNOWN,PROFILES,ownerAction,infer,runGame,findFrame}=require('./sorting-solver.cjs');
test('sorting knowledge covers known responsibility edge cases',()=>{assert.equal(KNOWN['ddos-attack'],'pass_to_csp');assert.equal(KNOWN['overpermissive-iam'],'handle_internally');assert.equal(KNOWN['managed-db-patching'],'pass_to_csp');});
test('sorting profiles are bounded and use SaaS-supporting controls',()=>{assert.equal(PROFILES.length,6);assert.equal(PROFILES.every(p=>p.cloud_fundamentals_training&&p.incident_response_training&&p.patch_management),true);});
test('owner and fallback classification fail predictably',()=>{assert.equal(ownerAction('Cloud Provider'),'pass_to_csp');assert.equal(ownerAction('Customer'),'handle_internally');assert.equal(ownerAction('unknown'),null);assert.equal(infer({layer:'physical network'}),'pass_to_csp');assert.equal(infer({category:'configuration'}),'handle_internally');});
test('independent sorting starts without the reference action mapping',async()=>{
 const result=await runGame({evaluate:async(_fn,options)=>{
  assert.deepEqual(options.known,{});
  assert.equal(options.forceReplay,true);
  return {status:'technical-complete',won:true};
 }},{known:{},forceReplay:true});
 assert.equal(result.won,true);
});
test('fresh sorting ignores pre-existing sorting frames and waits for a newly opened one',async()=>{
 const oldFrame={},newFrame={};
 const manager={frames:()=>[
  {frame:oldFrame,location:'https://sorting.2026.holidayhackchallenge.com/',preexisting:true},
  {frame:oldFrame,location:'https://sorting.2026.holidayhackchallenge.com/',preexisting:true},
  {frame:newFrame,location:'https://sorting.2026.holidayhackchallenge.com/',preexisting:false}
 ]};
 const found=await findFrame(manager,{timeoutMs:100,exclude:new Set([oldFrame])});
 assert.equal(found.frame,newFrame);
 assert.equal((await findFrame(manager,{timeoutMs:50,freshOnly:true})).frame,newFrame);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {load,defer,clear,retry}=require('./story-deferrals.cjs');
test('Story deferral records an external block without an objective completion',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hhc-deferral-'));
 try{
  assert.equal(defer(root,'objMicrosoft','challenge-instance-unavailable').status,'story-objective-deferred');
  assert.deepEqual(load(root).items.map(item=>item.objectiveId),['objMicrosoft']);
  assert.equal(defer(root,'objNemetwiist','gate-launch-unavailable').status,'story-objective-deferred');
  assert.deepEqual(load(root).items.map(item=>item.objectiveId),['objMicrosoft','objNemetwiist']);
  assert.equal(clear(root,'objNemetwiist').remaining,1);
  assert.deepEqual(load(root).items.map(item=>item.objectiveId),['objMicrosoft']);
  assert.deepEqual(load(root).history.map(item=>item.objectiveId),['objNemetwiist']);
  assert.deepEqual(retry(root).objectiveIds,['objMicrosoft']);
  assert.deepEqual(load(root).items,[]);
  assert.deepEqual(load(root).history.map(item=>item.objectiveId),['objNemetwiist','objMicrosoft']);
  assert.throws(()=>defer(root,'objMicrosoft','solved'),/Unsupported/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

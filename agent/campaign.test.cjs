'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {plan,completed,TARGETS}=require('./campaign.cjs');
test('requires objective completion evidence',()=>{
 assert.equal(completed({status:'challenge-win-observed'}),false);
 assert.equal(completed({serverResult:{won:true},followup:{objectiveToken:true}}),true);
 assert.equal(completed({sessionKind:'rehearsal',priorCompleted:true,serverResult:{won:true},followup:{objectiveToken:true}}),false);
 assert.equal(completed({status:'verified'}),true);
});
test('sees a ready Portal after visiting Passageway and confirmed Whetstone victory',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-campaign-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'world','challenge-status'),{recursive:true});
 await fs.writeFile(path.join(root,'world','discovery-state.json'),JSON.stringify({areas:{staging:{},approach:{},pyramid:{},passageway:{}},progressionTokens:['objOrientation_completed','objWhetstone_completed','hieroglyph5Translated']}));
 await fs.writeFile(path.join(root,'world','challenge-status','objWhetstone.json'),JSON.stringify({status:'challenge-win-observed',serverResult:{won:true},followup:{objectiveToken:true}}));
 const result=await plan(root);assert.equal(result.completed,2);assert.equal(result.total,24);
 assert.equal(result.next.objectiveId,'objPortal');assert.equal(result.next.readiness,'ready-to-investigate');
});
test('cannot mark portal completed from area visit or NPC greeting',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-campaign-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'world'),{recursive:true});
 await fs.writeFile(path.join(root,'world','discovery-state.json'),JSON.stringify({areas:{passageway:{}},progressionTokens:['alabastersnowball^^^initial','passageway_visited']}));
 const result=await plan(root);assert.equal(result.objectives.find(o=>o.objectiveId==='objPortal').completed,false);
});
test('scout requires trusted target config',()=>{assert.equal(TARGETS.objPortal.hostname,'portal.2026.holidayhackchallenge.com');});
test('recovers real legacy Whetstone win from run summary and NPC token',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-campaign-legacy-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const runDir=path.join(root,'runs','challenge-whetstone','prior-completed-run');
 await fs.mkdir(path.join(root,'world','challenge-status'),{recursive:true});await fs.mkdir(runDir,{recursive:true});
 await fs.writeFile(path.join(root,'world','discovery-state.json'),JSON.stringify({areas:{staging:{},passageway:{}},progressionTokens:['objOrientation_completed']}));
 await fs.writeFile(path.join(runDir,'summary.json'),JSON.stringify({status:'win-observed',result:{won:true,humanCorrect:12,totalQuestions:12}}));
 await fs.writeFile(path.join(root,'world','challenge-status','objWhetstone.json'),JSON.stringify({status:'challenge-win-observed',runDir,followup:{objectiveToken:true,glyphTokens:['hieroglyph5Translated']}}));
 const result=await plan(root);
 assert.equal(result.completed,2);assert.equal(result.next.objectiveId,'objPortal');
});
test('does not infer Whetstone completion when the server summary is not a win',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-campaign-notwin-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const runDir=path.join(root,'runs','challenge-whetstone','failed-run');
 await fs.mkdir(path.join(root,'world','challenge-status'),{recursive:true});await fs.mkdir(runDir,{recursive:true});
 await fs.writeFile(path.join(root,'world','discovery-state.json'),JSON.stringify({areas:{passageway:{}},progressionTokens:[]}));
 await fs.writeFile(path.join(runDir,'summary.json'),JSON.stringify({status:'final-observed',result:{won:false}}));
 await fs.writeFile(path.join(root,'world','challenge-status','objWhetstone.json'),JSON.stringify({status:'challenge-win-observed',runDir,followup:{objectiveToken:true}}));
 const result=await plan(root);assert.equal(result.objectives.find(x=>x.objectiveId==='objWhetstone').completed,false);
});

test('awaitDocument waits past a newly opened loading tab',async()=>{
 const {awaitDocument}=require('./campaign.cjs');let calls=0;
 const frame={evaluate:async()=>{calls++;return calls===1?{readyState:'loading',title:'',scriptCount:0,canvasCount:0}:{readyState:'complete',title:'Holiday Portal',scriptCount:1,canvasCount:1};}};
 const result=await awaitDocument(frame,{timeoutMs:1500,pollMs:1});
 assert.equal(result.readyState,'complete');assert.equal(result.timedOut,false);assert.equal(calls,2);
});
test('awaitDocument preserves diagnostic when no page becomes ready',async()=>{
 const {awaitDocument}=require('./campaign.cjs');
 const frame={evaluate:async()=>({readyState:'loading',title:'',scriptCount:0,canvasCount:0})};
 const result=await awaitDocument(frame,{timeoutMs:5,pollMs:1});
 assert.equal(result.timedOut,true);assert.equal(result.readyState,'loading');
});
test('awaitDocument accepts an interactive document with a loader script',async()=>{
 const {awaitDocument}=require('./campaign.cjs');
 const frame={evaluate:async()=>({readyState:'interactive',title:'Portal',scriptCount:1,canvasCount:1})};
 const result=await awaitDocument(frame,{timeoutMs:100,pollMs:1});
 assert.equal(result.timedOut,false);assert.equal(result.readyState,'interactive');
});

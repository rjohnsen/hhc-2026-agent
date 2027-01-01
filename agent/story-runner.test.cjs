'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {summary,blocked,deferrableGate,deferredReason,campaignStep,steps}=require('./story-runner.cjs');

test('campaign selector handles Castle Approach objectives before Pyramid',()=>{
 assert.equal(steps.some(([phase])=>phase==='pyramid'),false);
});

test('keeps worker status concise and excludes raw dialogue',()=>{
 const output='[Story dialogue 1] NPC: “secret text”\n{\n  "status": "pyramid-objectives-pending",\n  "area": "pyramid",\n  "incomplete": [{"objectiveId":"objHHZ"}]\n}\n';
 assert.deepEqual(summary(output),{status:'pyramid-objectives-pending',objectiveId:null,area:'pyramid',objectiveIds:undefined,incomplete:['objHHZ'],attempts:undefined,next:null,resultStatus:null,resultStatusDetail:null,endgameVerified:false,freshEndgameCompletion:false});
 assert.equal(JSON.stringify(summary(output)).includes('secret text'),false);
});
test('names the actual challenge gate in the worker status',()=>{
 const output='{\n  "status":"story-objective-pending",\n  "objectiveId":"objK8s",\n  "resultStatus":"technical-unverified",\n  "resultStatusDetail":"story-prerequisite-incomplete"\n}\n';
 assert.equal(summary(output).resultStatusDetail,'story-prerequisite-incomplete');
});
test('stops after a reported block instead of continuing blind',()=>{
 assert.equal(blocked({status:'story-kickoff-blocked'}),true);
 assert.equal(blocked({status:'next-action-deferred'}),false);
});
test('disabled external launch gates are deferred, but a challenge API failure is not',()=>{
 for(const id of ['objMicrosoft','objPrishing','objRouter','objNemetwiist'])assert.equal(deferrableGate(id,'gate-launch-unavailable'),true);
 assert.equal(deferrableGate('objMicrosoft','challenge-instance-unavailable'),true);
 assert.equal(deferrableGate('objMicrosoft','objectives returned HTTP 503'),false);
 assert.equal(deferrableGate('objFrostLink','gate-launch-unavailable'),false);
 assert.match(deferredReason(['objRouter']),/objRouter.*FrostLink/);
});
test('campaign step does not expose a stale preliminary objective as active work',()=>{
 const state=campaignStep({lastOutcome:{status:'next-action-deferred',objectiveId:'objSarif'}},{objectiveId:'objPrishing'});
 assert.equal(state.currentObjective,'objPrishing');
 assert.equal(state.lastOutcome,null);
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {nextAction,endgameEvidence,endgameVerified}=require('./story-auto-step.cjs');

test('Story step attempts a supported route and names a missing adapter',()=>{
 assert.deepEqual(nextAction({status:'next-objective',objectiveId:'objWhetstone',storyPath:true,mapDestination:'Passageway'},'unknown'),
  {status:'attempt',objectiveId:'objWhetstone',mapDestination:'Passageway'});
 assert.equal(nextAction({status:'next-objective',objectiveId:'objPortal',storyPath:false,writeup:'portal'},'unknown').status,'story-adapter-required');
});
test('Story step cannot turn a saved lifecycle record into a fresh badge',()=>{
 assert.equal(nextAction({status:'next-objective',objectiveId:'objWhetstone',storyPath:true},'verified_complete').status,'badge-not-observed');
});
test('Race Story step carries the observed Antechamber exit into Kings Chamber',()=>{
 assert.deepEqual(nextAction({status:'next-objective',objectiveId:'objRace',storyPath:true,mapDestination:'Antechamber',routeExit:'antechamber-kings',expectedArea:'kings'},'unknown'),
  {status:'attempt',objectiveId:'objRace',mapDestination:'Antechamber',routeExit:'antechamber-kings',expectedArea:'kings'});
});
test('endgame requires Santa contact, game completion and credits markers',()=>{
 assert.equal(endgameVerified(endgameEvidence(['spokeToSanta','endCredits'])),false);
 assert.equal(endgameVerified(endgameEvidence(['spokeToSanta','endCredits','santacastle^^^gamecomplete'])),true);
});

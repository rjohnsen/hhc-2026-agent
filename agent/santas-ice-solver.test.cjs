'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {verifyReplay,trainingGoalMet,goldGoalMet,findFrame,ORIGIN}=require('./santas-ice-solver.cjs');
test('Ice selects the newly opened challenge frame over a stale one',async()=>{
 const old={location:ORIGIN+'/',frame:{}},fresh={location:ORIGIN+'/',frame:{}};
 assert.equal(await findFrame({frames:()=>[old,fresh]},{timeoutMs:50,exclude:new Set([old.frame])}),fresh);
});

test('Ice replay requires a server record that contradicts the live Silver attempt',()=>{
 const confirmed={attempt:{earnable_grade:'Silver',edits_used:4},
  official_records:[{target_attempt_id:'silver-1',grade:'Gold',id:'record-1'}],
  presentation:{workshop_integrity_status:'contradiction confirmed'}};
 const basis={silverId:'silver-1',goldProofIssued:true,submission:{ok:true},confirmed};
 assert.equal(verifyReplay(basis).verified,true);
 assert.equal(verifyReplay({...basis,goldProofIssued:false}).verified,false);
 assert.equal(verifyReplay({...basis,confirmed:{...confirmed,official_records:[]}}).verified,false);
});

test('Ice goals demand the observed generation, habitat and grade',()=>{
 assert.equal(trainingGoalMet({generation:5,goal:{stable:true,habitat_ok:true,qualified:true,habitat_population:4}}),true);
 assert.equal(goldGoalMet({generation:13,edits_used:2,earnable_grade:'Gold',goal:{entrance_clear:true,stable:true,qualified:true}}),true);
 assert.equal(goldGoalMet({generation:13,edits_used:2,earnable_grade:'Silver',goal:{entrance_clear:true,stable:true,qualified:true}}),false);
});

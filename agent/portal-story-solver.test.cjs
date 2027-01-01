'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {acceptedLevel}=require('./portal-story-solver.cjs');

test('Portal requires server acceptance for the exact level',()=>{
 assert.equal(acceptedLevel({reply:{accepted:true},issuedHighest:8},8),true);
 assert.equal(acceptedLevel({reply:{accepted:true},issuedHighest:7},8),false);
 assert.equal(acceptedLevel({reply:{accepted:false},issuedHighest:8},8),false);
});

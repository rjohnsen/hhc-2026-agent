'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isGate,isInstance,checkedUrl,traceMask,safetyIsArmed}=require('./frostlink-solver.cjs');
const page=url=>({url:()=>url});

test('FrostLink solver refuses an unrelated host or cross-origin action',()=>{
 const live=page('https://frostlink-test.gx.holidayhackchallenge.com/access/');
 assert.equal(isInstance(live),true);
 assert.equal(isGate(page('https://gatexor.2026.holidayhackchallenge.com/timey-whimey')),true);
 assert.equal(isInstance(page('https://other-test.gx.holidayhackchallenge.com/')),false);
 assert.equal(checkedUrl(live,'/employee'),'https://frostlink-test.gx.holidayhackchallenge.com/employee');
 assert.throws(()=>checkedUrl(live,'https://example.com/employee'),/path invalid/);
 assert.throws(()=>checkedUrl(live,'/employee?token=x'),/path invalid/);
 assert.throws(()=>checkedUrl(page('https://example.com/'),'/employee'),/host mismatch/);
});
test('FrostLink PCB trace labels become direction masks',()=>{
 assert.equal(traceMask('Trace directions north, east. Powered.'),3);
 assert.equal(traceMask('Trace directions south, west.'),12);
});
test('FrostLink safety control distinguishes Armed from Disarmed',()=>{
 assert.equal(safetyIsArmed('SAFETY 01\nFIRMWARE COHORT\nDisarmed'),false);
 assert.equal(safetyIsArmed('SAFETY 01\nFIRMWARE COHORT\nArmed'),true);
});

'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {options,getReportPath,checkAcceptance}=require('./portal-batch-run.cjs');
test('batch defaults from level 1 to 99',()=>{const p=options([]);assert.equal(p.from,1);assert.equal(p.to,99);assert.equal(p.delayMs,20)});
test('range validation',()=>{assert.throws(()=>options(['--from','50','--to','40']));assert.throws(()=>options(['--to','100']));assert.throws(()=>options(['--from','0']));assert.equal(options(['--from','9']).from,9)});
test('delays 0 to 1000 parse',()=>{assert.equal(options(['--delay-ms','0']).delayMs,0);assert.equal(options(['--delay-ms','1']).delayMs,1);assert.equal(options(['--delay-ms','10']).delayMs,10);assert.throws(()=>options(['--delay-ms','1001']))});
test('flags and podium safety',()=>{const p=options(['--require-podium','--pause-ms','200']);assert.equal(p.requirePodium,true);assert.equal(p.pauseMs,200)});
test('report path from controller output',()=>assert.equal(getReportPath('Saved: C:\\devel\\runs\\controller.json\n'),'C:\\devel\\runs\\controller.json'));
test('acceptance sanity',()=>{assert.doesNotThrow(()=>checkAcceptance({status:'server-accepted',accepted:true,issuedHighest:19},20));assert.throws(()=>checkAcceptance({status:'server-accepted',accepted:true,issuedHighest:18},20));assert.throws(()=>checkAcceptance({status:'timeout',accepted:false},20))});

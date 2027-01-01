'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {HOST,couponFromConfig,jaredBriefingReady}=require('./nemetwiist-solver.cjs');

test('NemetwIISt host scope rejects lookalikes',()=>{
 assert.equal(HOST.test('nemetwiist-instance.gx.holidayhackchallenge.com'),true);
 assert.equal(HOST.test('nemetwiist-instance.gx.holidayhackchallenge.com.invalid'),false);
});
test('coupon comes only from a live-shaped operations configuration response',()=>{
 const output='[+] RCE confirmado: NEMESIS_OK\n{\n  "coupon": "WINTERCODE2026",\n  "flag": "PLACEHOLDER"\n}';
 assert.equal(couponFromConfig(output),'WINTERCODE2026');
 assert.throws(()=>couponFromConfig('"coupon":"NO"'),/unavailable/);
 assert.throws(()=>couponFromConfig('"flag":"WINTERCODE2026"'),/unavailable/);
});
test('Jared briefing can be verified by successful dialogue and the live Story terminal',()=>{
 const scene={area:'approach',progression:{tokens:[]},terminals:[{id:'termNemetwiist'}]};
 assert.equal(jaredBriefingReady(scene,{status:'complete'}),true);
 assert.equal(jaredBriefingReady(scene,{status:'blocked'}),false);
 assert.equal(jaredBriefingReady({...scene,terminals:[]},{status:'complete'}),false);
});

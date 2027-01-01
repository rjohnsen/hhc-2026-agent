'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {collect,fingerprint,bounded}=require('./dialogue-cycle.cjs');
function harness(texts,opts={}){let i=0,calls=0;const records=[],checkpoints=[];return {records,checkpoints,get calls(){return calls;},run:()=>collect({advance:async()=>{calls++},read:async()=>({speaker:'NPC',text:texts[Math.min(i++,texts.length-1)]}),record:async(d,hash)=>{records.push(d.text);return {...d,hash};},checkpoint:async(r)=>checkpoints.push(structuredClone(r)),...opts})};}
test('repeating final line terminates after three known observations',async()=>{const h=harness(['A','B','B','B','B']);const r=await h.run();assert.equal(r.status,'repetition-detected');assert.equal(r.interactions,5);assert.deepEqual(h.records,['A','B']);});
test('cycles A B C A B C terminate without duplicate screenshots',async()=>{const h=harness(['A','B','C','A','B','C']);const r=await h.run();assert.equal(r.status,'repetition-detected');assert.equal(r.interactions,6);assert.deepEqual(h.records,['A','B','C']);});
test('a new message resets consecutive repeats',async()=>{const h=harness(['A','A','A','B','B','B','B']);const r=await h.run();assert.equal(r.interactions,7);assert.deepEqual(h.records,['A','B']);});
test('interaction cap is incomplete, not exhaustion',async()=>{const h=harness(['A','B','C'],{maxInteractions:2});const r=await h.run();assert.equal(r.status,'incomplete');assert.equal(r.interactions,2);});
test('already open message is read without counting a click',async()=>{const h=harness(['A','A','A','A'],{initial:true});const r=await h.run();assert.equal(r.observations,4);assert.equal(h.calls,3);});
test('failure preserves partial findings',async()=>{let n=0;const h=harness(['A'],{advance:async()=>{if(n++)throw Error('no response');}});const r=await h.run();assert.equal(r.status,'blocked');assert.equal(r.unique.length,1);assert.equal(h.checkpoints.at(-1).error,'no response');});
test('whitespace normalization preserves distinct wording',()=>{assert.equal(fingerprint(' A\n B '),fingerprint('A B'));assert.notEqual(fingerprint('A B'),fingerprint('A C'));});
test('limits are validated',()=>{assert.equal(bounded(undefined,20,100),20);assert.throws(()=>bounded('0',20,100));assert.throws(()=>bounded('101',20,100));});

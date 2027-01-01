'use strict';const {test}=require('node:test'),assert=require('node:assert/strict');
const {opts,parse,packetType,rewriteLevelState}=require('./portal-worldsync-probe.cjs');
function vi(n){const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b);}while(n);return Buffer.from(a)}
function fld(n,b){return Buffer.concat([vi(n*8+2),vi(b.length),b]);}
function initial(){const data={level_index:0,level_count:9,level_name:'First Steps',seal:{k:1},other:'keep'};return fld(12,Buffer.concat([fld(2,Buffer.from('0:1')),fld(3,Buffer.from('__level_state__')),fld(10,Buffer.from(JSON.stringify(data)))]));}
test('packet 12 is WorldSync',()=>assert.equal(packetType(initial()),12));
test('dry-run preserves original and identifies metadata',()=>{const p=initial();const r=rewriteLevelState(p,{active:false});assert.equal(r.kind,'ready');assert.equal(r.toIndex,9);});
test('active mutation changes only level_index and level_count, keeps token',()=>{const r=rewriteLevelState(initial(),{active:true});assert.equal(r.kind,'mutated');const inner=parse(parse(r.bytes)[0].payload);const obj=JSON.parse(Buffer.from(inner.find(x=>x.n===10).payload).toString());assert.equal(obj.level_index,9);assert.equal(obj.level_count,10);assert.equal(obj.other,'keep');assert.equal(Buffer.from(inner.find(x=>x.n===2).payload).toString(),'0:1');});
test('non-WorldSync passes through',()=>assert.equal(rewriteLevelState(fld(2,Buffer.alloc(0)),{active:true}).kind,'not-worldsync'));
test('unexpected level index is rejected',()=>{const x=initial();const f=parse(x)[0],a=parse(f.payload);const payload=Buffer.from(JSON.stringify({level_index:2,level_count:9}));const changed=fld(12,Buffer.concat(a.map(v=>v.n===10?fld(10,payload):Buffer.from(v.raw))));assert.equal(rewriteLevelState(changed,{active:true}).kind,'unexpected-base')});
test('bad seconds rejected',()=>assert.throws(()=>opts(['--seconds','3']),/seconds/));

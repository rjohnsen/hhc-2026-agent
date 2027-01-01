'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {decode,parseArgs}=require('./portal-room-audit.cjs');
const vi=n=>{let a=[];while(n>=128){a.push((n&127)|128);n=Math.floor(n/128);}a.push(n);return Buffer.from(a)};
const field=(n,x)=>Buffer.concat([vi(n*8+2),vi(x.length),x]);const packet=(n,b)=>field(n,b);
test('CreateRoom has no data',()=>assert.deepEqual(decode(packet(2,Buffer.alloc(0))),{type:'create_room',payloadBytes:0}));
test('WorldSync exposes only non-secret level metadata',()=>{const payload={level_index:9,level_count:9,level_name:'synthetic',progress_token:'secret',seal:{m:1000}};const w=Buffer.concat([field(2,Buffer.from('9:1')),field(3,Buffer.from('__level_state__')),field(10,Buffer.from(JSON.stringify(payload)))]);const r=decode(packet(12,w));assert.equal(r.levelIndex,9);assert.equal(r.levelCount,9);assert.equal(r.hasProgressToken,true);assert.equal(JSON.stringify(r).includes('secret'),false);});
test('Arguments bounded',()=>{assert.equal(parseArgs(['--seconds','45']).seconds,45);assert.throws(()=>parseArgs(['--seconds','0']));});

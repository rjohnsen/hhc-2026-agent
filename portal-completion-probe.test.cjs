'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const p=require('./portal-completion-probe.cjs');const {decode}=require('./portal-ws-observer.cjs');
test('packet is valid level-complete request 16',()=>{const buf=p.completePacket('1:2',1,{x:9.25,y:4,z:-8.5});const d=decode(buf);assert.equal(d.type,'level_complete_request');assert.equal(d.levelIndex,1);assert.deepEqual(d.position,{x:9.25,y:4,z:-8.5});});
test('rejects injection on different levels',()=>{assert.throws(()=>p.completePacket('1:2',9,{x:1,y:2,z:3}),/level 1/);});
test('decodes seal with deterministic level token',()=>{const token='1:2',index=1,scale=1000,src={x:12.5,y:3,z:-22,radius:4};let key=173;for(const c of token)key=(key*31+c.codePointAt(0))%1000003;key+=index*4099;const seal={m:scale,v:[src.x*scale+key,src.y*scale+key+7919,src.z*scale+key+15838],r:src.radius*scale+key+23757};assert.deepEqual(p.decodeSeal(token,index,seal),src);});
test('distance is Euclidean',()=>{assert.equal(p.distance({x:1,y:2,z:3},{x:4,y:6,z:3}),5);});

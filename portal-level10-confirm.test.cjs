'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frame,checkSnapshot,parseOptions}=require('./portal-level10-confirm.cjs');
const now=Date.now();
const good={worldHook:true,progressHook:true,socketOpen:true,sameSocket:true,worldStatus:'sent-modified-worldsync',
 modifiedLevel:9,modifiedCount:10,lastModifiedAt:now-2000,originalLevel:0,levelAt:now-2000,
 tokenPresent:true,tokenFormatValid:true,playerAgeSec:0,alreadySent:false,errors:null};
test('dry-run default',()=>assert.equal(parseOptions([]).send,false));
test('active requires --send-once',()=>assert.equal(parseOptions(['--send-once']).send,true));
test('correct known room accepted',()=>assert.equal(checkSnapshot(good,now),null));
test('different socket rejected',()=>assert.match(checkSnapshot({...good,sameSocket:false},now),/matching open socket/));
test('incorrect claimed level rejected',()=>assert.match(checkSnapshot({...good,modifiedLevel:8},now),/modified WorldSync/));
test('stale announcement rejected',()=>assert.match(checkSnapshot({...good,lastModifiedAt:now-7500000,levelAt:now-7500000},now),/older than/));
test('used one-shot rejected',()=>assert.match(checkSnapshot({...good,alreadySent:true},now),/already sent/));
test('stale player rejected',()=>assert.match(checkSnapshot({...good,playerAgeSec:10},now),/fresh PlayerState/));
test('packet contains outer field 16',()=>{const b=frame('0:1',9,{x:0.04,y:4.278,z:-17.047});assert.deepEqual([...b.subarray(0,2)],[0x82,0x01]);assert.ok(b.length>15)});
test('invalid token rejected',()=>assert.throws(()=>frame('not-a-token',9,{x:0,y:0,z:0}),/invalid completion inputs/));

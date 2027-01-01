'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {options,preflight}=require('./portal-extra-level-probe.cjs');
function fixture(now=Date.now()){const token='0:1',level=0,key=[...token].reduce((a,c)=>(a*31+c.codePointAt(0))%1000003,173);return {hasHook:true,socketOpen:true,socketState:1,connectionEpoch:0,used:false,finalVerified:false,level:{level,token,at:now,seal:{v:[key+20000,key+7919+10000,key+15838-30000],m:1000,r:key+23757+4000}},player:{x:40,y:5,z:40,at:now}};}
test('dry-run default; explicit --send-once',()=>{assert.equal(options([]).active,false);assert.equal(options(['--send-once']).active,true);assert.throws(()=>options(['--send']),/send-once/);});
test('valid preflight on authentic unspent base level',()=>{const now=Date.now(),a=preflight(fixture(now),now);assert.equal(a.baseLevel,0);assert.equal(a.exit.radius,4);assert.equal(a.exit.x,20);assert.equal(a.exit.y,10);assert.equal(a.exit.z,-30);assert.ok(a.distance>9);});
test('refuses closed socket',()=>{const f=fixture();f.socketOpen=false;assert.throws(()=>preflight(f),/not open/);});
test('refuses final-confirmed tab',()=>{const f=fixture();f.finalVerified=true;assert.throws(()=>preflight(f),/NEW private room/);});
test('refuses previously used token',()=>{const f=fixture();f.used=true;assert.throws(()=>preflight(f),/already used/);});
test('refuses stale player data',()=>{const n=Date.now(),f=fixture(n);f.player.at=n-6000;assert.throws(()=>preflight(f,n),/too old/);});
test('refuses stale level data',()=>{const n=Date.now(),f=fixture(n);f.level.at=n-121000;assert.throws(()=>preflight(f,n),/too old/);});
test('refuses level 9 base without real level_state',()=>{const f=fixture();f.level.level=9;assert.throws(()=>preflight(f),/Unexpected base/);});

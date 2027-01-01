'use strict';const {test}=require('node:test');const assert=require('node:assert/strict');const {opts}=require('./portal-leaderboard-check.cjs');
test('default leaderboard level 10',()=>assert.equal(opts([]).level,10));
test('validates leaderboard level',()=>assert.throws(()=>opts(['--level','100'])));
test('optional read only refresh and player match',()=>{const o=opts(['--level','11','--player','example-player','--refresh']);assert.equal(o.level,11);assert.equal(o.player,'example-player');assert.equal(o.refresh,true)});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {collectContexts,isHumanLabel}=require('./orientation.cjs');
test('context discovery includes permitted challenge popup and excludes unrelated browser tab',async()=>{
 const make=(url,frames)=>({url:()=>url,frames:()=>frames.map(u=>({url:()=>u}))});
 const game=make('https://2026.holidayhackchallenge.com/', ['https://2026.holidayhackchallenge.com/']);
 const popup=make('https://orientation.2026.holidayhackchallenge.com/start', ['https://orientation.2026.holidayhackchallenge.com/start','about:blank']);
 const unrelated=make('https://example.org/', ['https://example.org/']);
 game.context=()=>({pages:()=>[game,popup,unrelated]});
 assert.deepEqual((await collectContexts(game)).map(f=>f.url()),['https://2026.holidayhackchallenge.com/','https://orientation.2026.holidayhackchallenge.com/start','about:blank']);
});
test('human challenge labels are explicitly scoped',()=>{
 assert.equal(isHumanLabel('I am human'),true);
 assert.equal(isHumanLabel('HumanCHECK'),true);
 assert.equal(isHumanLabel('Shop now'),false);
});

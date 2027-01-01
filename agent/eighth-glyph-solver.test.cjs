'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {prerequisites}=require('./eighth-glyph-solver.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');

test('altar requires all seven independently recorded translations',()=>{
 const seven=Array.from({length:7},(_,i)=>`hieroglyph${i+1}Translated`);
 assert.deepEqual(prerequisites(seven),{complete:true,count:7});
 assert.deepEqual(prerequisites(seven.slice(0,6)),{complete:false,count:6});
});

test('altar adapter discovers only the live Queen altar and Angel',async()=>{
 const adapter=defaultRegistry().forObjective('objAltar');
 assert.equal(adapter.capabilities.solutionOrigin,'reference-assisted');
 const game={locator:()=>({count:async()=>1})};
 const state=async()=>({area:'queens',npcs:[{id:'angelcandysalt-editor-c46dae129f'}]});
 assert.equal((await adapter.discover({game,state})).status,'found');
 assert.equal((await adapter.discover({game,state:async()=>({area:'corridor',npcs:[{id:'angelcandysalt-editor-c46dae129f'}]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game,state:async()=>({area:'queens',npcs:[]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game:{locator:()=>({count:async()=>0})},state})).status,'story-surfaces-not-unique');
});

test('altar technical verification requires transition and badge as separate observations',async()=>{
 const verify=defaultRegistry().forObjective('objAltar').verifyTechnicalCompletion;
 const complete={status:'technical-complete',sevenTranslationsObserved:true,transitionObserved:true,badgeObserved:true};
 assert.equal((await verify(complete)).verified,true);
 assert.equal((await verify({...complete,transitionObserved:false})).verified,false);
 assert.equal((await verify({...complete,badgeObserved:false})).verified,false);
});

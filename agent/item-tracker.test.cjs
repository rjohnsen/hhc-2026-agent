'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {EXPECTED_ITEMS,mergeObservations}=require('./item-tracker.cjs');
const {readDiscoveryDOM}=require('./discovery-dom.cjs');

test('reference items are hints and never marked collected',()=>{
 assert.equal(EXPECTED_ITEMS.length,5);
 assert.ok(EXPECTED_ITEMS.find(x=>x.name.startsWith('Crumpled')).hint==='1337');
 assert.ok(EXPECTED_ITEMS.every(x=>x.status===undefined));
});
test('observed world item remains candidate, inventory is a separate state',()=>{
 const now='2026-12-06T10:00:00Z';
 const world={itemId:'test',location:'2,3',source:'world-dom',status:'candidate'};
 const inv={itemId:'test',source:'inventory-dom',status:'inventory-observed'};
 const a=mergeObservations(null,'approach',[world],now);
 assert.equal(Object.keys(a.items).length,1);
 assert.equal(Object.values(a.items)[0].status,'candidate');
 const b=mergeObservations(a,'approach',[inv],now);
 assert.equal(Object.keys(b.items).length,2);
 assert.ok(Object.values(b.items).some(x=>x.status==='inventory-observed'));
 assert.ok(Object.values(b.items).some(x=>x.status==='candidate'));
});
test('DOM reader is self-contained in browser execution context',()=>{
 const fn=vm.runInNewContext('('+readDiscoveryDOM.toString()+')');
 const empty={querySelector:()=>null,querySelectorAll:()=>[]};
 const value=fn(empty);
 assert.deepEqual(Array.from(value.itemCandidates),[]);
});
test('item candidate reader extracts ID and location without inventing pickup',()=>{
 const entity={classList:['ent','type-item','item-steakhouseBlueprints'],
   getAttribute:name=>name==='data-location'?'4,7':null,
   closest:()=>null, querySelector:()=>null,textContent:''};
 const doc={querySelector:()=>null,querySelectorAll:s=>s.includes('[data-item-id]')?[entity]:[]};
 const result=readDiscoveryDOM(doc);
 assert.equal(result.itemCandidates[0].itemId,'steakhouseBlueprints');
 assert.equal(result.itemCandidates[0].location,'4,7');
 assert.equal(result.itemCandidates[0].status,'candidate');
});

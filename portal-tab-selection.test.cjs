'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {selectProgressPortal}=require('./portal-auto-run.cjs');
const base='https://portal.2026.holidayhackchallenge.com/';
function mock(highest,tokenPresent=true){
 const page={closed:false,url:()=>base,close:async()=>{page.closed=true},evaluate:async()=>({highest,tokenPresent})};
 return page;
}
test('one healthy Portal tab is selected',async()=>{const p=mock(24);assert.equal(await selectProgressPortal({pages:()=>[p]},{cleanup:true}),p);assert.equal(p.closed,false)});
test('select highest bridge and close only lower bridge',async()=>{const old=mock(23),current=mock(24);assert.equal(await selectProgressPortal({pages:()=>[old,current]},{cleanup:true}),current);assert.equal(old.closed,true);assert.equal(current.closed,false)});
test('equal bridges are ambiguous: preserve both tabs',async()=>{const a=mock(24),b=mock(24);await assert.rejects(()=>selectProgressPortal({pages:()=>[a,b]},{cleanup:true}),/Ambiguous/);assert.equal(a.closed,false);assert.equal(b.closed,false)});
test('invalid bridge tab is preserved and blocks automatic cleanup',async()=>{const a=mock(null,false),b=mock(24);await assert.rejects(()=>selectProgressPortal({pages:()=>[a,b]},{cleanup:true}),/no readable bridge/);assert.equal(a.closed,false);assert.equal(b.closed,false)});

'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {exactRow,httpCode,HOST,serviceLink}=require('./prishing-solver.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');

test('Prishing terminal checks require exact output and the latest HTTP response',()=>{
 assert.equal(exactRow(['echo TARGET_ROWS=1','TARGET_ROWS=1'],'TARGET_ROWS=1'),true);
 assert.equal(exactRow(['echo TARGET_ROWS=1'],'TARGET_ROWS=1'),false);
 assert.equal(httpCode(['HTTP=302 REDIRECT=/admin','HTTP=200']),'200');
 assert.equal(HOST.test('prishing-current.gx.holidayhackchallenge.com'),true);
 assert.equal(HOST.test('untrusted.example.com'),false);
});
test('Prishing locates monitoring and Graph links in their respective sections',async()=>{
 let open=false;
 const link={count:async()=>1,isVisible:async()=>open,waitFor:async()=>{if(!open)throw Error('hidden');}};
 const bookmarks={count:async()=>1,click:async()=>{open=true;}};
 const page={locator:selector=>selector==='a[href="#/services"]'?{first:()=>bookmarks}:link};
 assert.equal(await serviceLink(page,'http://example.test:5000/admin'),link);
 open=false;
 const graphPage={locator:selector=>selector==='a[href="#/bookmarks"]'?{first:()=>bookmarks}:link};
 assert.equal(await serviceLink(graphPage,'http://example.test:8083/explorer'),link);
});

test('Prishing Story adapter requires unique terminal and NPC and all technical gates',async()=>{
 const adapter=defaultRegistry().forObjective('objPrishing');
 assert.equal(adapter.capabilities.solutionOrigin,'reference-assisted');
 const scene={area:'command',terminals:[{id:'termPrishing'}],npcs:[{id:'tinselupatree-editor-75f61f754c'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,npcs:[]})})).status,'story-surfaces-not-unique');
 const result={status:'technical-complete',networkScanObserved:true,printerLoginObserved:true,logTargetObserved:true,printAccepted:true,deviceAuthorised:true,profileVerified:true,messageRecovered:true,flagFormatVerified:true,submission:{status:'accepted'}};
 assert.equal((await adapter.verifyTechnicalCompletion(result)).verified,true);
 assert.equal((await adapter.verifyTechnicalCompletion({...result,deviceAuthorised:false})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({...result,submission:{status:'answer-unverified'}})).verified,false);
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {activateTerminal}=require('./orientation.cjs');
function stubPage(matches,{opens=true,alreadyOpen=false,child=true,occluded=false}={}){
 let clicks=0;
 const terminalNodes=matches.map(x=>{
  const hit={className:'clicky-bit '+x.id,getBoundingClientRect(){return {x:90,y:90,width:20,height:20};}};
  const terminal={isConnected:true,className:'ent type-terminal terminal-'+x.id,dataset:{location:x.location},classList:{contains:name=>name==='terminal-'+x.id},getBoundingClientRect(){return {x:80,y:80,width:40,height:40};},contains(node){return node===hit||node===terminal;},querySelector(selector){return child&&selector==='.clicky-bit.'+x.id?hit:null;}};
  hit.parentElement=terminal;return terminal;
 });
 const oldDoc=global.document,oldW=global.innerWidth,oldH=global.innerHeight;
 global.document={elementFromPoint:()=>occluded?null:terminalNodes.find(t=>t.querySelector('.clicky-bit.'+matches.find(m=>m.location===t.dataset.location)?.id))?.querySelector('.clicky-bit.'+matches[0]?.id)||terminalNodes[0]};
 global.innerWidth=500;global.innerHeight=500;
 const page={
  locator:()=>({evaluateAll:async(fn,expected)=>fn(terminalNodes,expected)}),
  mouse:{click:async()=>{clicks++;}},waitForTimeout:async()=>{},
  evaluate:async()=>({modalVisible:alreadyOpen||(clicks>0&&opens),iframePresent:alreadyOpen||(clicks>0&&opens),challengeHost:alreadyOpen||(clicks>0&&opens)?'orientation.2026.holidayhackchallenge.com':null}),
  get clicked(){return clicks;},cleanup(){global.document=oldDoc;global.innerWidth=oldW;global.innerHeight=oldH;}
 };return page;
}
const options={screenshot:async()=>'/tmp/test.png',record:async()=>{}};
async function caseRun(matches,opts={}){const page=stubPage(matches,opts);try{return {page,result:await activateTerminal(page,{id:'termOrientation',x:7,y:2},options),clicks:page.clicked};}finally{page.cleanup();}}
test('real pointer click on exact terminal and verify modal',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'}]);assert.equal(clicks,1);assert.equal(result.status,'opened');});
test('refuse ambiguous terminals',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'},{id:'termOrientation',location:'7,2'}]);assert.equal(result.status,'blocked');assert.equal(clicks,0);});
test('refuse incorrect terminal',async()=>{const {result,clicks}=await caseRun([{id:'termOther',location:'7,2'}]);assert.equal(result.status,'blocked');assert.equal(clicks,0);});
test('do not claim opened when no modal appeared',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'}],{opens:false});assert.equal(clicks,1);assert.equal(result.status,'blocked');});
test('refuse missing hit surface',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'}],{child:false});assert.equal(clicks,0);assert.equal(result.status,'blocked');});
test('refuse occluded terminal',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'}],{occluded:true});assert.equal(clicks,0);assert.match(result.reason,/unobscured/);});
test('reuse existing modal',async()=>{const {result,clicks}=await caseRun([{id:'termOrientation',location:'7,2'}],{alreadyOpen:true});assert.equal(clicks,0);assert.equal(result.status,'opened');});

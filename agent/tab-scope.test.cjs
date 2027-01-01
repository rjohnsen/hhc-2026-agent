'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const tabs=require('./tab-scope.cjs');

function page(id,url,events){return {id,url:()=>url,isClosed:()=>events.includes('closed:'+id),bringToFront:async()=>events.push('focused:'+id),close:async()=>events.push('closed:'+id)};}
test('nested challenge tabs take focus and cleanup never closes baseline or unrelated pages',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-tabs-'));
 try{
  const events=[];
  const game=page('game','https://2026.holidayhackchallenge.com/',events);
  const oldChallenge=page('old','https://hero.2026.holidayhackchallenge.com/',events);
  const unrelated=page('other','https://example.com/',events);
  const pages=[game,oldChallenge,unrelated];
  const context={pages:()=>pages};const identify=p=>p.id;
  assert.equal((await tabs.begin(context,root,{objectiveId:'objTest',identify})).existingTabs,3);
  const gate=page('gate','https://gatexor.2026.holidayhackchallenge.com/timey-whimey?id=secret',events);pages.push(gate);
  assert.equal((await tabs.focus(context,root,{identify})).location,'https://gatexor.2026.holidayhackchallenge.com/timey-whimey');
  const challenge=page('challenge','https://demo.gx.holidayhackchallenge.com/?id=secret',events);pages.push(challenge);
  assert.equal((await tabs.focus(context,root,{identify})).newChallengeTabs,2);
  const outside=page('outside-new','https://example.org/',events);pages.push(outside);
  const result=await tabs.cleanup(context,root,{identify});
  assert.equal(result.closedCount,2);
  assert.deepEqual(events,['focused:gate','focused:challenge','closed:challenge','closed:gate']);
  assert.equal((await tabs.status(context,root,{identify})).status,'no-active-tab-scope');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('an active scope cannot be silently overwritten',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-tabs-'));
 try{const context={pages:()=>[]};const identify=p=>p.id;await tabs.begin(context,root,{identify});await assert.rejects(()=>tabs.begin(context,root,{identify}),/already active/);await tabs.cleanup(context,root,{identify});}
 finally{await fs.rm(root,{recursive:true,force:true});}
});
test('release archives a scope without closing challenge tabs',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-tabs-'));
 try{
  const events=[],pages=[page('game','https://2026.holidayhackchallenge.com/',events)];
  const context={pages:()=>pages},identify=p=>p.id;
  await tabs.begin(context,root,{objectiveId:'objHHZ',identify});
  pages.push(page('other','https://whetstone.2026.holidayhackchallenge.com/',events));
  const result=await tabs.release(context,root,{identify});
  assert.equal(result.preservedChallengeTabs,1);
  assert.deepEqual(events,[]);
  assert.equal((await tabs.status(context,root,{identify})).status,'no-active-tab-scope');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('focus prefers a nested tab even when browser page order puts its parent last',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-tabs-'));
 try{
  const events=[],game=page('game','https://2026.holidayhackchallenge.com/',events),pages=[game];
  const context={pages:()=>pages},identify=p=>({id:p.id,openerId:p.parent?.id||null});await tabs.begin(context,root,{identify});
  const gate=page('gate','https://gatexor.2026.holidayhackchallenge.com/timey-whimey',events);
  const child=page('child','https://demo.gx.holidayhackchallenge.com/',events);
  gate.parent=game;child.parent=gate;
  pages.push(child,gate);
  assert.equal((await tabs.focus(context,root,{identify})).location,'https://demo.gx.holidayhackchallenge.com/');
  await tabs.focus(context,root,{identify});
  assert.deepEqual(events,['focused:child']);
  await tabs.cleanup(context,root,{identify});
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

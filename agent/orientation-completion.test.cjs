'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {closingEvidence,persistCompletion,orientationSuccess,closeOrientationModal,executeWithSession}=require('./orientation.cjs');
const closing='You passed! Officially, verifiably, one hundred percent human.';
test('requires actual Jingle closing words, not just repeated initial dialogue',()=>{
 assert.equal(closingEvidence({unique:[{text:"The terminal's right there beside me."}]}).confirmed,false);
 assert.equal(closingEvidence({unique:[{text:closing,evidence:'screenshot.png'}]}).confirmed,true);
});
test('writes objective status only after NPC closing dialogue is observed',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-orientation-'));
 try{
  const no=await persistCompletion({dialogue:{unique:[{text:'Try the terminal.'}]},success:{confirmed:true},evidence:[]},dir);
  assert.equal(no.persisted,false);
  await assert.rejects(fs.access(path.join(dir,'world','objective-status.json')));
  const events=[];
  const yes=await persistCompletion({dialogue:{unique:[{text:closing,evidence:'jingle.png'}]},success:{confirmed:true},evidence:['after.png'],record:async(t,d)=>events.push({t,d})},dir);
  assert.equal(yes.persisted,true);
  const json=JSON.parse(await fs.readFile(yes.file,'utf8'));
  assert.equal(json['holiday-hack-orientation'].status,'verified');
  assert.deepEqual(json['holiday-hack-orientation'].evidence,['after.png','jingle.png']);
  assert.equal(events[0].t,'orientation_verified');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('resumption recognizes success only in the trusted Orientation frame',async()=>{
 const frame=(url,text)=>({url:()=>url,childFrames:()=>[],locator:()=>({innerText:async()=>text})});
 const trusted=frame('https://orientation.2026.holidayhackchallenge.com/?challenge=termOrientation','Verification successful. You are the only human here.');
 const manager={frames:()=>[{frame:trusted}]};
 const yes=await orientationSuccess(null,manager);
 assert.equal(yes.confirmed,true);
 const unrelated=frame('https://example.com/','Verification successful. You are the only human here.');
 assert.equal((await orientationSuccess(null,{frames:()=>[{frame:unrelated}]})).confirmed,false);
});
test('does not close unrelated challenge modal',async()=>{
 const page={locator:()=>({count:async()=>1}),evaluate:async()=>({challengeHost:'unrelated.example'})};
 const r=await closeOrientationModal(page,{screenshot:async()=>{throw Error('Must not screenshot');}});
 assert.equal(r.status,'blocked');
});
test('closes verified Orientation modal with keyboard despite pointer overlay',async()=>{
 const actions=[];
 const button={count:async()=>1,isVisible:async()=>true,
  press:async key=>actions.push(['press',key]),
  click:async()=>{throw Error('Pointer was intercepted by notification');}};
 const modal={count:async()=>1,locator:()=>button,waitFor:async opts=>actions.push(['wait',opts.state])};
 const page={locator:()=>modal,evaluate:async()=>({challengeHost:'orientation.2026.holidayhackchallenge.com'})};
 const result=await closeOrientationModal(page,{screenshot:async()=>'/evidence/closed.png',record:async()=>{}});
 assert.equal(result.status,'closed');
 assert.deepEqual(actions,[['press','Enter'],['wait','hidden']]);
});
test('established-player replay does not accept old Jingle dialogue as a new Orientation run',async()=>{
 let npcCalls=0;
 const page={evaluate:async()=>({modalVisible:false})};
 const result=await executeWithSession(page,{state:async()=>({area:'staging',terminals:[]}),
  navigate:async()=>{},talk:async()=>{npcCalls++;return {status:'dialogue-open',unique:[]};},
  screenshot:async()=>'',rehearsal:true},{});
 assert.equal(result.status,'blocked');
 assert.equal(result.reason,'terminal-not-identified');
 assert.equal(npcCalls,0);
});

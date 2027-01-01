'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {ChallengeAdapterRegistry,whetstoneAdapter}=require('./challenge-adapters.cjs');
const {runObjective}=require('./objective-orchestrator.cjs');
const lifecycle=require('./objective-lifecycle.cjs');

const temp=()=>fs.mkdtemp(path.join(os.tmpdir(),'hhc-orchestrator-'));
function fakeAdapter(overrides={}){return {id:'example',objectiveIds:['objExample'],capabilities:{},discover:async()=>({status:'found',surface:'fixture://challenge'}),execute:async()=>({status:'won'}),verifyTechnicalCompletion:async()=>({verified:true,method:'fixture',evidenceRef:'runs/fixture.json'}),verifyObjectiveCompletion:async()=>({npcContacted:true,objectiveVerified:true,method:'fixture marker'}),...overrides};}

test('drives a complete objective and persists every gate',async()=>{
 const root=await temp(),events=[];
 let npcChecks=0;
 const registry=new ChallengeAdapterRegistry([fakeAdapter({verifyObjectiveCompletion:async()=>{
  npcChecks++;
  if(npcChecks>1)throw Error('NPC dialogue was opened twice');
  return {npcContacted:true,objectiveVerified:true,method:'fixture marker'};
 }})]);
 const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Complete fixture challenge',recordEvent:async(type,data)=>events.push({type,data})});
 assert.equal(result.status,'verified-complete');
 const saved=await lifecycle.load(root,'objExample');
 assert.equal(saved.state,'verified_complete');
 assert.deepEqual(saved.history.map(x=>x.to),['discovered','understood','challenge_located','solving','technical_success','npc_return','verified_complete']);
 assert.equal(events.some(x=>x.type==='objective_technical_verification'),true);
 assert.equal(npcChecks,1);
});

test('stops before solving when challenge discovery is missing',async()=>{
 const root=await temp();
 const registry=new ChallengeAdapterRegistry([fakeAdapter({discover:async()=>({status:'missing'})})]);
 const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});
 assert.equal(result.status,'challenge-not-located');
 assert.equal((await lifecycle.load(root,'objExample')).state,'understood');
});

test('unverified UI selection is not accepted as a challenge surface',async()=>{const root=await temp(),registry=new ChallengeAdapterRegistry([fakeAdapter({discover:async()=>({status:'selection-unverified'})})]);const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});assert.equal(result.status,'challenge-not-located');assert.equal((await lifecycle.load(root,'objExample')).state,'understood');});

test('technical success cannot be inferred from adapter execution status',async()=>{
 const root=await temp();
 const registry=new ChallengeAdapterRegistry([fakeAdapter({execute:async()=>({status:'looks-good'}),verifyTechnicalCompletion:async()=>({verified:false})})]);
 const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});
 assert.equal(result.status,'technical-unverified');
 assert.equal((await lifecycle.load(root,'objExample')).state,'solving');
});

test('resumes after technical success and requires NPC verification',async()=>{
 const root=await temp();
 let calls=0;
 const adapter=fakeAdapter({execute:async()=>{calls++;return {status:'won'};},verifyObjectiveCompletion:async()=>({npcContacted:false,objectiveVerified:false})});
 const registry=new ChallengeAdapterRegistry([adapter]);
 let result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});
 assert.equal(result.status,'npc-return-required');
 assert.equal(calls,1);
 adapter.verifyObjectiveCompletion=async()=>({npcContacted:true,objectiveVerified:true,method:'later fixture marker'});
 result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});
 assert.equal(result.status,'verified-complete');
 assert.equal(calls,1);
});

test('historical Whetstone follow-up can finish a resumed lifecycle without exposing its marker',async()=>{
 const root=await temp();
 await fs.mkdir(path.join(root,'world','challenge-status'),{recursive:true});
 await fs.writeFile(path.join(root,'world','challenge-status','objWhetstone.json'),JSON.stringify({status:'challenge-win-observed',followup:{status:'npc-contacted',objectiveToken:true}}));
 let record=lifecycle.create('objWhetstone');
 for(const [state,evidence] of [['discovered',{source:'history'}],['understood',{objectiveSummary:'CLI Whetstone'}],['challenge_located',{surface:'historical run'}],['solving',{adapterId:'whetstone'}],['technical_success',{technicalVerified:true}]])record=lifecycle.transition(record,state,{evidence});
 await lifecycle.save(root,record);
 const registry=new ChallengeAdapterRegistry([whetstoneAdapter()]);
 const result=await runObjective(root,'objWhetstone',{registry,objectiveSummary:'CLI Whetstone',context:{root}});
 assert.equal(result.status,'verified-complete');
 const text=await fs.readFile(lifecycle.fileFor(root,'objWhetstone'),'utf8');
 assert.equal(text.includes('objectiveToken'),false);
});

test('CTF badge verification bypasses NPC return without bypassing completion evidence',async()=>{
 const root=await temp();
 const adapter=fakeAdapter({verifyObjectiveCompletion:async()=>({verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:true,method:'badge class'})});
 const registry=new ChallengeAdapterRegistry([adapter]);
 const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture'});
 assert.equal(result.status,'verified-complete');
 const saved=await lifecycle.load(root,'objExample');
 assert.equal(saved.history.some(event=>event.to==='npc_return'),false);
 assert.equal(saved.history.some(event=>event.to==='completion_check'),true);
});
test('Story bonus badge remains verifiable while missing NPC dialogue is recorded separately',async()=>{
 const root=await temp(),events=[];
 const adapter=fakeAdapter({verifyObjectiveCompletion:async()=>({verificationKind:'story-badge-no-npc',npcContacted:false,objectiveVerified:true,method:'live storefront and Story badge'})});
 const registry=new ChallengeAdapterRegistry([adapter]);
 const result=await runObjective(root,'objExample',{registry,objectiveSummary:'Fixture',recordEvent:async(type,data)=>events.push({type,data})});
 assert.equal(result.status,'verified-complete');
 assert.equal((await lifecycle.load(root,'objExample')).history.some(event=>event.to==='npc_return'),false);
 assert.equal(events.find(event=>event.type==='objective_npc_verification').data.npcContacted,false);
});


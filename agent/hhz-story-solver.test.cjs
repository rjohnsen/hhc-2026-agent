'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {playTournament,validateInitialSave}=require('./hhz-story-solver.cjs');
const {decodeSave}=require('./hhz-solver.cjs');

test('Holiday Hack Z rejects a checkpoint with previous Tournament wins',()=>{
 assert.throws(()=>validateInitialSave({saved_game_mode:'pve',player_character_state:{health:100},pve_wins:1}),/winless/);
});

test('Holiday Hack Z imports a fresh owned combat save and verifies server victory',async()=>{
 const calls=[];
 const page={evaluate:async(_fn,{path,body})=>{
  calls.push({path,body});
  if(path==='/api/save/owner-token')return {httpStatus:200,body:{ok:true,save_owner_token:'server-owned'}};
  if(path==='/api/save/import'){
   const save=decodeSave(body.save).data;
   assert.equal(save.save_owner_token,'server-owned');
   assert.equal(save.pve_wins,0);
   assert.equal(save.player_character_state.health,9999);
   return {httpStatus:200,body:{ok:true,ownership_verified:true,session_token:'import-session'}};
  }
  if(body.op==='new')return {httpStatus:200,body:{ok:true,state:{save:{saved_game_mode:'pve',pve_wins:0,player_character_state:{health:100}}}}};
  if(body.op==='begin')return {httpStatus:200,body:{ok:true,run_id:'r',battle_id:'b',turn_id:'t',state:{phase:'active',runtime:{player:{energy:100,current_quadrant:0},enemy:{id:'jack',current_quadrant:1}}}}};
  if(body.op==='turn')return {httpStatus:200,body:{ok:true,state:{phase:'won'},progression:{jack_defeated_verified:true,challenge_hacked_jack_verified:true,modified_save_imported:true,hhc_completion:'pending'},result:{log:[{actor:'player',type:'magic_hit',damage:9999}]}}};
  throw Error('Unexpected request');
 }};
 const result=await playTournament(page,{installationId:'installation',resourceId:'resource',token:'start-session'});
 assert.equal(result.status,'technical-complete');
 assert.equal(result.verification.verified,true);
 assert.deepEqual(calls.map(call=>call.path),['/api/save/owner-token','/api/pve','/api/save/import','/api/pve','/api/pve']);
 assert.equal(calls[3].body.session_token,'import-session');
 assert.equal(calls[4].body.action.action,'magic');
});

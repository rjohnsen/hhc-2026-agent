'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const h=require('./hhz-solver.cjs');

function checkpoint(){return {saved_game_mode:'pve',save_owner_token:'v1.server-issued',pve_wins:1,player_character_state:{id:'santa',health:1,max_health:100,energy:0},final_jack_player_start_state:{id:'santa',health:1}};}

test('HHZ save codec round trips and authenticates the compressed payload',()=>{const encoded=h.encodeSave(checkpoint());const decoded=h.decodeSave(encoded);assert.deepEqual(decoded.data,checkpoint());assert.equal(decoded.schema,1);});
test('HHZ decoder rejects tampering',()=>{const b=Buffer.from(h.encodeSave(checkpoint()),'base64');b[20]^=1;assert.throws(()=>h.decodeSave(b.toString('base64')),/signature/);});
test('checkpoint strengthening changes combat stats but preserves progression and ownership',()=>{const original=checkpoint(),changed=h.strengthenCheckpoint(original);assert.equal(changed.pve_wins,1);assert.equal(changed.save_owner_token,original.save_owner_token);assert.equal(changed.player_character_state.base_melee_damage,9999);assert.equal(changed.final_jack_player_start_state.super_damage,9999);assert.equal(original.player_character_state.base_melee_damage,undefined);});
test('checkpoint strengthening refuses unowned or synthetic menu saves',()=>{assert.throws(()=>h.strengthenCheckpoint({...checkpoint(),save_owner_token:''}),/ownership/);assert.throws(()=>h.strengthenCheckpoint({...checkpoint(),saved_game_mode:'menu'}),/Tournament/);});
test('turn policy charges when low and otherwise targets current enemy with magic',()=>{const state={runtime:{player:{energy:20,current_quadrant:2},enemy:{current_quadrant:4}}};assert.equal(h.chooseTurn(state).action,'charge');state.runtime.player.energy=25;assert.deepEqual(h.chooseTurn(state),{action:'magic',aim_quadrant:4,aim_quadrant_2:0,dodge_quadrant:0,move_quadrant:2});});
test('technical victory requires server-confirmed hacked Jack and a real damage event',()=>{const response={ok:true,state:{phase:'won'},progression:{jack_defeated_verified:true,challenge_hacked_jack_verified:true,modified_save_imported:true,hhc_completion:'pending'},result:{log:[{actor:'player',type:'magic_hit',damage:9999}]}};assert.equal(h.verifyChallengeVictory(response).verified,true);delete response.progression.modified_save_imported;assert.equal(h.verifyChallengeVictory(response).verified,false);});

'use strict';

const crypto=require('node:crypto');
const zlib=require('node:zlib');

const MAGIC=Buffer.from([0x48,0x48,0x5a,0x01]);
const SCHEMA=1;
const SIGNING_KEY='SaNtA-sNoWbAlL-jAcK-fRoSt-2026!';

function decodeSave(text,{key=SIGNING_KEY}={}){
 const envelope=Buffer.from(String(text).trim(),'base64');
 if(envelope.length<73||!envelope.subarray(0,4).equals(MAGIC))throw Error('Invalid HHZ save magic');
 if(envelope[4]!==SCHEMA)throw Error(`Unsupported HHZ save schema: ${envelope[4]}`);
 const length=envelope.readUInt32LE(5),end=9+length;
 if(end+64!==envelope.length)throw Error('HHZ payload length mismatch');
 const payload=envelope.subarray(9,end),signature=envelope.subarray(end).toString('ascii');
 const expected=crypto.createHmac('sha256',key).update(payload).digest('hex');
 if(signature.length!==64||!crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))throw Error('Invalid HHZ save signature');
 return {schema:envelope[4],data:JSON.parse(zlib.inflateSync(payload)),compressedLength:length,signature};
}

function encodeSave(data,{key=SIGNING_KEY}={}){
 const payload=zlib.deflateSync(Buffer.from(JSON.stringify(data)));
 const signature=crypto.createHmac('sha256',key).update(payload).digest('hex');
 const header=Buffer.alloc(9);MAGIC.copy(header);header[4]=SCHEMA;header.writeUInt32LE(payload.length,5);
 return Buffer.concat([header,payload,Buffer.from(signature)]).toString('base64');
}

function strengthenCheckpoint(input,{health=9999,energy=100,damage=9999}={}){
 const data=structuredClone(input);
 if(data.saved_game_mode!=='pve')throw Error('HHZ checkpoint is not Tournament mode');
 if(!data.save_owner_token)throw Error('HHZ checkpoint lacks Challenge ownership');
 if(!data.player_character_state||!Object.keys(data.player_character_state).length)throw Error('HHZ checkpoint lacks a selected fighter');
 const apply=state=>Object.assign(state,{health,max_health:health,energy,base_melee_damage:damage,base_ranged_damage:damage,super_damage:damage});
 apply(data.player_character_state);
 if(data.final_jack_player_start_state&&Object.keys(data.final_jack_player_start_state).length)apply(data.final_jack_player_start_state);
 return data;
}

function chooseTurn(state){
 const player=state?.runtime?.player,enemy=state?.runtime?.enemy;
 if(!player||!enemy)throw Error('Active HHZ runtime state required');
 const action=player.energy>=25?'magic':'charge';
 return {action,aim_quadrant:enemy.current_quadrant,aim_quadrant_2:0,dodge_quadrant:0,move_quadrant:player.current_quadrant};
}

function verifyChallengeVictory(response){
 const p=response?.progression||{},log=response?.result?.log||[];
 const hit=log.find(x=>x.actor==='player'&&x.type==='magic_hit'&&Number.isFinite(x.damage));
 return {
  verified:response?.ok===true&&response?.state?.phase==='won'&&p.jack_defeated_verified===true&&p.challenge_hacked_jack_verified===true&&p.modified_save_imported===true&&Boolean(hit),
  jackDefeated:p.jack_defeated_verified===true,
  modifiedSaveAccepted:p.modified_save_imported===true,
  challengeLinked:p.hhc_completion==='pending'||p.hhc_completion==='earned',
  damage:hit?.damage??null
 };
}

module.exports={MAGIC,SCHEMA,SIGNING_KEY,decodeSave,encodeSave,strengthenCheckpoint,chooseTurn,verifyChallengeVictory};

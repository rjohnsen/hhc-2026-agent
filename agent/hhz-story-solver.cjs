'use strict';

const {ChallengeSessionManager}=require('./challenge-session.cjs');
const {encodeSave,strengthenCheckpoint,chooseTurn,verifyChallengeVictory}=require('./hhz-solver.cjs');

const ORIGIN='https://hhz.2026.holidayhackchallenge.com';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function findPage(manager,{timeoutMs=12000}={}){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  const matches=manager.frames({challengeOnly:true}).filter(item=>{
   try{return new URL(item.location).origin===ORIGIN;}catch{return false;}
  });
  if(matches.length===1)return matches[0].page;
  if(matches.length>1)throw Error('Ambiguous Holiday Hack Z surfaces');
  await pause(100);
 }
 return null;
}

async function api(page,path,body){
 const result=await page.evaluate(async({path,body})=>{
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(path,{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
   return {httpStatus:response.status,body:await response.json().catch(()=>({}))};
  }finally{clearTimeout(timeout);}
 },{path,body});
 if(result.httpStatus!==200||result.body?.ok!==true)
  throw Error(`${path} rejected: HTTP ${result.httpStatus}, ${String(result.body?.error||'unknown').slice(0,100)}`);
 return result.body;
}

async function liveSession(page){
 const responsePromise=page.waitForResponse(response=>{
  try{return new URL(response.url()).pathname==='/api/session/start'&&response.request().method()==='POST';}
  catch{return false;}
 },{timeout:45000});
 await page.reload({waitUntil:'domcontentloaded',timeout:45000});
 const response=await responsePromise;
 const request=response.request().postDataJSON();
 const session=await response.json();
 if(response.status()!==200||session?.ok!==true||request?.session_policy!=='challenge'||
  typeof request.installation_id!=='string'||typeof request.hhc_resource_id!=='string'||
  typeof session.session_token!=='string')throw Error('Holiday Hack Z Challenge session was not established');
 return {installationId:request.installation_id,resourceId:request.hhc_resource_id,token:session.session_token};
}

function validateInitialSave(save){
 if(!save||save.saved_game_mode!=='pve'||!save.player_character_state||
  Number(save.pve_wins||0)!==0)throw Error('Expected a new, winless Tournament save');
}

async function playTournament(page,session,{record=async()=>{},maxBattles=8,maxTurns=50}={}){
 const owner=await api(page,'/api/save/owner-token',{installation_id:session.installationId});
 if(typeof owner.save_owner_token!=='string')throw Error('Server issued no save ownership token');
 let token=session.token;
 const first=await api(page,'/api/pve',{op:'new',mode:'pve',difficulty:'tactical',expanded:false,fighter_id:'santa',session_token:token});
 validateInitialSave(first.state?.save);
 const save=strengthenCheckpoint({...first.state.save,save_owner_token:owner.save_owner_token});
 const imported=await api(page,'/api/save/import',{
  hhc_resource_id:session.resourceId,installation_id:session.installationId,
  save:encodeSave(save),session_policy:'challenge',session_token:token
 });
 if(imported.ownership_verified!==true)throw Error('Server did not verify checkpoint ownership');
 token=imported.session_token||token;
 await record('hhz_owned_checkpoint_imported',{ownershipVerified:true,priorWins:0,method:'reference-assisted'});
 const battles=[];
 for(let number=0;number<maxBattles;number++){
  let response=await api(page,'/api/pve',{op:'begin',difficulty:'tactical',session_token:token});
  if(response.state?.phase!=='active')throw Error(`Tournament did not start combat: ${response.state?.phase||'unknown'}`);
  const enemy=String(response.state.runtime?.enemy?.id||'unknown');
  let turns=0,maxHit=0;
  while(response.state?.phase==='active'&&turns<maxTurns){
   response=await api(page,'/api/pve',{op:'turn',difficulty:'tactical',session_token:token,
    run_id:response.run_id,battle_id:response.battle_id,turn_id:response.turn_id,
    action:chooseTurn(response.state)});
   for(const entry of response.result?.log||[])if(entry.actor==='player'&&Number.isFinite(entry.damage))maxHit=Math.max(maxHit,entry.damage);
   turns++;
  }
  const battle={enemy,turns,phase:response.state?.phase||null,maxHit};
  battles.push(battle);
  await record('hhz_battle_observed',battle);
  if(verifyChallengeVictory(response).verified)return {status:'technical-complete',location:ORIGIN,
   verification:verifyChallengeVictory(response),battles,method:'reference-assisted'};
  if(response.state?.phase!=='won')throw Error(`Tournament stopped at ${enemy}: ${response.state?.phase||'unknown'}`);
 }
 return {status:'tournament-incomplete',location:ORIGIN,battles,method:'reference-assisted'};
}

async function solveHolidayHackZ(game,{activateChallenge,record=async()=>{}}={}){
 if(typeof activateChallenge!=='function')return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objHHZ',record}).start();
 try{
  let page=await findPage(manager,{timeoutMs:750});
  if(!page){
   const opened=await activateChallenge();
   if(!['terminal-clicked','selected'].includes(opened.status))return {status:'needs-challenge-open',activation:opened};
   page=await findPage(manager);
  }
  if(!page)return {status:'runtime-missing'};
  await page.bringToFront?.();
  const session=await liveSession(page);
  return playTournament(page,session,{record});
 }finally{await manager.stop();}
}

module.exports={ORIGIN,findPage,api,liveSession,validateInitialSave,playTournament,solveHolidayHackZ};

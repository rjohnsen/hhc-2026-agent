'use strict';

const crypto=require('node:crypto');
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const {installWorkerTransport}=require('../portal-worker-transport.cjs');
const controller=require('../portal-level-controller.cjs');
const {openCleanTab,waitForPortalMenu}=require('../portal-auto-run.cjs');

const ORIGIN='https://portal.2026.holidayhackchallenge.com';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function portalPages(manager){
 return manager.frames({challengeOnly:true}).filter(item=>{
  try{return new URL(item.location).origin===ORIGIN&&item.main;}catch{return false;}
 });
}

async function findPortal(manager,{timeoutMs=12000}={}){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  const pages=portalPages(manager);
  if(pages.length===1)return pages[0].page;
  if(pages.length>1)throw Error('Ambiguous Portal tabs');
  await pause(100);
 }
 return null;
}

async function bridgeHighest(page){
 return page.evaluate(()=>{
  try{const value=JSON.parse(sessionStorage.getItem('__hhcPortalProgressBridgeV1')||'null');
   return Number.isInteger(value?.highest)&&typeof value?.token==='string'&&value.token.length>10?value.highest:null;
  }catch{return null;}
 });
}

function acceptedLevel(snapshot,index){
 return snapshot?.reply?.accepted===true&&snapshot.issuedHighest===index;
}

async function playLevel(old,context,index,{record=async()=>{},readyTimeoutMs=60000}={}){
 const oldHighest=await bridgeHighest(old);
 if(index===0?oldHighest!==null:oldHighest!==index-1)
  throw Error(`Portal progress mismatch before level ${index+1}`);
 const {fresh}=await openCleanTab(old,context,{allowUnbridged:index===0});
 await fresh.bringToFront();
 await fresh.addInitScript(installWorkerTransport);
 await fresh.reload({waitUntil:'domcontentloaded',timeout:30000});
 const cfg={index,mode:'worker-complete',delayMs:20,runId:crypto.randomUUID()};
 await fresh.addInitScript(controller.pageInstall,cfg);
 const installed=await fresh.evaluate(controller.pageInstall,cfg);
 if(installed?.ok!==true)throw Error(`Portal controller not armed for level ${index+1}`);
 await waitForPortalMenu(fresh,{timeoutMs:readyTimeoutMs});
 const box=await fresh.locator('#canvas').boundingBox({timeout:5000});
 if(!box||box.width<100||box.height<100)throw Error('Portal canvas unavailable');
 const before=await fresh.evaluate(controller.pageSnapshot);
 if(before?.phase!=='armed'||before.events?.length)throw Error('Portal controller was not clean before room creation');
 await fresh.mouse.click(box.x+box.width*0.455,box.y+box.height*0.626);
 const deadline=Date.now()+90000;
 let snapshot=null;
 while(Date.now()<deadline){
  snapshot=await fresh.evaluate(controller.pageSnapshot);
  if(snapshot?.error||snapshot?.serverError)throw Error(`Portal level ${index+1} failed: ${String(snapshot.error||snapshot.serverError).slice(0,120)}`);
  if(acceptedLevel(snapshot,index)&&await bridgeHighest(fresh)===index)break;
  await pause(150);
 }
 if(!acceptedLevel(snapshot,index)||await bridgeHighest(fresh)!==index)
  throw Error(`Portal level ${index+1} lacked a server-accepted completion and new progress bridge`);
 const evidence={level:index+1,serverAccepted:true,issuedHighest:index,
  finalComplete:snapshot.reply?.finalComplete===true};
 await record('portal_story_level_accepted',evidence);
 // Only close a popup we created in an earlier iteration. The initial tab is
 // owned by the game and remains untouched.
 return {page:fresh,evidence};
}

async function playNineLevels(initial,{record=async()=>{},maxLevels=9}={}){
 if(!Number.isInteger(maxLevels)||maxLevels<1||maxLevels>9)throw Error('Portal level limit must be 1..9');
 const context=initial.context();
 let current=initial,owned=null;
 const levels=[];
 for(let index=0;index<maxLevels;index++){
  const result=await playLevel(current,context,index,{record});
  if(owned)await owned.close();
  current=result.page;owned=result.page;levels.push(result.evidence);
 }
 const final=levels.at(-1);
 return {status:maxLevels===9&&final.finalComplete?'technical-complete':'levels-accepted',
  location:ORIGIN+'/',levels,serverAccepted:levels.every(item=>item.serverAccepted),
  progressAdvanced:final.issuedHighest===maxLevels-1,finalComplete:final.finalComplete};
}

async function solvePortalStory(game,{activateChallenge,record=async()=>{}}={}){
 if(typeof activateChallenge!=='function')return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objPortal',record}).start();
 try{
  let page=await findPortal(manager,{timeoutMs:750});
  if(!page){
   const opened=await activateChallenge();
   if(!['terminal-clicked','selected'].includes(opened.status))return {status:'needs-challenge-open',activation:opened};
   page=await findPortal(manager);
  }
  if(!page)return {status:'runtime-missing'};
  return playNineLevels(page,{record});
 }finally{await manager.stop();}
}

module.exports={ORIGIN,portalPages,findPortal,bridgeHighest,acceptedLevel,playLevel,playNineLevels,solvePortalStory};

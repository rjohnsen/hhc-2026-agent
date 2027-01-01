'use strict';

const {ChallengeSessionManager}=require('./challenge-session.cjs');
const ORIGIN='https://jigsaw.2026.holidayhackchallenge.com';
const SIGNING_KEY='Pr377ySur37hisIsS3cur3';
const LEVEL=9;
const ELAPSED_MS=600000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const blockCount=levels=>Array.from({length:levels},(_,i)=>(i+1)**2).reduce((a,b)=>a+b,0);

function validElapsed(level,elapsedMs){
 const blocks=blockCount(level);
 return Number.isInteger(level)&&level>=2&&level<=9&&Number.isInteger(elapsedMs)&&elapsedMs>=blocks*2000&&elapsedMs<=blocks*5000;
}

async function findFrame(manager,{timeoutMs=12000}={}){
 const end=Date.now()+timeoutMs;
 while(Date.now()<end){
  const matches=manager.frames({challengeOnly:true}).filter(entry=>{
   try{return new URL(entry.location).origin===ORIGIN;}catch{return false;}
  });
  if(matches.length===1)return matches[0];
  if(matches.length>1)throw Error('Ambiguous Jigsaw frames');
  await sleep(100);
 }
 return null;
}

async function buildAndSubmit(frame){
 if(!validElapsed(LEVEL,ELAPSED_MS))throw Error('Invalid plausible completion time');
 return frame.evaluate(async({level,elapsedMs,keyText})=>{
  window.dispatchEvent(new CustomEvent('pyramid-speedrun',{detail:{levels:level}}));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const localLevel=document.querySelector('#levels')?.value??null;
  const localTimer=String(document.body?.innerText||'').match(/Time Left\s*([^\n]+)/i)?.[1]?.trim()||null;
  const localCompleted=String(localLevel)===String(level)&&/^Done$/i.test(localTimer||'');
  const encoder=new TextEncoder(),key=await crypto.subtle.importKey('raw',encoder.encode(keyText),{name:'HMAC',hash:'SHA-256'},false,['sign']),bytes=await crypto.subtle.sign('HMAC',key,encoder.encode(`${level}:${elapsedMs}`)),signature=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
  const response=await fetch('/api/level-result',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({level,elapsedMs,signature})}),data=await response.json().catch(()=>({}));
  return {ok:response.ok,status:response.status,accepted:data?.message==='wow, well done',message:typeof data?.message==='string'?data.message.slice(0,80):null,localLevel,localTimer,localCompleted};
 },{level:LEVEL,elapsedMs:ELAPSED_MS,keyText:SIGNING_KEY});
}

async function solveJigsaw(game,{ctfProvider,record=async()=>{},timeoutMs=12000}={}){
 if(!ctfProvider)return {status:'ctf-provider-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objJigsaw',record}).start();
 try{
  let found=await findFrame(manager,{timeoutMs:750});
  if(!found){
   const opened=await ctfProvider.openTerminal('objJigsaw');
   if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};
   found=await findFrame(manager,{timeoutMs});
  }
  if(!found)return {status:'runtime-missing'};
  const result=await buildAndSubmit(found.frame);
  return result.accepted?{status:'technical-complete',serverAccepted:true,level:LEVEL,elapsedMs:ELAPSED_MS}:{status:'submission-rejected',httpStatus:result.status,message:result.message};
 }finally{await manager.stop();}
}

async function solveJigsawStory(game,{activateChallenge,record=async()=>{},timeoutMs=12000}={}){
 if(typeof activateChallenge!=='function')return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objJigsaw',record}).start();
 try{
  let found=await findFrame(manager,{timeoutMs:750}),activation=null;
  if(!found){
   activation=await activateChallenge();
   if(activation.status!=='terminal-clicked'&&activation.status!=='selected')return {status:'needs-challenge-open',activation};
   found=await findFrame(manager,{timeoutMs});
  }
  if(!found)return {status:'runtime-missing'};
  await found.page?.bringToFront?.();
  const result=await buildAndSubmit(found.frame);
  const evidence={accepted:result.accepted===true,httpStatus:result.status,message:result.message,level:LEVEL,elapsedMs:ELAPSED_MS,
   localLevel:result.localLevel,localTimer:result.localTimer,localCompletionObserved:result.localCompleted===true};
  await record('jigsaw_story_submission',evidence);
  if(!(result.accepted&&result.ok))
   return {status:'submission-rejected',httpStatus:result.status,message:result.message,
    localCompletionObserved:result.localCompleted===true,location:ORIGIN};
  return {status:'technical-complete',serverAccepted:true,level:LEVEL,elapsedMs:ELAPSED_MS,location:ORIGIN,
   localCompletionObserved:result.localCompleted===true,localLevel:result.localLevel,localTimer:result.localTimer,
   serverMessage:result.message,activation};
 }finally{await manager.stop();}
}

module.exports={ORIGIN,SIGNING_KEY,LEVEL,ELAPSED_MS,blockCount,validElapsed,findFrame,buildAndSubmit,solveJigsaw,solveJigsawStory};

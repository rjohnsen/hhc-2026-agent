'use strict';

const {ChallengeSessionManager}=require('./challenge-session.cjs');
const {createHash}=require('node:crypto');

const ORIGIN='https://sarif.2026.holidayhackchallenge.com';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function replaceExactly(source,needle,replacement,label){
 const parts=source.split(needle);
 if(parts.length!==2)throw Error(`Expected exactly one ${label}; found ${parts.length-1}`);
 return parts[0]+replacement+parts[1];
}

function remediateSource(source){
 if(typeof source!=='string'||!source.trim())throw Error('SARIF source is empty');
 let fixed=replaceExactly(source,'SECRET_KEY = "santaIsReal2024!"','SECRET_KEY = os.environ["SECRET_KEY"]','hardcoded SECRET_KEY');
 fixed=replaceExactly(
  fixed,
  '    results = cursor.execute(\n        f"SELECT gift_name, sender FROM gifts WHERE recipient = \'{recipient}\'"\n    ).fetchall()',
  '    results = cursor.execute(\n        "SELECT gift_name, sender FROM gifts WHERE recipient = ?",\n        (recipient,),\n    ).fetchall()',
  'dynamic recipient query'
 );
 fixed=replaceExactly(
  fixed,
  '    os.system("echo Delivered to: " + location + " >> /var/log/sleigh.log")',
  '    with open("/var/log/sleigh.log", "a", encoding="utf-8") as log_file:\n        log_file.write(f"Delivered to: {location}\\n")',
  'shell-based delivery logger'
 );
 return fixed;
}

async function findFrame(manager,{timeoutMs=12000}={}){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  const matches=manager.frames({challengeOnly:true}).filter(entry=>{try{return new URL(entry.location).origin===ORIGIN;}catch{return false;}});
  if(matches.length===1)return matches[0];
  if(matches.length>1)throw Error('Ambiguous SARIF challenge frames');
  await sleep(100);
 }
 return null;
}

async function review(frame,source){
 return frame.evaluate(async code=>{
  const response=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
  const data=await response.json().catch(()=>({}));
  return {httpStatus:response.status,ok:response.ok,...data};
 },source);
}

async function solveSarif(game,{ctfProvider,activateChallenge,record=async()=>{},timeoutMs=12000}={}){
 if(!ctfProvider&&!activateChallenge)return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objSarif',record}).start();
 try{
  let found=await findFrame(manager,{timeoutMs:750});
  if(!found){
   const opened=ctfProvider?await ctfProvider.openTerminal('objSarif'):await activateChallenge();
   if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};
   found=await findFrame(manager,{timeoutMs});
  }
  if(!found)return {status:'runtime-missing'};
  const sourceData=await found.frame.evaluate(async()=>{const response=await fetch('/api/source');return {httpStatus:response.status,...await response.json()};});
  if(sourceData.httpStatus!==200)return {status:'source-unavailable',httpStatus:sourceData.httpStatus};
  const original=sourceData.original||sourceData.code;
  const fixed=remediateSource(original);
  const originalHash=createHash('sha256').update(original).digest('hex');
  const fixedHash=createHash('sha256').update(fixed).digest('hex');
  const result=await review(found.frame,fixed);
  const passed=Array.isArray(result.passed)?result.passed.map(item=>typeof item==='string'?item:item.id):[];
  const issues=Array.isArray(result.issues)?result.issues:[];
  if(result.ok&&result.success===true&&passed.length===3&&issues.length===0){
   await record('sarif_review_passed',{passed,originalHash,fixedHash});
   return {status:'technical-complete',success:true,passed,httpStatus:result.httpStatus,originalHash,fixedHash,location:ORIGIN};
  }
  return {status:'review-incomplete',success:result.success===true,passed,issues,httpStatus:result.httpStatus,error:result.error||null};
 }finally{await manager.stop();}
}

module.exports={ORIGIN,replaceExactly,remediateSource,findFrame,review,solveSarif};

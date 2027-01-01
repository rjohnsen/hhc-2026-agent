'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const tabs=require('./tab-scope.cjs');
const {REQUIRED,analyseDirectory}=require('./nemetwiist-soc-analysis.cjs');
const ORIGIN='https://nemetwiist-soc.2026.holidayhackchallenge.com';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function challengePage(game,{root,state,navigate}={}){
 const scope=await tabs.read(root),initial=new Set(scope?.initialIds||[]);
 const matches=(await tabs.inventory(game.context())).filter(item=>!scope||!initial.has(item.id)).map(item=>item.page).filter(page=>{
  try{return new URL(page.url()).origin===ORIGIN;}catch{return false;}
 });
 if(matches.length>1)return {status:'security-desk-tabs-ambiguous'};
 let page=matches[0];
 if(!page){
  const opened=await require('./snackey-solver.cjs').openStoryTerminal(game,{state,navigate,terminalId:'termNemetwiistSoc',origin:ORIGIN,timeoutMs:15000});
  if(opened.status!=='opened')return opened;page=opened.page;
 }
 await page.bringToFront();
 try{await page.getByRole('heading',{name:'The evidence locker',exact:true}).waitFor({state:'visible',timeout:15000});}
 catch{return {status:'security-desk-not-ready'};}
 return {status:'opened',page};
}

async function downloadEvidence(page,dir){
 if(new URL(page.url()).origin!==ORIGIN)throw Error('Security Desk origin untrusted');
 await fs.mkdir(dir,{recursive:true});
 for(const name of REQUIRED){
  const result=await page.evaluate(async filename=>{
   try{const response=await fetch(`/soc/evidence/${filename}`);return {ok:response.ok,text:response.ok?await response.text():''};}
   catch{return {ok:false,text:''};}
  },name);
  if(!result.ok||!result.text)throw Error(`Case evidence unavailable: ${name}`);
  await fs.writeFile(path.join(dir,name),result.text);
 }
 return {files:REQUIRED.length};
}

async function submitAnswers(page,answers){
 if(new URL(page.url()).origin!==ORIGIN)throw Error('Security Desk origin untrusted');
 for(let i=1;i<=5;i++){
  const input=page.locator(`input[name="q${i}"]`),answer=answers[`q${i}`];
  if(await input.count()!==1||typeof answer!=='string'||!answer)throw Error(`Case question ${i} unavailable`);
  await input.fill(answer);
 }
 const submit=page.locator('button').filter({hasText:/check my answers/i});
 if(await submit.count()!==1)throw Error('Case submission ambiguous');await submit.click();
 const end=Date.now()+10000;
 while(Date.now()<end){
  const body=await page.locator('body').innerText();
  if(/Case closed\. Completion recorded at the North Pole/i.test(body)){
   const confirmed=(body.match(/Confirmed\./g)||[]).length;
   if(confirmed!==5)throw Error('Case closure did not confirm all five answers');
   return {confirmed,caseClosed:true};
  }
  await sleep(200);
 }
 throw Error('Security Desk did not confirm case closure');
}

async function solveNemetwiistSocStory(game,{root,state,navigate,talk,record=async()=>{}}={}){
 if(!root||typeof state!=='function'||typeof navigate!=='function'||typeof talk!=='function')return {status:'story-actions-unavailable'};
 let scene=await state(game);
 let briefingVerified=scene.progression?.tokens?.includes('spokeToChris')===true;
 if(!briefingVerified){
  const chris=(scene.npcs||[]).filter(npc=>/chrisdavis/i.test(npc.id||''));
  if(scene.area!=='approach'||chris.length!==1)return {status:'chris-briefing-required'};
  await navigate(game,chris[0]);const dialogue=await talk(game,chris[0].id);
  await require('./exploration.cjs').closeDialogue(game);scene=await state(game);
  briefingVerified=scene.progression?.tokens?.includes('spokeToChris')===true;
  await record('nemetwiist_soc_briefing',{contactObserved:briefingVerified,dialogueStatus:dialogue?.status||'unavailable'});
 }
 const opened=await challengePage(game,{root,state,navigate});if(opened.status!=='opened')return opened;
 const dir=path.join(root,'artifacts','nemetwiist-soc'),downloaded=await downloadEvidence(opened.page,dir);
 await record('nemetwiist_soc_evidence',{files:downloaded.files});
 const {answers,evidence}=analyseDirectory(dir);
 await record('nemetwiist_soc_analysis',evidence);
 const submitted=await submitAnswers(opened.page,answers);await record('nemetwiist_soc_validation',submitted);
 const end=Date.now()+10000;let marker=false;
 while(Date.now()<end){scene=await state(game);if(scene.progression?.tokens?.includes('objNemetwiistSoc_completed')){marker=true;break;}await sleep(250);}
 return {status:marker?'technical-complete':'badge-unverified',referenceAssisted:true,evidenceFiles:downloaded.files,
  uniqueExfil:evidence.largeExploitResponses===1,compilerCorrelated:evidence.compilerMatch,assemblyCorrelated:evidence.assemblyMatch,
  legacyRuntimeVerified:evidence.legacyRuntime,confirmed:submitted.confirmed,caseClosed:submitted.caseClosed,badgeObserved:marker,briefingVerified};
}
module.exports={ORIGIN,challengePage,downloadEvidence,submitAnswers,solveNemetwiistSocStory};

'use strict';
const {createHash}=require('node:crypto');
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const ORIGIN='https://reversing.2026.holidayhackchallenge.com';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function parseProgress(text){
 const normalized=String(text||'').replace(/\s+/g,' '),progress=normalized.match(/(?:Progress\s+)?(\d+)\s*\/\s*9\s+steps completed/i),step=normalized.match(/Current Challenge\s+Step\s+(\d+)\s*:/i);
 return {completed:progress?Number(progress[1]):null,currentStep:step?Number(step[1]):null,challengeComplete:/Challenge Complete|9\s*\/\s*9\s+steps completed/i.test(normalized)};
}
function analyseDecompilation({strings,main,choice,math,debug,block}){
 const compiler=String(strings||'').split(/\r?\n/).map(line=>line.trim()).filter(line=>/^GCC:\s+\(.+\)\s+\S+/.test(line));
 if(compiler.length!==1)throw Error('Could not identify one compiler string');
 const menuHandler=main.match(/\b(?:local_\w+|\w+)\s*=\s*atoi\([^;]+;\s*(func_\w+)\(local_\w+\)/)?.[1];
 const mathHandler=choice.match(/\b(?:iVar\w+|local_\w+)\s*=\s*(func_\w+)\(param_\w+\)/)?.[1];
 const debugHandler=choice.match(/if\s*\(\s*\w+\s*==\s*0\s*\)\s*\{\s*(func_\w+)\(\s*\)/)?.[1];
 if(!menuHandler||!mathHandler||!debugHandler)throw Error('Could not trace menu, arithmetic and debug calls');
 if(!choice.includes(`${mathHandler}(`)||!math.includes(`${mathHandler}(`)||!choice.includes(`${debugHandler}(`)||!debug.includes(`${debugHandler}(`))throw Error('Decompiled call graph was inconsistent');
 const divisor=math.match(/\bparam_\w+\s*%\s*(0x[0-9a-f]+|\d+)\b/i)?.[1];
 if(!divisor)throw Error('Modulo divisor not found');
 const number=Number(divisor);if(!Number.isSafeInteger(number)||number<2||number>100000)throw Error('Invalid modulo divisor');
 const blockHandler=debug.match(/(?:else\s+)?if\s*\(\s*local_\w+\s*==\s*2\s*\)\s*\{\s*(func_\w+)\(\s*\)/)?.[1];
 if(!blockHandler||!block.includes(`${blockHandler}(`))throw Error('Block verification call not found');
 const arrays=new Map([...block.matchAll(/char\s+(local_\w+)\s*\[\s*(\d+)\s*\]/g)].map(match=>[match[1],Number(match[2])]));
 const input=block.match(/\bfgets\(\s*(local_\w+)\s*,/)?.[1],copy=block.match(/\b(strcpy)\(\s*(local_\w+)\s*,\s*(local_\w+)\s*\)/);
 if(!input||!copy||copy[3]!==input||!arrays.has(input)||!arrays.has(copy[2])||arrays.get(input)<=arrays.get(copy[2]))throw Error('Unsafe source-to-destination copy not established');
 return {answers:{1:compiler[0],2:menuHandler,3:'modulo',4:String(number),5:debugHandler,6:blockHandler,7:String(arrays.get(input)),8:copy[1],9:String(arrays.get(copy[2]))},facts:{menuHandler,mathHandler,debugHandler,blockHandler,sourceBuffer:input,destinationBuffer:copy[2],sourceSize:arrays.get(input),destinationSize:arrays.get(copy[2])}};
}
async function findFrame(manager,{timeoutMs=12000}={}){
 const end=Date.now()+timeoutMs;
 while(Date.now()<end){const matches=manager.frames({challengeOnly:true}).filter(entry=>{try{return new URL(entry.location).origin===ORIGIN;}catch{return false;}});if(matches.length===1)return matches[0];if(matches.length>1)throw Error('Ambiguous Reversing Introduction frames');await sleep(100);}return null;
}
async function pageProgress(frame){return parseProgress(await frame.locator('body').innerText());}
async function loadFunction(frame,name){
 if(!/^func_[a-z0-9_]+$/.test(name)&&name!=='main')throw Error('Invalid function name');
 const selector=frame.locator('#symbolSelect');if(await selector.count()!==1)throw Error('Decompilation symbol selector unavailable');
 let valid=false;const symbolDeadline=Date.now()+10000;
 while(Date.now()<symbolDeadline){
  try{valid=await selector.locator('option').evaluateAll((nodes,value)=>nodes.some(node=>node.value===value),name);}catch{}
  if(valid)break;await sleep(100);
 }
 if(!valid)throw Error('Derived function is absent from the live binary');
 await selector.selectOption(name);await frame.locator('#loadDecompile').click();
 const deadline=Date.now()+10000;
 while(Date.now()<deadline){const code=await frame.locator('#decompileCode').textContent();if(code&&new RegExp(`\\b(?:int|undefined4|void|long)\\s+${name}\\s*\\(`).test(code)&&!/Decompiling with Ghidra/.test(code))return code;await sleep(100);}
 throw Error(`Decompilation of ${name} was not observed`);
}
async function stringsText(frame,{timeoutMs=10000}={}){
 const deadline=Date.now()+timeoutMs;let text='';
 while(Date.now()<deadline){
  try{text=await frame.locator('#stringsList').innerText();}catch{text='';}
  if(text.length>=100&&/^GCC:\s+\(.+\)\s+\S+/m.test(text)&&!/Loading strings/i.test(text)&&!/Error loading strings/i.test(text))return text;
  await sleep(100);
 }
 if(/Error loading strings/i.test(text))throw Error('Live binary strings request failed');
 throw Error('Live binary strings unavailable');
}
async function resetSession(frame,{record=async()=>{}}={}){
 const page=frame.page(),before=await pageProgress(frame),button=frame.locator('#resetSession');
 if(await button.count()!==1)throw Error('Reversing session reset control unavailable');
 page.once('dialog',dialog=>dialog.accept().catch(()=>{}));
 await button.click();
 const deadline=Date.now()+20000;let after=null;
 while(Date.now()<deadline){
  try{const progress=await pageProgress(frame);if(progress.completed===0&&progress.currentStep===1&&!progress.challengeComplete){after=progress;break;}}catch{}
  await sleep(150);
 }
 if(!after)throw Error('Fresh reversing session did not initialise after reset');
 await record('reversing_platform_session_reset',{beforeCompleted:before.completed,afterCompleted:after.completed,beforeStep:before.currentStep,afterStep:after.currentStep,reason:'pre-existing platform progress cannot certify a fresh Story solve'});
 return after;
}
async function collectEvidence(frame){
 await frame.getByRole('button',{name:'Strings',exact:true}).click();
 const strings=await stringsText(frame);
 await frame.getByRole('button',{name:'Decompilation',exact:true}).click();
 const main=await loadFunction(frame,'main');
 const menuHandler=main.match(/\b(?:local_\w+|\w+)\s*=\s*atoi\([^;]+;\s*(func_\w+)\(local_\w+\)/)?.[1];
 if(!menuHandler)throw Error('Menu handler not found in main');
 const choice=await loadFunction(frame,menuHandler);
 const mathHandler=choice.match(/\b(?:iVar\w+|local_\w+)\s*=\s*(func_\w+)\(param_\w+\)/)?.[1];
 const debugHandler=choice.match(/if\s*\(\s*\w+\s*==\s*0\s*\)\s*\{\s*(func_\w+)\(\s*\)/)?.[1];
 if(!mathHandler||!debugHandler)throw Error('Arithmetic or debug branch not found');
 const math=await loadFunction(frame,mathHandler),debug=await loadFunction(frame,debugHandler);
 const blockHandler=debug.match(/(?:else\s+)?if\s*\(\s*local_\w+\s*==\s*2\s*\)\s*\{\s*(func_\w+)\(\s*\)/)?.[1];
 if(!blockHandler)throw Error('Block verification target not found');
 const block=await loadFunction(frame,blockHandler),sources={strings,main,choice,math,debug,block};
 return {...analyseDecompilation(sources),sourceHashes:Object.fromEntries(Object.entries(sources).map(([key,value])=>[key,createHash('sha256').update(value).digest('hex')]))};
}
const QUESTION_GUARDS=Object.freeze({1:/system|compiler|strings/i,2:/function|choice|input/i,3:/operation|math|calculation/i,4:/number|secret|value|modulo/i,5:/debug|hidden|undocumented/i,6:/verification|block|debug/i,7:/input|buffer|size/i,8:/function|unsafe|copy/i,9:/destination|buffer|overflow/i});
async function submitCurrentStep(frame,step,answer,{timeoutMs=5000}={}){
 if(!Number.isInteger(step)||step<1||step>9||typeof answer!=='string'||!answer)throw Error('Derived answer unavailable');
 const question=await frame.locator('#stepInfo').innerText();if(!QUESTION_GUARDS[step].test(question))throw Error(`Unexpected guided question at step ${step}`);
 const input=frame.locator('#answerInput'),submit=frame.getByRole('button',{name:'Submit',exact:true});
 if(await input.count()!==1||await submit.count()!==1)return {status:'answer-surface-ambiguous',step};
 const before=await pageProgress(frame);await input.fill(answer);await submit.click();
 const end=Date.now()+timeoutMs;let after=before;
 while(Date.now()<end){after=await pageProgress(frame);if(after.challengeComplete||after.completed>before.completed&&after.currentStep!==before.currentStep)break;await sleep(100);}
 const accepted=after.challengeComplete||after.completed>before.completed&&after.currentStep!==before.currentStep;
 if(accepted)for(const line of require('./story-console.cjs').challengeLines({question,answer,status:'step-accepted'}))console.log(line);
 return accepted?{status:'step-accepted',step,before,after}:{status:'step-unverified',step,before,after};
}
async function solveSteps(frame,{record=async()=>{},resetCompletedSession=false}={}){
 let initial=await pageProgress(frame),resetPerformed=false;
 if(initial.completed===9||initial.challengeComplete){
  if(!resetCompletedSession)return {status:'replay-unavailable',completed:9,submitted:0};
  await resetSession(frame,{record});
  initial=await pageProgress(frame);resetPerformed=true;
 }
 if(initial.completed===9||initial.challengeComplete)return {status:'replay-unavailable',completed:9,submitted:0};
 await record('reversing_platform_progress',{completed:initial.completed,currentStep:initial.currentStep,resetPerformed});
 const evidence=await collectEvidence(frame);let submitted=0;
 await record('reversing_live_analysis',{facts:evidence.facts,sourceHashes:evidence.sourceHashes});
 for(let attempt=0;attempt<9;attempt++){
  const progress=await pageProgress(frame);
  if(progress.challengeComplete||progress.completed===9)return submitted>0?{status:'technical-complete',completed:9,submitted,sourceHashes:evidence.sourceHashes,knowledgeSource:'live-binary-views',platformProgressReset:resetPerformed}:{status:'replay-unavailable',completed:9,submitted:0};
  if(!Number.isInteger(progress.currentStep)||!evidence.answers[progress.currentStep])return {status:'step-unavailable',progress,submitted};
  const result=await submitCurrentStep(frame,progress.currentStep,evidence.answers[progress.currentStep]);if(result.status!=='step-accepted')return {...result,submitted};
  submitted++;await record('reversing_step_accepted',{step:progress.currentStep,completed:result.after.completed,source:'live-binary-views'});
 }
 const final=await pageProgress(frame);
 return final.challengeComplete&&submitted>0?{status:'technical-complete',completed:9,submitted,sourceHashes:evidence.sourceHashes,knowledgeSource:'live-binary-views',platformProgressReset:resetPerformed}:{status:'step-limit',submitted,final};
}
async function solveReversingIntroduction(game,{ctfProvider,activateChallenge,priorCompleted=false,resetCompletedSession=false,record=async()=>{},timeoutMs=12000}={}){
 if(!ctfProvider&&!activateChallenge)return {status:'challenge-activation-required'};await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objReverse',record}).start();
 try{
  let found=await findFrame(manager,{timeoutMs:750});
  if(!found){const opened=ctfProvider?await ctfProvider.openTerminal('objReverse'):await activateChallenge();if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};found=await findFrame(manager,{timeoutMs});}
  if(!found)return {status:'runtime-missing',diagnostic:await manager.inspect({limit:20})};
  return {...await solveSteps(found.frame,{record,resetCompletedSession}),priorCompleted};
 }finally{await manager.stop();}
}
module.exports={ORIGIN,parseProgress,analyseDecompilation,findFrame,pageProgress,loadFunction,stringsText,collectEvidence,submitCurrentStep,resetSession,solveSteps,solveReversingIntroduction};

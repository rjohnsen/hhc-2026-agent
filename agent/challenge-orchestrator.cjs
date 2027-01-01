'use strict';
// Challenge orchestration is deliberately scoped. No navigation to badge URLs,
// no new game pages, no unverified completion claims.
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const {article}=require('./knowledge.cjs');
const HOST='whetstone.2026.holidayhackchallenge.com';
const MATCH_TIMEOUT_MS=Object.freeze({learn:12*60*1000,solve:8*60*1000});
const STALL_TIMEOUT_MS=90*1000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const cleanResult=result=>result&&typeof result==='object'?{
  won:result.won===true,humanScore:result.humanScore??null,
  humanCorrect:result.humanCorrect??null,totalQuestions:result.totalQuestions??null,
  highestBotScore:result.highestBotScore??null,minCorrect:result.minCorrect??null
}:null;
function exactHost(raw){try{return new URL(raw).hostname===HOST;}catch{return false;}}
function normalizeQuestion(q){if(!q||typeof q.scenario!=='string'||typeof q.commandTemplate!=='string'||!Number.isInteger(q.index))return null;
 return {index:q.index,scenario:q.scenario,commandTemplate:q.commandTemplate,options:Array.isArray(q.options)?q.options.filter(x=>typeof x==='string'):[],answer:typeof q.answer==='string'?q.answer:null,devCorrectIndex:Number.isInteger(q.devCorrectIndex)?q.devCorrectIndex:null};}
const questionKey=q=>q.scenario+'|'+q.commandTemplate;
function pickAnswer(q,db){const answer=db[questionKey(q)];if(typeof answer!=='string')return null;const index=q.options.indexOf(answer);return index===-1?null:{answer,index};}
// Treat the developer hint as an optional, per-question observation, never
// proof that an answer was accepted. Reject out-of-range and ambiguous hints.
function pickRuntimeHint(q,domIndices=[]){
 if(!q||!Array.isArray(q.options)||!q.options.length)return null;
 const valid=i=>Number.isInteger(i)&&i>=0&&i<q.options.length;
 const fromState=valid(q.devCorrectIndex)?q.devCorrectIndex:null;
 const uniqueDOM=[...new Set(Array.isArray(domIndices)?domIndices:[])].filter(valid);
 if(uniqueDOM.length>1)return null;
 const fromDOM=uniqueDOM.length===1?uniqueDOM[0]:null;
 if(fromState!==null&&fromDOM!==null&&fromState!==fromDOM)return null;
 const index=fromState??fromDOM;
 return index===null?null:{index,answer:q.options[index],source:fromState!==null?'runtime-devCorrectIndex':'dom-dev-hint'};
}
async function inspectRuntimeHint(frame){
 try{return await frame.evaluate(()=>Array.from(document.querySelectorAll('#gameContent .option-btn.dev-hint')).filter(e=>e.getClientRects().length>0&&!e.disabled).map(e=>Number(e.dataset.choice)));}
 catch{return [];}
}
async function writeJSON(file,data){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(data,null,2));}
async function loadAnswers(file){try{const data=JSON.parse(await fs.readFile(file,'utf8'));if(!data||Array.isArray(data)||typeof data!=='object')throw Error('Invalid answers database');return Object.fromEntries(Object.entries(data).filter(([k,v])=>typeof k==='string'&&typeof v==='string'));}catch(e){if(e.code==='ENOENT')return {};throw e;}}
async function loadSourceAnswers(base){
 const legacy=path.join(base,'knowledge','writeups','articles','cli-whetstone','evidence','answers.json');
 const current=path.join(require('./knowledge.cjs').sourceRoot,'cli-whetstone','evidence','answers.json');
 const src=await fs.access(legacy).then(()=>legacy,()=>current);
 return {file:src,answers:await loadAnswers(src)};
}
function combineAnswers(mode, learnt, source, referencePolicy='allow'){
 if(!['allow','deny'].includes(referencePolicy))throw Error('Unknown reference policy');
 if(referencePolicy==='deny'||mode!=='solve')return {...learnt};
 return {...source,...learnt};
}
// Surfaces can be top-level tabs or nested frames. Prefer the one whose
// live runtime is usable; never create a duplicate tab or silently select
// between ambiguous candidates.
async function discoverChallengeSurface(manager,{hostname=HOST}={}){
 const candidates=manager.frames({challengeOnly:true}).filter(e=>{try{return new URL(e.frame.url()).hostname===hostname;}catch{return false;}});
 const described=[];
 for(const candidate of candidates){
  let runtime={available:false},controls=[];
  try{runtime=await readRuntime(candidate.frame);}catch(e){runtime={available:false,error:String(e?.name||'RuntimeError').slice(0,40)};}
  try{controls=await inspectStartControls(candidate.frame);}catch(e){controls=[];}
  described.push({...candidate,runtime,controls,kind:candidate.frame===candidate.page.mainFrame()?'tab':'iframe'});
 }
 if(!described.length)return {status:'missing',candidates:[]};
 const active=described.filter(x=>x.runtime.available&&x.runtime.state);
 if(active.length===1)return {status:'found',selected:active[0],candidates:described};
 if(active.length>1)return {status:'ambiguous',reason:'multiple-active-runtimes',candidates:described};
 if(described.length===1)return {status:'found',selected:described[0],candidates:described};
 return {status:'ambiguous',reason:'multiple-matching-surfaces',candidates:described};
}
const surfaceDiagnostic=discovery=>({status:discovery.status,reason:discovery.reason||null,candidates:discovery.candidates.map(x=>({kind:x.kind,location:'https://'+HOST+'/',runtimeAvailable:!!x.runtime.available,phase:x.runtime.state?.phase||null,controls:x.controls.map(c=>({label:c.label,tag:c.tag,disabled:c.disabled}))}))});
async function findWhetstoneFrame(manager){const result=await discoverChallengeSurface(manager);if(result.status==='ambiguous')throw Error('Multiple Whetstone surfaces; ambiguous target');return result.selected||null;}
async function readRuntime(frame){return frame.evaluate(()=>{
  try{if(typeof currentState==='undefined')return {available:false};const s=currentState;if(!s)return {available:true,state:null};
   return {available:true,state:{phase:s.phase,question:s.question,challengeResult:s.challengeResult,scores:s.scores,yourAnswer:s.yourAnswer}};
  }catch(e){return {available:false,error:String(e.name).slice(0,40)};}
 });}
// Startup automation is restricted to the already-open Whetstone frame.
// Never click a control unless its visible label identifies the desired action.
function startControlKind(label,metadata={}){
 if(metadata.tag==='a' && metadata.href){
  const href=String(metadata.href).split('?')[0].replace(/\/$/,'');
  const title=String(metadata.title||'').replace(/\s+/g,' ').trim().toLowerCase();
  const status=String(metadata.status||'').trim().toLowerCase();
  if(metadata.mission===true && /^mission ready$/.test(status) && title && !/sign out|log ?out/i.test(title)) return 'mission';
  if(href==='/save-christmas' && title==="the stone's trial") return 'mission';
 }
 const text=String(label||'').replace(/\s+/g,' ').trim().toLowerCase();
 if(!text||text.length>100)return null;
 if(/^(?:operation\s+)?parts\s+finder$/.test(text))return 'operation';
 // Challenge-specific wording is allowed only when it unambiguously names
 // an action to begin gameplay. A generic 'Launch' link is not sufficient.
 if(metadata.tag==='button' && /^launch\s+(?:bot\s+battle|battle|match|round|trial|challenge|game)$/i.test(text))return 'start';
 if(/^(?:start|begin|play|join)(?:\s+(?:match|game|round|operation|challenge|trial|drill))?[!→\s]*$/.test(text))return 'start';
 return null;
}
// UI observation happens in the selected frame, independent of which tab
// currently has focus. Ignore hidden controls and avoid a broad page click.
const START_SELECTOR='button,[role="button"],input[type="button"],input[type="submit"],a,[tabindex]:not([tabindex="-1"]),[onclick]';
// Preserve the DOM index before visible filtering: otherwise .nth() may click the wrong element.
async function inspectStartControls(frame){return frame.evaluate(()=>{
 const selector='button,[role="button"],input[type="button"],input[type="submit"],a,[tabindex]:not([tabindex="-1"]),[onclick]';
 return [...document.querySelectorAll(selector)].map((el,index)=>{
  const r=el.getBoundingClientRect(),css=getComputedStyle(el);
  const label=String(el.getAttribute('aria-label')||el.value||el.innerText||el.textContent||el.getAttribute('title')||'').replace(/\s+/g,' ').trim().slice(0,100);
  const tag=el.tagName.toLowerCase();
  const title=String(el.querySelector?.('.menu-item-title')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,100);
  const status=String(el.querySelector?.('.mission-status')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,60);
  const href=tag==='a'?(el.getAttribute('href')||'').slice(0,150):'';
  return {index,label,visible:r.width>0&&r.height>0&&css.visibility!=='hidden'&&css.display!=='none',disabled:el.matches(':disabled,[aria-disabled="true"]'),tag,title,status,href,mission:el.classList.contains('mission')};
 }).filter(x=>x.visible).slice(0,80);
});}
// Diagnostic reads the challenge tab itself. No source HTML, cookie, token,
// query string, or player profile is written to disk.
async function inspectSurfaceHealth(frame){return frame.evaluate(()=>{
 const clean=x=>String(x||'').replace(/\s+/g,' ').trim().slice(0,250);
 const el=document.body;
 return {readyState:document.readyState,title:clean(document.title),bodyText:clean(el?.innerText),bodyChildren:el?.children.length??0,
  htmlLength:document.documentElement?.outerHTML.length??0,scriptCount:document.scripts.length,iframeCount:document.querySelectorAll('iframe').length,
  canvasCount:document.querySelectorAll('canvas').length,shadowHostCount:[...document.querySelectorAll('*')].filter(x=>x.shadowRoot).length,
  forms:document.forms.length,buttons:document.querySelectorAll('button').length,links:document.querySelectorAll('a').length,
  inputs:document.querySelectorAll('input').length,hasState:typeof currentState!=='undefined'};
});}
async function clickStartControl(frame,expected){
 // Check the DOM once more immediately before the click; use a real
 // Playwright pointer action (not HTMLElement.click()).
 const locator=frame.locator(START_SELECTOR).nth(expected.index);
 try{
  const actual=await locator.evaluate(el=>({label:String(el.getAttribute('aria-label')||el.value||el.innerText||el.textContent||el.getAttribute('title')||'').replace(/\s+/g,' ').trim().slice(0,100),disabled:el.matches(':disabled,[aria-disabled="true"]')}));
  if(actual.disabled||actual.label!==expected.label)return {clicked:false,reason:'control-changed'};
  if(expected.kind==='mission'){
   const path=await locator.evaluate(el=>({href:el.getAttribute('href'),title:el.querySelector('.menu-item-title')?.textContent?.trim(),status:el.querySelector('.mission-status')?.textContent?.trim()}));
   if(path.href!==expected.href||path.title!==expected.title||path.status!==expected.status)return {clicked:false,reason:'mission-control-changed'};
  }
  await locator.click({timeout:2500});return {clicked:true};
 }catch(e){return {clicked:false,reason:String(e?.name||'ClickError').slice(0,50)};}
}
async function startWhetstoneMatch(frame,{record=async()=>{},maxActions=4}={}){
 const history=[];
 for(let attempt=0;attempt<maxActions;attempt++){
  const runtime=await readRuntime(frame);
  if(runtime.available&&runtime.state&&['PROMPT','ANSWER','REVEAL'].includes(runtime.state.phase))return {status:'ready',history};
  const controls=await inspectStartControls(frame);
  if(runtime.available&&runtime.state?.phase==='FINAL'){
   const retries=controls.filter(c=>c.tag==='button'&&/^try again$/i.test(c.label)&&!c.disabled);
   if(retries.length!==1)return {status:'manual-start-needed',reason:'retry-control-not-unique',controls,history};
   const target={...retries[0],kind:'retry'},clicked=await clickStartControl(frame,target);
   if(!clicked.clicked)return {status:'manual-start-needed',reason:clicked.reason,controls,history};
   history.push({kind:'retry',label:target.label});
   await record('whetstone_start_control_clicked',{kind:'retry',label:target.label});
   await sleep(650);
   continue;
  }
  const choices=controls.map(c=>({...c,kind:startControlKind(c.label,c)})).filter(c=>c.kind&&!c.disabled);
  const missions=choices.filter(c=>c.kind==='mission');
  const operations=choices.filter(c=>c.kind==='operation');
  const starts=choices.filter(c=>c.kind==='start');
  const candidates=missions.length===1&&history.every(h=>h.kind!=='mission')?missions:operations.length===1&&history.every(h=>h.kind!=='operation')?operations:starts;
  if(candidates.length!==1){
   // React games sometimes render asynchronously after the tab opens.
   // Retry while the DOM is empty, but never guess a random click target.
   if(!controls.length&&attempt<maxActions-1){await sleep(1100);continue;}
   const health=await inspectSurfaceHealth(frame).catch(()=>({inspectionFailed:true}));
   return {status:'manual-start-needed',reason:candidates.length?'ambiguous-controls':health.bodyChildren===0?'empty-document':health.canvasCount?'canvas-or-nonsemantic-ui':'no-uniquely-labelled-start-control',controls:controls.map(({label,tag,disabled,title,status,href,mission})=>({label,tag,disabled,title,status,href,mission})),health,history};
  }
  const target=candidates[0],clicked=await clickStartControl(frame,target);
  if(!clicked.clicked)return {status:'manual-start-needed',reason:clicked.reason,controls,health:await inspectSurfaceHealth(frame).catch(()=>null),history};
  history.push({kind:target.kind,label:target.label});
  await record('whetstone_start_control_clicked',{kind:target.kind,label:target.label});
  await sleep(target.kind==='mission'?1100:650);
 }
 const runtime=await readRuntime(frame);
 if(runtime.available&&runtime.state&&['PROMPT','ANSWER','REVEAL'].includes(runtime.state.phase))return {status:'ready',history};
 return {status:'manual-start-needed',reason:'no-question-phase-after-start-attempts',controls:await inspectStartControls(frame),health:await inspectSurfaceHealth(frame).catch(()=>null),history};
}
async function submit(frame,{index,choice}){return frame.evaluate(({index,choice})=>{
 try{if(typeof currentState==='undefined'||typeof submittedAnswer==='undefined'||typeof submitAnswer!=='function'||typeof socket==='undefined')return {submitted:false,reason:'missing-runtime'};
  if(currentState?.phase!=='ANSWER'||currentState.question?.index!==index||submittedAnswer!==null||currentState.yourAnswer||socket?.readyState!==WebSocket.OPEN)return {submitted:false,reason:'state-changed'};
  if(!Number.isInteger(choice)||choice<0||choice>=currentState.question.options.length)return {submitted:false,reason:'invalid-choice'};
  submitAnswer(choice);return {submitted:true};
 }catch(e){return {submitted:false,reason:String(e.name).slice(0,60)};}
 },{index,choice});}
async function evidenceScreenshot(frame,dir,label){const file=path.join(dir,`${label}.png`);try{await frame.page().screenshot({path:file,timeout:5000,animations:'allow'});return {file,sha256:digest(await fs.readFile(file))};}catch(e){return {error:String(e.name||'ScreenshotError')};}}
async function runMatch(frame,root,{mode='learn',answers={},referencePolicy='allow',timeoutMs=null,stallTimeoutMs=STALL_TIMEOUT_MS,progressIntervalMs=20000,record=async()=>{}}={}){
 timeoutMs=timeoutMs??MATCH_TIMEOUT_MS[mode];
 if(!['learn','solve'].includes(mode))throw Error('Mode must be learn or solve');
 if(!['allow','deny'].includes(referencePolicy))throw Error('Unknown reference policy');
 const id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID().slice(0,8);
 const dir=path.join(root,'runs','challenge-whetstone',id);await fs.mkdir(dir,{recursive:true});
 const database={...answers},records={},seen=new Set(),start=Date.now(),sourceHash=digest(JSON.stringify(answers));
 const journal=async(type,detail)=>{const e={at:new Date().toISOString(),type,detail};await fs.appendFile(path.join(dir,'events.jsonl'),JSON.stringify(e)+'\n');await record('whetstone_'+type,{...detail,run:id});};
 await writeJSON(path.join(dir,'manifest.json'),{id,mode,objectiveId:'objWhetstone',source:referencePolicy==='deny'||mode==='learn'?'live game observations only':'user-supplied writeup and live game observations',answerDatabaseHash:sourceHash,started:new Date().toISOString()});
 await journal('started',{mode,knownAnswers:Object.keys(database).length});
 let result=null,status='timeout',lastPhase=null,lastQuestion=null,lastChange=Date.now(),lastHeartbeat=Date.now(),lastSignature=null;
 while(Date.now()-start<timeoutMs){
  const now=Date.now();
  if(now-lastChange>stallTimeoutMs){status='stalled';await journal('stalled',{phase:lastPhase,question:lastQuestion,idleMs:now-lastChange});break;}
  if(now-lastHeartbeat>=progressIntervalMs){
   const progress={elapsedMs:now-start,phase:lastPhase,question:lastQuestion,questionsObserved:Object.keys(records).length,answersLearned:Object.keys(database).length,idleMs:now-lastChange};
   console.log('[WHETSTONE] '+JSON.stringify(progress));await journal('heartbeat',progress);lastHeartbeat=now;
  }
  if(frame.isDetached?.()) {status='frame-detached';break;}
  let runtime;try{runtime=await readRuntime(frame);}catch{status='frame-unavailable';break;}
  const s=runtime.state;if(!runtime.available||!s){await sleep(100);continue;}
  const signature=JSON.stringify([s.phase,s.question?.index??null,s.challengeResult?.won??null]);
  if(signature!==lastSignature){lastSignature=signature;lastChange=Date.now();lastQuestion=s.question?.index??lastQuestion;}
  if(s.phase!==lastPhase){lastPhase=s.phase;await journal('phase',{phase:s.phase,question:lastQuestion});}
  if(s.phase==='FINAL'){
   result=cleanResult(s.challengeResult);status=result?.won===true?'win-observed':'final-observed';
   await writeJSON(path.join(dir,'result.json'),{result,scores:s.scores||null,status});
   const shot=await evidenceScreenshot(frame,dir,'final');await journal('final',{result,screenshot:shot});break;
  }
  const q=normalizeQuestion(s.question);if(!q||!['PROMPT','ANSWER','REVEAL'].includes(s.phase)){await sleep(75);continue;}
  const unique=`${q.index}:${s.phase}`;if(seen.has(unique)){await sleep(60);continue;}seen.add(unique);
  const entry=records[q.index]??={index:q.index,key:questionKey(q),scenario:q.scenario,commandTemplate:q.commandTemplate,events:[]};
  entry.events.push({phase:s.phase,at:new Date().toISOString()});
  if(s.phase==='PROMPT')await journal('prompt',{index:q.index,keyHash:digest(questionKey(q)).slice(0,16)});
  if(s.phase==='ANSWER'){
   const domHints=mode==='solve'?await inspectRuntimeHint(frame):[];
   const runtimeHint=pickRuntimeHint(q,domHints);
   const databasePick=pickAnswer(q,database);
   entry.answerEvidence={runtimeHintPresent:runtimeHint!==null,devIndexPresent:q.devCorrectIndex!==null,domHintCount:Array.isArray(domHints)?domHints.length:0,databaseMatch:databasePick!==null,disagreement:!!(runtimeHint&&databasePick&&runtimeHint.index!==databasePick.index)};
   // --learn remains genuinely observational; hints are evidence, not submissions.
   const picked=mode==='solve'?(runtimeHint??(q.devCorrectIndex===null&&(!Array.isArray(domHints)||domHints.length===0)?databasePick:null)):null;
   if(picked){const submitted=await submit(frame,{index:q.index,choice:picked.index});
    entry.submission={choice:picked.index,answer:picked.answer,source:picked.source||(referencePolicy==='deny'?'learned-from-live-reveal':'reference-or-learned-database'),...submitted};
    await journal('answer',{index:q.index,submitted:submitted.submitted,source:entry.submission.source,disagreement:entry.answerEvidence.disagreement});
   }else await journal('answer',{index:q.index,submitted:false,reason:mode==='learn'?'learning-mode':(q.devCorrectIndex!==null||(Array.isArray(domHints)&&domHints.length>0)?'ambiguous-or-invalid-runtime-hint':'unknown-question'),devIndexPresent:entry.answerEvidence.devIndexPresent,domHintCount:Array.isArray(domHints)?domHints.length:0});
  }
  if(s.phase==='REVEAL'){
   if(q.answer!==null){database[questionKey(q)]=q.answer;entry.correctAnswer=q.answer;}
   entry.yourAnswer=s.yourAnswer??null;
   await journal('reveal',{index:q.index,learned:q.answer!==null,attempted:!!entry.submission?.submitted});
   if(Object.keys(records).length<=12)await evidenceScreenshot(frame,dir,`reveal-${String(q.index).padStart(2,'0')}`);
  }
  await writeJSON(path.join(dir,'questions.json'),Object.values(records));
  await writeJSON(path.join(dir,'answers.json'),database);
  await sleep(60);
 }
 const diagnostic={elapsedMs:Date.now()-start,timeoutMs,phase:lastPhase,lastQuestion,questionsObserved:Object.keys(records).length,answersLearned:Object.keys(database).length,idleMs:Date.now()-lastChange};
 await writeJSON(path.join(dir,'summary.json'),{status,result,mode,questions:Object.keys(records).length,learned:Object.keys(database).length,diagnostic,ended:new Date().toISOString()});
 await journal('ended',{status,...diagnostic});
 return {status,dir,result,answers:database,questions:Object.values(records),diagnostic};
}
async function openWhetstoneFromWorld(game,{state,navigate,record=async()=>{}}={}){
 if(typeof state!=='function'||typeof navigate!=='function')return {opened:false,reason:'world-navigation-unavailable'};
 const s=await state(game);
 if(!['passageway','corridor'].includes(s.area))return {opened:false,reason:'not-in-whetstone-area',area:s.area};
 const matches=s.terminals.filter(t=>/whetstone/i.test([t.id,t.name].join(' ')));
 if(matches.length!==1)return {opened:false,reason:'terminal-not-uniquely-identified',candidates:matches.length};
 const target=matches[0];await navigate(game,target);
 const hit=await game.locator('.viewport .ent.type-terminal[data-location]').evaluateAll((nodes,expected)=>{
  const matches=nodes.filter(n=>n.dataset.location===expected.location&&n.classList.contains('terminal-'+expected.id));
  if(matches.length!==1)return null;
  const terminal=matches[0],child=terminal.querySelector('.clicky-bit.'+expected.id);
  if(!child)return null;
  for(const n of [child,child.parentElement,terminal]){
   const r=n.getBoundingClientRect();if(!r.width||!r.height)continue;
   const x=Math.max(1,Math.min(innerWidth-2,r.x+r.width/2));
   const y=Math.max(1,Math.min(innerHeight-2,r.y+r.height/2));
   const under=document.elementFromPoint(x,y);
   if(under&&(terminal===under||terminal.contains(under)))return {x,y};
  }return null;
 },{location:`${target.x},${target.y}`,id:target.id});
 if(!hit)return {opened:false,reason:'no-safe-hit-point'};
 await game.mouse.click(hit.x,hit.y,{delay:90});
 await record('whetstone_terminal_clicked',{terminalId:target.id,location:`${target.x},${target.y}`});
 return {opened:true};
}
async function followupWhetstone(game,{state,navigate,talk,record=async()=>{}}={}){
 if(!state||!navigate||!talk)return {status:'not-configured'};
 // Only close a modal whose embedded challenge is confirmed to be Whetstone.
 const modal=game.locator('.hhc-modal.challenge.visible');
 if(await modal.count()===1){
  const host=await modal.locator('iframe').evaluateAll(nodes=>nodes.map(n=>{try{return new URL(n.src).hostname;}catch{return ''}}));
  if(host.length===1&&host[0]===HOST){
   const close=modal.locator('button.close-modal-btn');
   if(await close.count()===1){await close.click({timeout:5000});await record('whetstone_modal_closed',{});}
  }
 }
 const current=await state(game);
 if(!['passageway','corridor'].includes(current.area))return {status:'return-pending',area:current.area};
 const npc=current.npcs.filter(n=>/bubblelightington/i.test(n.id||''));
 if(npc.length!==1)return {status:'return-pending',reason:'Bubble Lightington not uniquely identified'};
 try{await navigate(game,npc[0]);const dialogue=await talk(game,npc[0].id);
  const after=await state(game);const tokens=after.progression?.tokens||[];
  const evidence={status:'npc-contacted',dialogueStatus:dialogue.status,objectiveToken:tokens.some(t=>/objWhetstone_completed/i.test(t)),glyphTokens:tokens.filter(t=>/glyph|translation/i.test(t)),dialogueFile:dialogue.file||null};
  await record('whetstone_npc_followup',evidence);return evidence;
 }catch(e){const result={status:'return-pending',reason:String(e?.message||e).slice(0,160)};await record('whetstone_npc_followup_failed',result);return result;}
}
async function runRounds(frame,root,{mode='solve',answers={},referencePolicy='allow',timeoutMs=null,maxRounds=1,answerFile=null,record=async()=>{},playMatch=runMatch,startMatch=startWhetstoneMatch,save=writeJSON}={}){
 if(!Number.isInteger(maxRounds)||maxRounds<1||maxRounds>5)throw Error('Whetstone maxRounds must be 1..5');
 let known={...answers},latest=null;
 const rounds=[];
 for(let attempt=1;attempt<=maxRounds;attempt++){
  if(attempt>1){
   const startup=await startMatch(frame,{record});
   if(startup.status!=='ready')return {result:latest,rounds,answers:known,retryStatus:startup.status};
  }
  const knownAtStart=Object.keys(known).length;
  latest=await playMatch(frame,root,{mode,answers:known,referencePolicy,timeoutMs,record});
  known=latest.answers||known;
  if(answerFile)await save(answerFile,known);
  const round={attempt,status:latest.status,knownAtStart,knownAtEnd:Object.keys(known).length,serverWon:latest.result?.won===true};
  rounds.push(round);
  await record('whetstone_round_complete',round);
  if(latest.status!=='final-observed')break;
 }
 return {result:latest,rounds,answers:known,retryStatus:null};
}
async function run(game,root,{mode='solve',timeoutMs=null,maxRounds=null,record=async()=>{},screenshot=async()=>null,state=null,navigate=null,talk=null,referencePolicy='allow',sessionKind=null}={}){
 if(!['allow','deny'].includes(referencePolicy))throw Error('Unknown reference policy');
 const a=referencePolicy==='allow'?await article('cli-whetstone'):null;
 const priorCompleted=typeof state==='function'?(await state(game)).progression?.tokens?.includes('objWhetstone_completed')===true:false;
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objWhetstone',record}).start();
 try{
  let discovered=await discoverChallengeSurface(manager);
  // A suitable pre-existing tab is reused. Only activate a terminal when
  // no matching tab or iframe is already present.
  if(discovered.status==='missing'){
   const activation=await openWhetstoneFromWorld(game,{state,navigate,record});
   if(activation.opened){for(let attempt=0;attempt<40;attempt++){
    await sleep(150);discovered=await discoverChallengeSurface(manager);
    if(discovered.status!=='missing')break;
   }}
  }
  if(discovered.status==='ambiguous')return {status:'ambiguous-challenge-surface',diagnostic:surfaceDiagnostic(discovered),writeupSha256:a?.sha256||null};
  if(discovered.status==='missing'){const diagnostic=await manager.inspect({limit:30});return {status:'needs-challenge-open',reason:'No matching Whetstone tab or iframe was observed',diagnostic,writeupSha256:a?.sha256||null};}
  const found=discovered.selected,frame=found.frame;
  const selected={kind:found.kind,location:'https://'+HOST+'/',preexisting:found.preexisting};
  await record('whetstone_surface_selected',selected);
  let runtime=await readRuntime(frame);
  if(!runtime.available||!runtime.state||!['PROMPT','ANSWER','REVEAL'].includes(runtime.state.phase)){
   const startup=await startWhetstoneMatch(frame,{record});
   runtime=await readRuntime(frame);
   if(!runtime.available||!runtime.state||!['PROMPT','ANSWER','REVEAL'].includes(runtime.state.phase)){
    const screenshotFile=path.join(root,'artifacts','screenshots','whetstone-startup-diagnostic.png');
    let screenshot=null;
    try{await fs.mkdir(path.dirname(screenshotFile),{recursive:true});await found.page.screenshot({path:screenshotFile,timeout:6000});screenshot=screenshotFile;}catch(e){screenshot=String(e?.name||'ScreenshotError');}
    return {status:'needs-match-start',location:'https://'+HOST+'/',reason:'The selected challenge surface has no active Whetstone round',surface:selected,startup,diagnosticScreenshot:screenshot};
   }
  }
  const persistent=path.join(root,'world','challenge-knowledge','cli-whetstone-answers.json');
  const learnt=await loadAnswers(persistent);
  const source=referencePolicy==='allow'?await loadSourceAnswers(root):{answers:{}};
  // Default: use the supplied writeup as declared reference knowledge. Never
  // describe the resulting run as zero-shot, or pretend these answers were learned live.
  const answers=combineAnswers(mode,learnt,source.answers,referencePolicy);
  const series=await runRounds(frame,root,{mode,answers,referencePolicy,timeoutMs,
   maxRounds:maxRounds??(referencePolicy==='deny'&&mode==='solve'?3:1),answerFile:persistent,record});
  const result=series.result;
  const followup=result.status==='win-observed'?await followupWhetstone(game,{state,navigate,talk,record}):{status:'not-yet-won'};
  const status={objectiveId:'objWhetstone',status:result.status==='win-observed'?'challenge-win-observed':result.status,verifiedBy:'Whetstone FINAL challengeResult only',npcReturnRequired:true,sessionKind,priorCompleted,freshObjectiveCompletion:!priorCompleted&&followup?.objectiveToken===true,rounds:series.rounds,retryStatus:series.retryStatus,updated:new Date().toISOString(),runDir:result.dir,sourceWriteupHash:a?.sha256||null,serverResult:result.result,followup};
  await writeJSON(path.join(root,'world','challenge-status','objWhetstone.json'),status);
  return {...status,surface:selected,runDir:result.dir,serverResult:result.result,diagnostic:result.diagnostic,knowledgeSource:referencePolicy==='allow'&&mode==='solve'?'prior-writeup-and-new-observations':'new-observations-only'};
 }finally{await manager.stop();}
}
module.exports={HOST,MATCH_TIMEOUT_MS,STALL_TIMEOUT_MS,exactHost,normalizeQuestion,questionKey,pickAnswer,pickRuntimeHint,inspectRuntimeHint,loadAnswers,loadSourceAnswers,combineAnswers,findWhetstoneFrame,runMatch,runRounds,run,cleanResult,openWhetstoneFromWorld,followupWhetstone,startControlKind,startWhetstoneMatch,discoverChallengeSurface,surfaceDiagnostic,inspectStartControls,inspectSurfaceHealth};

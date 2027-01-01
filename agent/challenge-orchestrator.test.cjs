'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {exactHost,normalizeQuestion,questionKey,pickAnswer,cleanResult}=require('./challenge-orchestrator.cjs');
test('strict Whetstone hostname',()=>{assert.equal(exactHost('https://whetstone.2026.holidayhackchallenge.com/ws/gravel-pit'),true);assert.equal(exactHost('https://evil.example/whetstone.2026.holidayhackchallenge.com'),false);});
test('question identity uses scenario and template',()=>{const q=normalizeQuestion({index:2,scenario:'a',commandTemplate:'b',options:['-name','-ls']});assert.equal(questionKey(q),'a|b');assert.deepEqual(pickAnswer(q,{'a|b':'-ls'}),{answer:'-ls',index:1});});
test('never submit unknown answer or bad options',()=>{const q=normalizeQuestion({index:1,scenario:'a',commandTemplate:'b',options:['x']});assert.equal(pickAnswer(q,{'a|b':'y'}),null);assert.equal(pickAnswer(q,{}),null);});
test('invalid question rejected',()=>{assert.equal(normalizeQuestion({index:'1',scenario:'a',commandTemplate:'b'}),null);});
test('server-result sanitizer exposes only relevant fields',()=>{assert.deepEqual(cleanResult({won:true,humanCorrect:12,secret:'s'}),{won:true,humanScore:null,humanCorrect:12,totalQuestions:null,highestBotScore:null,minCorrect:null});});
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {runMatch}=require('./challenge-orchestrator.cjs');
test('learning run records revealed answers without submitting',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-whetstone-test-'));
 let n=0;const states=[
  {available:true,state:{phase:'PROMPT',question:{index:1,scenario:'find files',commandTemplate:'find . [blank]',options:[]}}},
  {available:true,state:{phase:'ANSWER',question:{index:1,scenario:'find files',commandTemplate:'find . [blank]',options:['-name','-ls']}}},
  {available:true,state:{phase:'REVEAL',question:{index:1,scenario:'find files',commandTemplate:'find . [blank]',answer:'-name'}}},
  {available:true,state:{phase:'FINAL',challengeResult:{won:false,humanCorrect:0,totalQuestions:1,humanScore:0}}}
 ];
 const frame={isDetached:()=>false,evaluate:async()=>states[Math.min(n++,states.length-1)],page:()=>({screenshot:async()=>{throw Error('no screenshot in mock');}})};
 try{const result=await runMatch(frame,root,{mode:'learn',timeoutMs:3000});assert.equal(result.status,'final-observed');assert.equal(result.answers['find files|find . [blank]'],'-name');assert.equal(result.questions[0].submission,undefined);
 const stored=JSON.parse(await fs.readFile(path.join(result.dir,'questions.json'),'utf8'));assert.equal(stored[0].correctAnswer,'-name');}finally{await fs.rm(root,{recursive:true,force:true});}
});
const {startControlKind,startWhetstoneMatch}=require('./challenge-orchestrator.cjs');
test('startup controls accept precise labels, refuse unrelated buttons',()=>{
 assert.equal(startControlKind('Operation Parts Finder'),'operation');
 assert.equal(startControlKind('Start Match'),'start');
 assert.equal(startControlKind('Join Game'),'start');
 assert.equal(startControlKind('LAUNCH BOT BATTLE',{tag:'button'}),'start');
 assert.equal(startControlKind('LAUNCH BOT BATTLE',{tag:'a',href:'/logout'}),null);
 assert.equal(startControlKind('Launch',{tag:'button'}),null);
 assert.equal(startControlKind('Show Leaderboard'),null);
 assert.equal(startControlKind('Delete all'),null);
});
test('startup refuses ambiguous controls without clicking',async()=>{
 const frame={evaluate:async fn=>fn.toString().includes('typeof currentState')?{available:false}:[{index:0,label:'Start',visible:true,disabled:false,tag:'button'},{index:1,label:'Play',visible:true,disabled:false,tag:'button'}]};
 const r=await startWhetstoneMatch(frame);
 assert.equal(r.status,'manual-start-needed');
 assert.equal(r.reason,'ambiguous-controls');
});
test('a finished Whetstone round restarts only through its unique Try Again button',async()=>{
 let phase='FINAL',clicks=0;
 const frame={
  evaluate:async fn=>fn.toString().includes('typeof currentState')
   ?{available:true,state:{phase}}
   :[{index:3,label:'TRY AGAIN',visible:true,disabled:false,tag:'button'},
     {index:4,label:'MAIN MENU',visible:true,disabled:false,tag:'a'}],
  locator:()=>({nth:index=>({evaluate:async()=>({label:'TRY AGAIN',disabled:false}),click:async()=>{assert.equal(index,3);clicks++;phase='ANSWER';}})})
 };
 const result=await startWhetstoneMatch(frame);
 assert.equal(result.status,'ready');
 assert.equal(result.history[0].kind,'retry');
 assert.equal(clicks,1);
});
const {discoverChallengeSurface,surfaceDiagnostic}=require('./challenge-orchestrator.cjs');
test('surface discovery selects an existing Whetstone tab without creating tabs',async()=>{
 const gameFrame={url:()=> 'https://2026.holidayhackchallenge.com/'};
 const challengeFrame={url:()=> 'https://whetstone.2026.holidayhackchallenge.com/?secret=keep-private',evaluate:async fn=>fn.toString().includes('typeof currentState')?{available:true,state:{phase:'ANSWER'}}:[]};
 const tab={mainFrame:()=>challengeFrame};let calls=0;
 const manager={frames:()=>{calls++;return [{frame:gameFrame,page:{mainFrame:()=>gameFrame},preexisting:true},{frame:challengeFrame,page:tab,preexisting:true}];}};
 const discovery=await discoverChallengeSurface(manager);
 assert.equal(discovery.status,'found');assert.equal(discovery.selected.kind,'tab');assert.equal(discovery.selected.preexisting,true);
 assert.equal(discovery.selected.frame,challengeFrame);assert.equal(calls,1);
 assert.equal(JSON.stringify(surfaceDiagnostic(discovery)).includes('secret'),false);
});
test('surface discovery distinguishes nested iframe from top-level tab',async()=>{
 const hostFrame={url:()=> 'https://2026.holidayhackchallenge.com/'};
 const challengeFrame={url:()=> 'https://whetstone.2026.holidayhackchallenge.com/',evaluate:async fn=>fn.toString().includes('typeof currentState')?{available:false}:[]};
 const game={mainFrame:()=>hostFrame};
 const result=await discoverChallengeSurface({frames:()=>[{frame:challengeFrame,page:game,preexisting:true}]});
 assert.equal(result.status,'found');assert.equal(result.selected.kind,'iframe');
});
test('surface discovery refuses to guess when two candidate tabs match',async()=>{
 const one=()=>({url:()=> 'https://whetstone.2026.holidayhackchallenge.com/',evaluate:async fn=>fn.toString().includes('typeof currentState')?{available:false}:[]});
 const a=one(),b=one();
 const result=await discoverChallengeSurface({frames:()=>[{frame:a,page:{mainFrame:()=>a}},{frame:b,page:{mainFrame:()=>b}}]});
 assert.equal(result.status,'ambiguous');assert.equal(result.reason,'multiple-matching-surfaces');
});
test('surface discovery prefers the one active runtime among duplicate tabs',async()=>{
 const make=active=>({url:()=> 'https://whetstone.2026.holidayhackchallenge.com/',evaluate:async fn=>fn.toString().includes('typeof currentState')?active?{available:true,state:{phase:'ANSWER'}}:{available:false}:[]});
 const a=make(false),b=make(true);
 const result=await discoverChallengeSurface({frames:()=>[{frame:a,page:{mainFrame:()=>a}},{frame:b,page:{mainFrame:()=>b}}]});
 assert.equal(result.status,'found');assert.equal(result.selected.frame,b);
});
test('start control performs browser-native click rather than synthetic DOM click',async()=>{
 const clicked=[];let phase=0;
 const frame={
  evaluate:async fn=>fn.toString().includes('typeof currentState')?(phase?{available:true,state:{phase:'ANSWER'}}:{available:false}):[{index:0,label:'Operation Parts Finder',visible:true,disabled:false,tag:'button'}],
  locator:()=>({nth:()=>({evaluate:async()=>({label:'Operation Parts Finder',disabled:false}),click:async()=>{clicked.push('native');phase=1;}})})
 };
 const result=await startWhetstoneMatch(frame);
 assert.equal(result.status,'ready');assert.deepEqual(clicked,['native']);
});
test('startup retries an initially blank DOM before choosing the unique control',async()=>{
 const {startWhetstoneMatch}=require('./challenge-orchestrator.cjs');
 let observations=0,phase=false,clicks=0;
 const frame={
  evaluate:async fn=>{
   if(fn.toString().includes('typeof currentState'))return phase?{available:true,state:{phase:'ANSWER'}}:{available:false};
   observations++;
   return observations===1?[]:[{index:4,label:'Operation Parts Finder',visible:true,disabled:false,tag:'button'}];
  },
  locator:selector=>({nth:index=>({evaluate:async()=>({label:'Operation Parts Finder',disabled:false}),click:async()=>{assert.equal(index,4);clicks++;phase=true;}})})
 };
 const result=await startWhetstoneMatch(frame);
 assert.equal(result.status,'ready');assert.equal(clicks,1);
});
test('semantic mission detection uses nested title, status and href instead of broad anchor text',()=>{
 const {startControlKind}=require('./challenge-orchestrator.cjs');
 const mission={tag:'a',href:'/save-christmas',title:"The Stone's Trial",status:'Mission Ready',mission:true};
 assert.equal(startControlKind('The Stone\'s Trial The Holiday Hack objective Help Bubble Lightington Mission Ready',mission),'mission');
 assert.equal(startControlKind('Sign Out',{tag:'a',href:'#',title:'Sign Out',mission:false} ),null);
 assert.equal(startControlKind('Gravel Pit',{tag:'a',href:'/gravel-pit/new',title:'Gravel Pit',mission:false}),null);
});
test('mission link is clicked through Playwright after semantic verification',async()=>{
 let clicks=0,activated=false;
 const mission={index:4,label:"The Stone's Trial The Holiday Hack objective Mission Ready",visible:true,disabled:false,tag:'a',href:'/save-christmas',title:"The Stone's Trial",status:'Mission Ready',mission:true};
 const frame={
  evaluate:async fn=>fn.toString().includes('typeof currentState')?(activated?{available:true,state:{phase:'ANSWER'}}:{available:false}):[mission],
  locator:()=>({nth:index=>{assert.equal(index,4);return {evaluate:async fn=>fn.toString().includes('querySelector')?{href:'/save-christmas',title:"The Stone's Trial",status:'Mission Ready'}:{label:mission.label,disabled:false},click:async()=>{clicks++;activated=true;}};}})
 };
 const r=await startWhetstoneMatch(frame);assert.equal(r.status,'ready');assert.equal(clicks,1);assert.equal(r.history[0].kind,'mission');
});


test('Whetstone launch bot battle is clicked after entering mission page',async()=>{
 let phase=null,clicks=0;
 const controls=[
  {index:0,label:'CLI WHETSTONE',visible:true,disabled:false,tag:'a',href:'/',mission:false},
  {index:4,label:'LAUNCH BOT BATTLE',visible:true,disabled:false,tag:'button',href:'',mission:false},
  {index:5,label:'PRACTICE FIND FIRST',visible:true,disabled:false,tag:'a',href:'/sharpen/find/competent',mission:false}
 ];
 const frame={
  evaluate:async fn=>fn.toString().includes('typeof currentState')?(phase?{available:true,state:{phase}}:{available:false}):controls,
  locator:()=>({nth:i=>({evaluate:async()=>({label:controls.find(x=>x.index===i).label,disabled:false}),click:async()=>{assert.equal(i,4);clicks++;phase='ANSWER';}})})
 };
 const r=await startWhetstoneMatch(frame);
 assert.equal(r.status,'ready');assert.equal(clicks,1);assert.equal(r.history[0].label,'LAUNCH BOT BATTLE');
});


test('learning mode has longer phase-aware time budget than ordinary solve',()=>{
 const {MATCH_TIMEOUT_MS,STALL_TIMEOUT_MS}=require('./challenge-orchestrator.cjs');
 assert.ok(MATCH_TIMEOUT_MS.learn>300000);
 assert.ok(MATCH_TIMEOUT_MS.learn>MATCH_TIMEOUT_MS.solve);
 assert.ok(STALL_TIMEOUT_MS>30000);
});
test('a stalled Whetstone runtime terminates with phase diagnostics instead of waiting for total timeout',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-whetstone-stall-'));
 const frame={isDetached:()=>false,evaluate:async()=>({available:true,state:{phase:'ANSWER',question:{index:4,scenario:'s',commandTemplate:'find . [blank]',options:['-name']}}})};
 try{
  const result=await runMatch(frame,root,{mode:'learn',timeoutMs:500,stallTimeoutMs:55,progressIntervalMs:1000});
  assert.equal(result.status,'stalled');
  assert.equal(result.diagnostic.phase,'ANSWER');
  assert.equal(result.diagnostic.lastQuestion,4);
  const summary=JSON.parse(await fs.readFile(path.join(result.dir,'summary.json'),'utf8'));
  assert.equal(summary.diagnostic.lastQuestion,4);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

const {pickRuntimeHint}=require('./challenge-orchestrator.cjs');
test('devCorrectIndex is only accepted in range, including zero',()=>{
 const q=normalizeQuestion({index:1,scenario:'x',commandTemplate:'find [blank]',options:['-name','-ls'],devCorrectIndex:0});
 assert.deepEqual(pickRuntimeHint(q),{index:0,answer:'-name',source:'runtime-devCorrectIndex'});
 assert.equal(pickRuntimeHint({...q,devCorrectIndex:2}),null);
 assert.equal(pickRuntimeHint({...q,devCorrectIndex:-1}),null);
 assert.equal(pickRuntimeHint({...q,devCorrectIndex:null}),null);
});
test('DOM hint accepted only when unique and consistent',()=>{
 const q=normalizeQuestion({index:1,scenario:'x',commandTemplate:'find [blank]',options:['a','b']});
 assert.deepEqual(pickRuntimeHint(q,[1]),{index:1,answer:'b',source:'dom-dev-hint'});
 assert.equal(pickRuntimeHint(q,[0,1]),null);
 assert.equal(pickRuntimeHint({...q,devCorrectIndex:0},[1]),null);
 assert.equal(pickRuntimeHint({...q,devCorrectIndex:0},[0,0]).index,0);
});
test('learn mode observes hint but never submits',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-hint-learn-'));
 let n=0;const states=[
  {available:true,state:{phase:'ANSWER',question:{index:1,scenario:'s',commandTemplate:'find [blank]',options:['a','b'],devCorrectIndex:1}}},
  {available:true,state:{phase:'REVEAL',question:{index:1,scenario:'s',commandTemplate:'find [blank]',answer:'b'}}},
  {available:true,state:{phase:'FINAL',challengeResult:{won:false}}}
 ];
 const frame={isDetached:()=>false,evaluate:async fn=>fn.toString().includes('document.querySelectorAll')?[]:states[Math.min(n++,2)],page:()=>({screenshot:async()=>{throw Error('mock');}})};
 try {const result=await runMatch(frame,root,{mode:'learn',timeoutMs:3000});
   assert.equal(result.questions[0].answerEvidence.runtimeHintPresent,true);
   assert.equal(result.questions[0].submission,undefined);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('solve prioritizes runtime hint over contradictory database and records provenance',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-hint-solve-'));
 let n=0,submitted=0;const states=[
  {available:true,state:{phase:'ANSWER',question:{index:1,scenario:'find',commandTemplate:'find [blank]',options:['wrong','right'],devCorrectIndex:1}}},
  {available:true,state:{phase:'REVEAL',question:{index:1,scenario:'find',commandTemplate:'find [blank]',answer:'right'}}},
  {available:true,state:{phase:'FINAL',challengeResult:{won:true,humanCorrect:1,totalQuestions:1}}}
 ];
 const frame={isDetached:()=>false,evaluate:async(fn,arg)=>{
   const src=fn.toString();
   if(src.includes('submitAnswer(choice)')) {assert.equal(arg.choice,1);submitted++;return {submitted:true};}
   if(src.includes('document.querySelectorAll'))return [];
   return states[Math.min(n++,states.length-1)];
 },page:()=>({screenshot:async()=>{throw Error('mock');}})};
 try{const result=await runMatch(frame,root,{mode:'solve',answers:{'find|find [blank]':'wrong'},timeoutMs:3000});
 assert.equal(result.status,'win-observed');assert.equal(submitted,1);
 assert.equal(result.questions[0].submission.source,'runtime-devCorrectIndex');
 assert.equal(result.questions[0].answerEvidence.disagreement,true);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('independent Whetstone submissions identify answers learned from live reveals',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-independent-whetstone-'));
 let n=0;const states=[
  {available:true,state:{phase:'ANSWER',question:{index:1,scenario:'find',commandTemplate:'find [blank]',options:['-name','-ls']}}},
  {available:true,state:{phase:'REVEAL',question:{index:1,scenario:'find',commandTemplate:'find [blank]',answer:'-name'}}},
  {available:true,state:{phase:'FINAL',challengeResult:{won:true,humanCorrect:1,totalQuestions:1}}}
 ];
 const frame={isDetached:()=>false,evaluate:async(fn)=>{
  const src=fn.toString();
  if(src.includes('submitAnswer(choice)'))return {submitted:true};
  if(src.includes('document.querySelectorAll'))return [];
  return states[Math.min(n++,states.length-1)];
 },page:()=>({screenshot:async()=>{throw Error('mock');}})};
 try{
  const result=await runMatch(frame,root,{mode:'solve',answers:{'find|find [blank]':'-name'},referencePolicy:'deny',timeoutMs:3000});
  const manifest=JSON.parse(await fs.readFile(path.join(result.dir,'manifest.json'),'utf8'));
  assert.equal(manifest.source,'live game observations only');
  assert.equal(result.questions[0].submission.source,'learned-from-live-reveal');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('independent Whetstone learns, retries and stops after the server win',async()=>{
 const {runRounds}=require('./challenge-orchestrator.cjs');
 let attempts=0,retries=0;const saved=[];
 const series=await runRounds({},'unused',{
  mode:'solve',referencePolicy:'deny',maxRounds:3,answerFile:'answers.json',
  playMatch:async(_frame,_root,options)=>{
   attempts++;
   assert.equal(options.referencePolicy,'deny');
   if(attempts===1)return {status:'final-observed',result:{won:false},answers:{one:'answer'},dir:'first'};
   assert.deepEqual(options.answers,{one:'answer'});
   return {status:'win-observed',result:{won:true},answers:{one:'answer'},dir:'second'};
  },
  startMatch:async()=>{retries++;return {status:'ready'};},
  save:async(_file,value)=>saved.push({...value})
 });
 assert.equal(attempts,2);
 assert.equal(retries,1);
 assert.equal(saved.length,2);
 assert.deepEqual(series.rounds.map(round=>round.serverWon),[false,true]);
 assert.equal(JSON.stringify(series.rounds).includes('answer'),false);
 await assert.rejects(runRounds({},'unused',{maxRounds:6}),/maxRounds/);
});

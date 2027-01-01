'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {impersonationTarget,flagFromSecrets,apiJson,challengePage,waitForPanel,waitForChallengeForm}=require('./kubernetes-solver.cjs');
const {kubernetesProof}=require('./story-technical.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');

test('Kubernetes review requires a complete, named Service Account impersonation rule',()=>{
 const review={kind:'SelfSubjectRulesReview',status:{incomplete:false,resourceRules:[
  {verbs:['list'],apiGroups:[''],resources:['secrets']},
  {verbs:['impersonate'],apiGroups:[''],resources:['serviceaccounts'],resourceNames:['reader']}
 ]}};
 assert.equal(impersonationTarget(review),'reader');
 assert.throws(()=>impersonationTarget({...review,status:{...review.status,incomplete:true}}),/incomplete/);
 assert.throws(()=>impersonationTarget({...review,status:{...review.status,resourceRules:[{verbs:['get'],apiGroups:[''],resources:['serviceaccounts'],resourceNames:['reader']}]}}),/one named/);
});

test('only a uniquely named Secret in the observed namespace yields a flag',()=>{
 const flag='HHC{from_live_secret}';
 const secret={metadata:{namespace:'challenge',name:'ctf-flag'},data:{flag:Buffer.from(flag).toString('base64')}};
 assert.equal(flagFromSecrets({kind:'SecretList',items:[secret]},'challenge'),flag);
 assert.throws(()=>flagFromSecrets({kind:'SecretList',items:[secret]},'other'),/one flag/);
 assert.throws(()=>flagFromSecrets({kind:'SecretList',items:[secret,secret]},'challenge'),/one flag/);
 assert.throws(()=>flagFromSecrets({kind:'Status',items:[secret]},'challenge'),/Secrets list/);
});

test('API JSON parsing ignores ping output and rejects non-JSON',()=>{
 assert.equal(apiJson('ping: invalid\n{"kind":"SecretList"}').kind,'SecretList');
 assert.throws(()=>apiJson('ping: invalid'),/JSON/);
});

test('Story proof omits the flag and requires the live investigation chain',async()=>{
 const adapter=defaultRegistry().forObjective('objK8s');
 assert.equal(adapter.capabilities.storyPath,true);
 const result={status:'technical-complete',baselineObserved:true,shellMarkerObserved:true,tokenMountObserved:true,apiReviewComplete:true,impersonationTarget:'reader',secretListObserved:true,flagFormatVerified:true,submission:{status:'already-complete'},flag:'HHC{must_not_log}'};
 assert.equal((await adapter.verifyTechnicalCompletion(result)).verified,true);
 assert.equal((await adapter.verifyTechnicalCompletion({...result,secretListObserved:false})).verified,false);
 assert.equal(JSON.stringify(kubernetesProof(result)).includes('must_not_log'),false);
});

test('Kubernetes discovers its renamed Grand Gallery terminal and Morcel',async()=>{
 const adapter=defaultRegistry().forObjective('objK8s');
 const scene={area:'gallery',terminals:[{id:'termK8s'}],npcs:[{id:'morcelnougat-editor-26bf545128'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).surface,'story-terminal:gallery:termK8s');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'command'})})).surface,'story-terminal:command:termK8s');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'approach'})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,npcs:[]})})).status,'story-surfaces-not-unique');
});

test('Kubernetes Story execution requires Morcel contact before launching the terminal',async()=>{
 const adapter=defaultRegistry().forObjective('objK8s');
 const result=await adapter.execute({game:{},state:async()=>({area:'command',progression:{tokens:[]},npcs:[]})});
 assert.equal(result.status,'story-prerequisite-incomplete');
 assert.equal(result.gate,'morcel-dialogue');
});

test('KubeChall reuses an open instance and brings its tab to the front',async()=>{
 let focused=0;
 const instance={url:()=> 'https://kubechall-example.gx.holidayhackchallenge.com/',
  locator:()=>({count:async()=>1}),bringToFront:async()=>{focused++;}};
 const game={context:()=>({pages:()=>[instance]})};
 const result=await challengePage(game);
 assert.equal(result.status,'opened');assert.equal(result.reused,true);
 assert.equal(result.page,instance);assert.equal(focused,1);
});

test('Kubernetes Story reports its Morcel and Angel gate before opening a tab',async()=>{
 const game={context:()=>({pages:()=>[]})};
 const result=await challengePage(game,{state:async()=>({progression:{tokens:['morcelnougat-editor-26bf545128^^^teaser']}})});
 assert.equal(result.status,'story-prerequisite-incomplete');
 assert.equal(result.gate,'morcel-angel');
});

test('GateXOR panel wait tolerates a late-mounted panel and still times out',async()=>{
 let calls=0;
 const late={locator:()=>({count:async()=>++calls>=2?1:0})};
 await waitForPanel(late,{timeoutMs:500,pollMs:1});
 assert.equal(calls,2);
 await assert.rejects(waitForPanel({locator:()=>({count:async()=>0})},{timeoutMs:20,pollMs:1}),/GateXOR panel is unavailable/);
});

test('KubeChall form wait reloads a booting page and times out',async()=>{
 let checks=0,reloads=0;
 const page={locator:()=>({count:async()=>++checks>=3?11:0}),reload:async()=>{reloads++;}};
 const result=await waitForChallengeForm(page,{timeoutMs:500,pollMs:1,reloadEveryMs:0});
 assert.equal(result.options,11);
 assert.ok(reloads>=1);
 await assert.rejects(waitForChallengeForm({locator:()=>({count:async()=>0}),reload:async()=>{}},{timeoutMs:20,pollMs:1,reloadEveryMs:1}),/did not become ready/);
});

test('GateXOR connects before launch and focuses its nested challenge tab',async()=>{
 const actions=[];let linked=false;let pages=[];
 const instance={url:()=> 'https://kubechall-example.gx.holidayhackchallenge.com/',
  waitForLoadState:async()=>actions.push('loaded'),bringToFront:async()=>actions.push('focused')};
 const link={count:async()=>linked?1:0,waitFor:async()=>{actions.push('link-ready');linked=true;},
  evaluate:async()=>({href:instance.url(),target:'_blank'}),click:async()=>{actions.push('link-click');pages.push(instance);}};
 const button={waitFor:async()=>actions.push('button-ready'),isDisabled:async()=>false,
  click:async()=>actions.push('launch-click')};
 const gate={url:()=> 'https://gatexor.2026.holidayhackchallenge.com/timey-whimey',
  locator:selector=>selector==='#gxor-panel'?{count:async()=>1}:selector==='#gxor-launch'?button:link,
  waitForFunction:async()=>actions.push('gate-ready'),evaluate:async()=>null};
 pages=[gate];const game={context:()=>({pages:()=>pages})};
 const result=await challengePage(game);
 assert.equal(result.status,'opened');assert.equal(result.page,instance);
 assert.deepEqual(actions,['button-ready','gate-ready','gate-ready','launch-click','link-ready','link-click','loaded','focused']);
});

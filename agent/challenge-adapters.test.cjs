'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {validateAdapter,ChallengeAdapterRegistry,portalAdapter,defaultRegistry}=require('./challenge-adapters.cjs');

function adapter(id,objectiveId){return {id,objectiveIds:[objectiveId],discover:async()=>({}),execute:async()=>({}),verifyTechnicalCompletion:async()=>({verified:false}),verifyObjectiveCompletion:async()=>({npcContacted:false,objectiveVerified:false})};}

test('adapter contract fails closed on missing methods',()=>{
 assert.throws(()=>validateAdapter({id:'bad',objectiveIds:['objBad']}),/missing discover/);
});

test('registry selects one specialist per objective',()=>{
 const registry=new ChallengeAdapterRegistry([adapter('one','objOne')]);
 assert.equal(registry.forObjective('objOne').id,'one');
 assert.equal(registry.forObjective('objMissing'),null);
 assert.throws(()=>registry.register(adapter('two','objOne')),/already handled/);
});

test('default registry exposes Whetstone and Portal capabilities',()=>{
 const list=defaultRegistry().list();
 assert.deepEqual(list.map(x=>x.id),['whetstone','holiday-portal','holiday-hack-hero','sql-injection','reversing-introduction','buffer-overflow','shared-responsibility-sorting','jigsaw-pyramid','dtmf','race-condition','sarif-remediation','prishing','frostlink-router','nemetwiist-coupon','nemetwiist-security-desk','cold-trail','snackey','kubernetes-introduction','eighth-glyph','homeforge-printer','santas-ice','holiday-hack-z','frostlink-sabotage']);
 assert.equal(list.find(x=>x.id==='holiday-portal').capabilities.separateLeaderboardVerification,true);
});

test('FrostLink requires a verified abort chain rather than a prior badge',async()=>{
 const adapter=defaultRegistry().forObjective('objFrostLink');
 assert.equal(adapter.capabilities.solutionOrigin,'reference-assisted');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'coldstorage',terminals:[{id:'termFrostLink'}]})})).status,'found');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',badgeObserved:true})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',gateway:{operatorRoutesVerified:true},release:{signedRunVerified:true,relayImported:true,xdpDetached:true,tailCallRepaired:true,uplinkArmed:true},launch:{pcbVerified:true,emergencyStopAccepted:true}})).verified,true);
});

test('Whetstone recognises the renamed Corridor Story scene',async()=>{
 const whetstone=defaultRegistry().forObjective('objWhetstone');
 const scene={area:'corridor',terminals:[{id:'termPortal',name:'Holiday Portal'},{id:'termWhetstone',name:'CLI Whetstone'}]};
 assert.equal((await whetstone.discover({game:{},state:async()=>scene})).surface,'story-terminal:corridor:termWhetstone');
 assert.equal((await whetstone.discover({game:{},state:async()=>({...scene,area:'pyramid'})})).status,'story-terminal-not-unique');
});

test('Holiday Hack Hero is selected for objHero',()=>{const adapter=defaultRegistry().forObjective('objHero');assert.equal(adapter.id,'holiday-hack-hero');assert.equal(adapter.capabilities.phaser,true);});
test('Holiday Hack Hero cannot be verified from an existing badge alone',async()=>{const verify=defaultRegistry().forObjective('objHero').verifyTechnicalCompletion;assert.equal((await verify({status:'challenge-complete'})).verified,false);assert.equal((await verify({status:'technical-complete',verification:{accepted:true,accuracy:97},completionResponses:[{httpStatus:200,success:true,challengeCompleted:true}]})).verified,true);});
test('SQL Injection is selected for objSqlInjection',()=>{const adapter=defaultRegistry().forObjective('objSqlInjection');assert.equal(adapter.id,'sql-injection');assert.equal(adapter.capabilities.web,true);});
test('Reversing Introduction is selected for objReverse',()=>{const adapter=defaultRegistry().forObjective('objReverse');assert.equal(adapter.id,'reversing-introduction');assert.equal(adapter.capabilities.reverseEngineering,true);});
test('Reversing Introduction discovers its Grand Gallery terminal and Poinsettia',async()=>{
 const adapter=defaultRegistry().forObjective('objReverse');
 assert.equal(adapter.capabilities.storyPath,true);
 const scene={area:'gallery',terminals:[{id:'termReverse'}],npcs:[{id:'poinsettiamcmittens-editor-c4882b475f'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).surface,'story-terminal:gallery:termReverse');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'command'})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,npcs:[]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',completed:9,submitted:9,knowledgeSource:'live-binary-views',sourceHashes:{a:1,b:2,c:3,d:4,e:5,f:6}})).verified,true);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',completed:9,submitted:0,knowledgeSource:'live-binary-views',sourceHashes:{a:1,b:2,c:3,d:4,e:5,f:6}})).verified,false);
});
test('Buffer Overflow is selected for objBuffer',()=>{const adapter=defaultRegistry().forObjective('objBuffer');assert.equal(adapter.id,'buffer-overflow');assert.equal(adapter.capabilities.sandboxed,true);});
test('Buffer Overflow Story path discovers its Subterranean Chamber terminal and Ginger',async()=>{
 const adapter=defaultRegistry().forObjective('objBuffer');
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal(adapter.capabilities.solutionOrigin,'reference-assisted');
 const scene={area:'subchamber',terminals:[{id:'termBuffer'}],npcs:[{id:'gingerbreddie-editor-9a1fde4340'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).surface,'story-terminal:subchamber:termBuffer');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'gallery'})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,npcs:[]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',completed:9,submitted:9})).verified,true);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',completed:9,submitted:0})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'step-unverified',completed:9,submitted:9})).verified,false);
});
test('Sorting is selected for objSorting',()=>{const adapter=defaultRegistry().forObjective('objSorting');assert.equal(adapter.id,'shared-responsibility-sorting');assert.equal(adapter.capabilities.api,true);});
test('Sorting discovers its Story terminal and requires a fresh technical victory',async()=>{
 const adapter=defaultRegistry().forObjective('objSorting');
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'approach',terminals:[{id:'termSorting'}]})})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'corridor',terminals:[{id:'termSorting'}]})})).status,'story-terminal-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'already-complete',won:true})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',won:true,turns:0})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',won:true,turns:12})).verified,true);
});
test('Jigsaw is selected for objJigsaw',()=>{const adapter=defaultRegistry().forObjective('objJigsaw');assert.equal(adapter.id,'jigsaw-pyramid');assert.equal(adapter.capabilities.cryptography,true);});
test('Jigsaw Story path discovers its Subterranean Chamber terminal and requires server acceptance',async()=>{
 const adapter=defaultRegistry().forObjective('objJigsaw');
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal(adapter.capabilities.solutionOrigin,'reference-assisted');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'subchamber',terminals:[{id:'termJigsaw'}]})})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'passageway',terminals:[{id:'termJigsaw'}]})})).status,'story-terminal-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',serverAccepted:true,level:9,elapsedMs:600000})).verified,true);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',serverAccepted:true,level:8})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'submission-rejected',serverAccepted:false,level:9})).verified,false);
});
test('DTMF is selected for objDTMF',()=>{const adapter=defaultRegistry().forObjective('objDTMF');assert.equal(adapter.id,'dtmf');assert.equal(adapter.capabilities.audioForensics,true);});
test('DTMF Story path finds Shifty and rejects an unsupported scene',async()=>{
 const adapter=defaultRegistry().forObjective('objDTMF');
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'approach',npcs:[{id:'shiftymcshuffles'}]})})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'command',npcs:[{id:'shiftymcshuffles'}]})})).status,'story-npc-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'already-complete',analysis:{sequence:'12345678',events:Array(8)}})).verified,false);
});
test('DTMF Story execution requires Shifty to provide the recording first',async()=>{
 const adapter=defaultRegistry().forObjective('objDTMF');
 const game={},actions=[];
 const context={game,state:async()=>({area:'approach',npcs:[{id:'shiftymcshuffles'}]}),
  navigate:async()=>actions.push('navigate'),talk:async()=>{actions.push('talk');return {unique:[{text:'Welcome to the game.'}]};}};
 const result=await adapter.execute(context);
 assert.equal(result.status,'recording-not-observed');
 assert.deepEqual(actions,['navigate','talk']);
});
test('SN4CK3Y Story path requires both terminals and Fitzy',async()=>{
 const adapter=defaultRegistry().forObjective('objSnackey');
 assert.equal(adapter.capabilities.storyPath,true);
 const scene={area:'command',terminals:[{id:'termSnackey'},{id:'termSnackeyTerm'}],npcs:[{id:'fitzyshortstack-editor'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,terminals:[{id:'termSnackey'}]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',ticketObserved:true,morseSymbolCount:16,baselineDenied:true,preferencesAccepted:true,vaultUnlocked:false,panelState:'vending'})).verified,false);
});
test('Race Condition is selected for objRace',()=>{const adapter=defaultRegistry().forObjective('objRace');assert.equal(adapter.id,'race-condition');assert.equal(adapter.capabilities.toctou,true);});
test('SARIF is selected for objSarif',()=>{const adapter=defaultRegistry().forObjective('objSarif');assert.equal(adapter.id,'sarif-remediation');assert.equal(adapter.capabilities.staticAnalysis,true);});
test('SARIF Story path discovers its observed Castle Approach terminal',async()=>{
 const adapter=defaultRegistry().forObjective('objSarif');
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'approach',terminals:[{id:'termSarif'}]})})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({area:'corridor',terminals:[{id:'termSarif'}]})})).status,'story-terminal-not-unique');
});
test('Cold Trail is selected for objMicrosoft',()=>{const adapter=defaultRegistry().forObjective('objMicrosoft');assert.equal(adapter.id,'cold-trail');assert.equal(adapter.capabilities.incidentResponse,true);});
test('3D Printer is selected for objPrinter',()=>{const adapter=defaultRegistry().forObjective('objPrinter');assert.equal(adapter.id,'homeforge-printer');assert.equal(adapter.capabilities.hardwareForensics,true);});
test('Holiday Hack Z is selected for objHHZ',()=>{const adapter=defaultRegistry().forObjective('objHHZ');assert.equal(adapter.id,'holiday-hack-z');assert.equal(adapter.capabilities.cryptography,true);});

test('Cold Trail requires a live Story surface and complete investigation evidence',async()=>{
 const adapter=defaultRegistry().forObjective('objMicrosoft');
 assert.equal(adapter.capabilities.storyPath,true);
 const scene={area:'vestibule',terminals:[{id:'termMicrosoft'}],npcs:[{id:'bowninecandle-editor-c7a54eff72'}]};
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'gallery'})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete'})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',objectiveCount:19,completedCount:19,decodedHostObserved:true,correlatedIncidents:true,containmentVerified:true,submission:{status:'accepted'}})).verified,true);
});

test('Portal verification preserves three independent outcomes',async()=>{
 const verify=portalAdapter().verifyTechnicalCompletion;
 const complete=await verify({status:'technical-complete',serverAccepted:true,progressAdvanced:true,finalComplete:true,leaderboardRegistered:false});
 assert.equal(complete.verified,true);
 assert.equal(complete.leaderboardRegistered,false);
 assert.equal((await verify({response:{accepted:true},issuedHighest:8,finalComplete:false})).verified,false);
 assert.equal((await verify({response:{accepted:true},leaderboardRegistered:true})).verified,false);
});

test('Whetstone uses CTF badge provider for final objective verification',async()=>{
 const adapter=defaultRegistry().forObjective('objWhetstone');
 const calls=[];
 const result=await adapter.verifyObjectiveCompletion(null,{ctfProvider:{verifyComplete:async id=>{calls.push(id);return {verified:true,method:'badge'};}}});
 assert.deepEqual(result,{verificationKind:'ctf-badge',npcContacted:false,objectiveVerified:true,method:'badge'});
 assert.deepEqual(calls,['objWhetstone']);
});

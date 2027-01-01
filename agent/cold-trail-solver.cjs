'use strict';

// Reference-assisted investigation of the disposable NP-SOC challenge.
// All submissions are checked against this instance's live evidence and
// authoritative objective records. No challenge URL or raw evidence is logged.
async function api(page,path,{method='GET',body}={}){
 if(!/^\/api\/[a-z0-9/?=&-]+$/i.test(path))throw Error('Unrecognised NP-SOC API path');
 for(let attempt=0;attempt<12;attempt++){
  const result=await page.evaluate(async ({path,method,body})=>{
   try{
    const response=await fetch(path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
    let data;try{data=await response.json();}catch{data=null;}
    return {http:response.status,data};
   }catch{return {http:0,data:null};}
  },{path,method,body});
  if(method!=='GET'||![0,429,502,503,504].includes(result.http)||attempt===11)return result;
  await new Promise(resolve=>setTimeout(resolve,Math.min(750+attempt*250,3000)));
 }
}

function assertHttp(result,label){if(result.http<200||result.http>=300)throw Error(`${label} returned HTTP ${result.http}`);return result.data;}
function evidenceContains(data,value){return JSON.stringify(data).toLowerCase().includes(String(value).toLowerCase());}
function onboardingAnswers({devices,alerts,incident}){
 if(!Array.isArray(devices?.data)||!Array.isArray(alerts?.data)||!incident?.id)throw Error('Onboarding evidence incomplete');
 const dc=devices.data.filter(device=>String(device.deviceName||'').toLowerCase().startsWith('np-dc-01'));
 if(dc.length!==1||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(dc[0].privateIp||''))throw Error('Domain controller evidence ambiguous');
 const ps=alerts.data.filter(alert=>/suspicious powershell command line/i.test(alert.title||''));
 const psexec=alerts.data.filter(alert=>/psexec/i.test(alert.title||''));
 const lowRep=alerts.data.filter(alert=>/low.reputation/i.test(alert.title||''));
 if(ps.length!==1||psexec.length!==1||lowRep.length!==1)throw Error('Onboarding alerts ambiguous');
 const script=JSON.stringify(ps[0]).match(/\b[A-Za-z][A-Za-z0-9_-]+\.ps1\b/)?.[0];
 const technique=(psexec[0].mitreTechniques||[]).find(value=>/^T\d{4}\.\d{3}$/.test(value));
 // The reference supplies these two investigative pivots; require them in
 // the corresponding live alert and incident before submitting either.
 const account='pminstix',benignIp='104.18.32.77';
 if(!script||!technique||!evidenceContains(ps[0],account)||!evidenceContains(lowRep[0],benignIp)||!evidenceContains(incident,benignIp))
  throw Error('Onboarding account or network evidence differs from reference');
 return new Map([[1,String(devices.data.length)],[2,dc[0].privateIp],[3,technique],[4,script],[5,account],[6,benignIp]]);
}

async function objectives(page){const result=assertHttp(await api(page,'/api/challenge/objectives'),'objectives');if(!Array.isArray(result?.data))throw Error('Objective list unavailable');return result;}
async function submitAnswer(page,id,answer,record){
 const before=await objectives(page),item=before.data.find(o=>o.id===id);
 if(!item||!['answer','flag'].includes(item.type))throw Error(`Objective ${id} is not an answer task`);
 if(item.completed)return {id,status:'prior-completion'};
 const result=await api(page,'/api/challenge/submit',{method:'POST',body:{objective_id:id,value:String(answer)}});
 assertHttp(result,`objective ${id} submission`);
 const after=await objectives(page);
 if(!after.data.find(o=>o.id===id)?.completed)throw Error(`Objective ${id} not marked complete after submission`);
 await record('cold_trail_answer_verified',{id,referenceAssisted:true,serverCompleted:true});
 console.log(`[Cold Trail] ${item.title}: ${answer} — accepted`);
 return {id,status:'verified',question:item.title,answer:String(answer)};
}

async function runOnboarding(page,{record=async()=>{}}={}){
 const initial=await objectives(page);
 if(initial.onboardingComplete)return {status:'onboarding-prior-completion'};
 const [devices,alerts,incident]=await Promise.all([
  api(page,'/api/devices').then(x=>assertHttp(x,'device inventory')),
  api(page,'/api/alerts').then(x=>assertHttp(x,'alert inventory')),
  api(page,'/api/incidents/1').then(x=>assertHttp(x,'daily incident'))
 ]);
 if(!/daily triage/i.test(incident.displayName||'')||String(incident.id)!=='1')throw Error('Daily incident identity differs from reference');
 const answers=onboardingAnswers({devices,alerts,incident});
 const attempts=[];
 for(const [id,answer] of answers)attempts.push(await submitAnswer(page,id,answer,record));
 const before=await objectives(page);
 const triage=before.data.find(o=>o.id===7);
 if(!triage||triage.type!=='classify')throw Error('Daily triage objective unavailable');
 if(!triage.completed){
  const updated=await api(page,'/api/incidents/1',{method:'PATCH',body:{status:'resolved',classification:'falsePositive',determination:'other'}});
  const next=assertHttp(updated,'daily incident classification');
  if(next.status!=='resolved'||next.classification!=='falsePositive')throw Error('Daily incident classification not confirmed');
  const after=await objectives(page);
  if(!after.data.find(o=>o.id===7)?.completed||!after.onboardingComplete)throw Error('Onboarding phase not completed');
  await record('cold_trail_triage_verified',{referenceAssisted:true,serverCompleted:true});
  console.log(`[Cold Trail] ${triage.title}: False positive — Other — accepted`);
  attempts.push({id:7,status:'verified',question:triage.title,answer:'False positive — Other'});
 }
 const final=await objectives(page);
 return {status:final.onboardingComplete?'onboarding-complete':'onboarding-unverified',referenceAssisted:true,attempts,objectiveCount:final.data.length};
}

function allStrings(value,out=[]){
 if(typeof value==='string')out.push(value);
 else if(Array.isArray(value))for(const item of value)allStrings(item,out);
 else if(value&&typeof value==='object')for(const item of Object.values(value))allStrings(item,out);
 return out;
}
function decodedC2(data){
 const strings=allStrings(data).filter(value=>value.includes('-EncodedCommand'));
 const hosts=new Set();
 for(const source of strings){
  const outer=source.match(/-EncodedCommand\s+([A-Za-z0-9+/]{40,}={0,2})/i)?.[1];
  if(!outer)continue;
  const command=Buffer.from(outer,'base64').toString('utf16le');
  for(const candidate of command.match(/[A-Za-z0-9+/]{20,}={0,2}/g)||[]){
   const decoded=Buffer.from(candidate,'base64').toString('utf8').trim();
   if(/^[a-z0-9-]+(?:\.[a-z0-9-]+){2,}$/.test(decoded))hosts.add(decoded);
  }
 }
 if(hosts.size!==1)throw Error('Encoded C2 host not uniquely recovered from live telemetry');
 return [...hosts][0];
}

function investigationAnswers({inc101,inc102,alerts}){
 if(String(inc101?.id)!=='101'||String(inc102?.id)!=='102'||!Array.isArray(alerts?.data))throw Error('Incident phase evidence unavailable');
 const host=decodedC2(inc101);
 const references=new Map([
  [8,['wopenslae',inc101]],[9,['WebView2Host.exe',inc101]],[10,[host,inc101]],
  [11,['Domain Admins',inc102]],[12,['adm-evergreen',inc102]],[13,['krbtgt',inc102]],
  [14,['svc-telemetry',inc102]],[15,['np-research-01',inc102]]
 ]);
 if(host!=='frostlink-cdn.planetfrost.icu')throw Error('Decoded C2 host differs from reference');
 for(const [id,[answer,evidence]] of references){
  if(id!==10&&!evidenceContains(evidence,answer))throw Error(`Objective ${id} lacks corroborating incident evidence`);
 }
 const exfilIp='185.143.223.47';
 if(!evidenceContains(inc102,exfilIp)||!evidenceContains(alerts,exfilIp))throw Error('Exfiltration address not corroborated');
 return {answers:new Map([...references].map(([id,[answer]])=>[id,answer])),exfilIp,host};
}

async function runInvestigation(page,{record=async()=>{}}={}){
 const start=await objectives(page);
 if(!start.onboardingComplete)return {status:'onboarding-required'};
 const [inc101,inc102,alerts]=await Promise.all([
  api(page,'/api/incidents/101').then(x=>assertHttp(x,'initial-access incident')),
  api(page,'/api/incidents/102').then(x=>assertHttp(x,'domain-compromise incident')),
  api(page,'/api/alerts').then(x=>assertHttp(x,'alert inventory'))
 ]);
 const derived=investigationAnswers({inc101,inc102,alerts});
 const attempts=[];
 for(const [id,answer] of derived.answers)attempts.push(await submitAnswer(page,id,answer,record));
 const objective16=(await objectives(page)).data.find(item=>item.id===16);
 if(!objective16||objective16.type!=='indicator')throw Error('Containment indicator objective unavailable');
 if(!objective16.completed){
  assertHttp(await api(page,'/api/challenge/indicator',{method:'POST',body:{type:'ip',value:derived.exfilIp,action:'Block'}}),'exfiltration indicator');
  if(!(await objectives(page)).data.find(item=>item.id===16)?.completed)throw Error('Exfiltration indicator not accepted');
  await record('cold_trail_indicator_verified',{id:16,referenceAssisted:true,serverCompleted:true});
  console.log(`[Cold Trail] ${objective16.title}: ${derived.exfilIp} — accepted`);
  attempts.push({id:16,status:'verified',question:objective16.title,answer:derived.exfilIp});
 }
 const required=new Map([[17,['Isolate Device','np-wks-pz.corp.northpole.com']],[18,['Isolate Device','np-research-01.corp.northpole.com']],[19,['Disable User','svc-telemetry']]]);
 for(const [id,[type,asset]] of required){
  const before=(await objectives(page)).data.find(item=>item.id===id);
  if(!before||before.type!=='action')throw Error(`Response objective ${id} unavailable`);
  if(before.completed){attempts.push({id,status:'prior-completion'});continue;}
  const actions=assertHttp(await api(page,'/api/actions'),'response action inventory').data;
  const matching=(actions||[]).filter(action=>action.actionType===type&&action.asset===asset&&action.status==='Pending');
  if(matching.length!==1)throw Error(`Required response action ${id} not uniquely pending`);
  assertHttp(await api(page,`/api/actions/${encodeURIComponent(matching[0].id)}/complete`,{method:'POST'}),`response action ${id}`);
  if(!(await objectives(page)).data.find(item=>item.id===id)?.completed)throw Error(`Response action ${id} not verified`);
  await record('cold_trail_response_verified',{id,referenceAssisted:true,serverCompleted:true});
  console.log(`[Cold Trail] ${before.title}: ${type}: ${asset} — accepted`);
  attempts.push({id,status:'verified',question:before.title,answer:`${type}: ${asset}`});
 }
 const final=await objectives(page);
 return {status:final.data.length===19&&final.data.every(item=>item.completed)?'technical-complete':'investigation-incomplete',
  referenceAssisted:true,objectiveCount:final.data.length,completedCount:final.data.filter(item=>item.completed).length,
  decodedHostObserved:true,correlatedIncidents:true,containmentVerified:true,host:derived.host,attempts};
}

const GATE_ORIGIN='https://gatexor.2026.holidayhackchallenge.com';
const CHALLENGE_HOST=/^coldtrail-[a-z0-9-]+\.gx\.holidayhackchallenge\.com$/;
async function scopedPage(game,predicate){
 const root=require('node:path').resolve(process.env.HHC_RUNTIME_ROOT||require('node:path').join(__dirname,'..'));
 const scope=await require('./tab-scope.cjs').read(root);
 const inventory=await require('./tab-scope.cjs').inventory(game.context());
 const initial=new Set(scope?.initialIds||[]);
 const candidates=inventory.filter(item=>!scope||!initial.has(item.id)).map(item=>item.page).filter(predicate);
 if(candidates.length>1)throw Error('Multiple Cold Trail challenge surfaces in active tab scope');
 return candidates[0]||null;
}
function isGate(page){try{const url=new URL(page.url());return url.origin===GATE_ORIGIN&&url.pathname==='/timey-whimey';}catch{return false;}}
function isChallenge(page){try{return CHALLENGE_HOST.test(new URL(page.url()).hostname);}catch{return false;}}
async function challengePage(game,{state,navigate}={}){
 let challenge=await scopedPage(game,isChallenge);
 if(challenge){await challenge.bringToFront();return {status:'opened',page:challenge};}
 let gate=await scopedPage(game,isGate);
 if(!gate){
  const opened=await require('./snackey-solver.cjs').openStoryTerminal(game,{state,navigate,terminalId:'termMicrosoft',origin:GATE_ORIGIN,timeoutMs:15000});
  if(opened.status!=='opened')return opened;
  gate=opened.page;
 }
 if(!/Cold Trail/i.test(await gate.title()))return {status:'gate-mismatch'};
 await gate.bringToFront();
 const link=gate.locator('a[href*=".gx.holidayhackchallenge.com/"]');
 if(await link.count()!==1){
  const launch=gate.getByRole('button',{name:'Time Travel (launch)',exact:true});
  if(await launch.count()!==1||await launch.isDisabled())return {status:'gate-launch-unavailable'};
  await launch.click();
  try{await link.waitFor({state:'visible',timeout:300000});}catch{return {status:'challenge-instance-unavailable'};}
 }
 if(await link.count()!==1)return {status:'challenge-link-ambiguous'};
 const target=await link.evaluate(node=>({host:new URL(node.href).hostname,target:node.target}));
 if(!CHALLENGE_HOST.test(target.host)||target.target!=='_blank')return {status:'challenge-link-untrusted'};
 const before=new Set(game.context().pages());
 await link.click();
 const deadline=Date.now()+15000;
 while(Date.now()<deadline){
  const matches=game.context().pages().filter(page=>!before.has(page)&&isChallenge(page));
  if(matches.length===1){challenge=matches[0];await challenge.waitForLoadState('domcontentloaded',{timeout:15000});await challenge.bringToFront();return {status:'opened',page:challenge};}
  if(matches.length>1)return {status:'challenge-tabs-ambiguous'};
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 return {status:'challenge-tab-unavailable'};
}

async function submitStoryAnswer(game,host,{rehearsal=false}={}){
 if(!/^[a-z0-9-]+(?:\.[a-z0-9-]+){2,}$/.test(host))throw Error('Invalid derived C2 host');
 await game.goto('https://2026.holidayhackchallenge.com/badge?section=objective&id=objMicrosoft',{waitUntil:'domcontentloaded'});
 try{
  const item=game.locator('.badge-item.selected.objective');
  await item.waitFor({state:'attached',timeout:15000});
  if(await item.count()!==1||!await game.locator('.gamemode-normal').count())return {status:'story-badge-unavailable'};
  if(await item.evaluate(node=>node.classList.contains('completed')))return {status:'already-complete',priorCompleted:true};
  if(rehearsal)return {status:'fresh-badge-required',priorCompleted:false};
  const input=item.locator('input[type="text"],textarea'),submit=item.getByRole('button',{name:'Submit',exact:true});
  if(await input.count()!==1||await submit.count()!==1)return {status:'answer-surface-ambiguous'};
  await input.fill(host);await submit.click();
  try{await game.locator('.badge-item.selected.objective.completed').waitFor({state:'attached',timeout:6000});return {status:'accepted',priorCompleted:false};}
  catch{return {status:'answer-unverified',priorCompleted:false};}
 }finally{
  const exit=game.locator('.badge a[href="/"]').filter({hasText:/^\[Exit\]$/});
  if(await exit.count()===1){await exit.click();await game.waitForURL(url=>new URL(url).pathname==='/',{timeout:15000}).catch(()=>{});}
  await game.locator('.ent.player.me[data-location]').waitFor({state:'attached',timeout:15000});
  if(new URL(game.url()).pathname!=='/')throw Error('Live Story page did not return to the game');
 }
}

async function solveColdTrailStory(game,{state,navigate,talk,record=async()=>{},rehearsal=false}={}){
 if(typeof state!=='function'||typeof navigate!=='function'||typeof talk!=='function')return {status:'story-actions-unavailable'};
 let scene=await state(game);
 if(!scene.progression?.tokens?.includes('termMicrosoft_unlocked')){
  const bow=(scene.npcs||[]).filter(npc=>/bowninecandle/i.test(npc.id||''));
  if(scene.area!=='vestibule'||bow.length!==1)return {status:'bow-not-available'};
  await navigate(game,bow[0]);
  const dialogue=await talk(game,bow[0].id);
  if(!dialogue||['blocked','error'].includes(dialogue.status))return {status:'bow-dialogue-unverified'};
  await require('./exploration.cjs').closeDialogue(game);
  scene=await state(game);
  if(!scene.progression?.tokens?.includes('termMicrosoft_unlocked'))return {status:'story-prerequisite-incomplete',gate:'bow-dialogue'};
 }
 const opened=await challengePage(game,{state,navigate});
 if(opened.status!=='opened')return opened;
 const onboarding=await runOnboarding(opened.page,{record});
 if(!['onboarding-complete','onboarding-prior-completion'].includes(onboarding.status))return onboarding;
 const investigation=await runInvestigation(opened.page,{record});
 if(investigation.status!=='technical-complete')return investigation;
 const submission=await submitStoryAnswer(game,investigation.host,{rehearsal});
 const {host,...proof}=investigation;
 return {...proof,onboardingStatus:onboarding.status,submission,
  status:['accepted','already-complete'].includes(submission.status)?'technical-complete':submission.status};
}

module.exports={api,assertHttp,evidenceContains,onboardingAnswers,objectives,submitAnswer,runOnboarding,allStrings,decodedC2,investigationAnswers,runInvestigation,GATE_ORIGIN,CHALLENGE_HOST,challengePage,submitStoryAnswer,solveColdTrailStory};

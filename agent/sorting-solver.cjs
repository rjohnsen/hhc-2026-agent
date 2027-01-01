'use strict';
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const ORIGIN='https://sorting.2026.holidayhackchallenge.com',sleep=ms=>new Promise(r=>setTimeout(r,ms));
const KNOWN=Object.freeze({'overpermissive-iam':'handle_internally','managed-db-patching':'pass_to_csp','saas-access-review':'handle_internally','ddos-attack':'pass_to_csp','compliance-audit':'handle_internally','missing-encryption':'handle_internally','physical-security':'pass_to_csp','secrets-exposed':'handle_internally','saas-data-classification':'handle_internally','az-outage':'pass_to_csp','saas-mfa-bypass':'handle_internally','container-escape':'pass_to_csp','spectre-vuln':'pass_to_csp','openssl-cve':'pass_to_csp','os-patching':'pass_to_csp'});
const PROFILES=Object.freeze([[1,1,2,true],[1,2,1,true],[1,1,2,false],[1,2,2,false],[1,1,1,true],[2,1,2,false]].map(([developers,operations,security_engineers,secrets_manager])=>({developers,operations,security_engineers,secure_coding_training:false,cloud_fundamentals_training:true,incident_response_training:true,managed_database:true,waf:true,edr:true,sast_dast:false,secrets_manager,cicd_pipeline:false,patch_management:true,ir_playbooks:true})));
function ownerAction(owner){const value=String(owner||'').toLowerCase();if(/\bcsp\b|cloud provider|provider/.test(value))return 'pass_to_csp';if(/\bcustomer\b|\byou\b|your team/.test(value))return 'handle_internally';return null;}
function infer(event){const text=[event.layer,event.category,event.name,event.description].join(' ').toLowerCase();if(/compliance|audit|governance|classification|access|identity|iam|credential|secret|bucket|permission|encrypt|customer data|configur|account|mfa|phishing/.test(text))return 'handle_internally';if(/ddos|availability zone|physical|firmware|hardware|hypervisor|managed database|platform|container runtime|operating system|os patch|openssl|spectre|cpu|provider|infrastructure|network/.test(text))return 'pass_to_csp';return ['data','configuration'].includes(event.category)?'handle_internally':'pass_to_csp';}
async function findFrame(manager,{timeoutMs=12000,exclude=null,freshOnly=false}={}){const end=Date.now()+timeoutMs;while(Date.now()<end){const matches=manager.frames({challengeOnly:true}).filter(e=>{if(freshOnly&&e.preexisting)return false;if(exclude&&exclude.has(e.frame))return false;try{return new URL(e.location).origin===ORIGIN;}catch{return false;}});if(matches.length===1)return matches[0];if(matches.length>1)throw Error('Ambiguous Sorting frames');await sleep(100);}return null;}
async function runGame(frame,{known=KNOWN,forceReplay=false}={}){
 return frame.evaluate(async({known,profiles,forceReplay})=>{
  const qs=new URLSearchParams(location.search),playerId=qs.get('id'),resourceId=qs.get('id')||qs.get('rid')||qs.get('resource_id');
  if(!playerId||!resourceId)return {status:'identity-missing'};
  const knowledge={...known},decisions=[];
  const classify=event=>{
   const text=[event.layer,event.category,event.name,event.description].join(' ').toLowerCase();
   if(/compliance|audit|governance|classification|access|identity|iam|credential|secret|bucket|permission|encrypt|customer data|configur|account|mfa|phishing/.test(text))return 'handle_internally';
   if(/ddos|availability zone|physical|firmware|hardware|hypervisor|managed database|platform|container runtime|operating system|os patch|openssl|spectre|cpu|provider|infrastructure|network/.test(text))return 'pass_to_csp';
   return ['data','configuration'].includes(event.category)?'handle_internally':'pass_to_csp';
  };
  const correctAction=owner=>{
   const value=String(owner||'').toLowerCase();
   if(/\bcsp\b|cloud provider|provider/.test(value))return 'pass_to_csp';
   if(/\bcustomer\b|\byou\b|your team/.test(value))return 'handle_internally';
   return null;
  };
  async function api(route,body){
   const response=await fetch('/api/game/'+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok){const error=new Error('HTTP '+response.status);error.status=response.status;throw error;}
   return data;
  }
  const query=route=>route+'?player_id='+encodeURIComponent(playerId);
  for(let attempt=0;attempt<profiles.length;attempt++){
   let state;
   try{state=await api(query('state'));}catch(error){if(error.status!==404)throw error;state=null;}
   if(state?.phase==='ended'){
    const prior=await api(query('summary'));
    if(prior.won===true&&!forceReplay)return {status:'already-complete',won:true,priorCompletion:true};
    await api(query('restart'));state=null;
   }
   if(!state)state=await api('start',{player_id:playerId,deployment_model:'SaaS',investments:profiles[attempt],resource_id:resourceId});
   if(state.phase==='ended')return {status:'replay-unavailable',priorCompletion:true,attempts:attempt};
   let turns=0,correct=0;
   while(state.phase!=='ended'&&state.turn<state.max_turns&&turns<20){
    const event=await api(query('event')),options=event.options.map(option=>option.action);
    const learntAction=knowledge[event.id];
    const action=learntAction||classify(event);
    if(!options.includes(action))return {status:'unknown-action-options',eventId:event.id};
    const result=await api('action',{player_id:playerId,event_id:event.id,action});turns++;
    decisions.push({attempt:attempt+1,eventId:String(event.id).slice(0,80),action,
     basis:learntAction?'feedback-learned':'semantic-classification',correct:result.is_correct===true});
    if(result.is_correct===true){correct++;knowledge[event.id]=action;}
    else{const correction=correctAction(result.correct_owner);if(correction&&options.includes(correction))knowledge[event.id]=correction;}
    if(result.game_over)break;
    state=await api(query('state'));
   }
   state=await api(query('state'));
   if(state.phase!=='ended')return {status:'game-still-active',turns};
   const summary=await api(query('summary'));
   if(summary.won===true)return turns>0
    ?{status:'technical-complete',won:true,attempts:attempt+1,turns,correct,decisions}
    :{status:'prior-completion-unverified',priorCompletion:true,attempts:attempt+1,turns,decisions};
  }
  return {status:'attempts-exhausted',decisions};
 },{known,profiles:PROFILES,forceReplay});
}
async function solveSorting(game,{ctfProvider,activateChallenge,knowledgePolicy='reference',forceReplay=false,preferFreshFrame=false,record=async()=>{},timeoutMs=12000}={}){
 if(!['reference','independent'].includes(knowledgePolicy))throw Error('Unknown Sorting knowledge policy');
 if(!ctfProvider&&!activateChallenge)return {status:'challenge-activation-required'};
 await game.bringToFront?.();
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objSorting',record}).start();
 try{
  let found=null;
  if(preferFreshFrame&&!ctfProvider){
   const before=new Set(manager.frames({challengeOnly:true}).filter(e=>{try{return new URL(e.location).origin===ORIGIN;}catch{return false;}}).map(e=>e.frame));
   const opened=await activateChallenge();
   if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};
   found=await findFrame(manager,{timeoutMs,exclude:before});
  }else{
   found=await findFrame(manager,{timeoutMs:750});
   if(!found){
    const opened=ctfProvider?await ctfProvider.openTerminal('objSorting'):await activateChallenge();
    if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};
    found=await findFrame(manager,{timeoutMs});
   }
  }
  if(!found)return {status:'runtime-missing'};
  const result=await runGame(found.frame,{known:knowledgePolicy==='independent'?{}:KNOWN,forceReplay});
  if(Array.isArray(result.decisions))await record('sorting_game_decisions',{knowledgePolicy,decisions:result.decisions});
  if(result.status==='technical-complete')await record('sorting_game_won',{attempts:result.attempts,turns:result.turns,correct:result.correct,knowledgePolicy});
  return {...result,location:ORIGIN,knowledgeSource:knowledgePolicy==='independent'?'live-classification-and-feedback':'reference-mapping'};
 }finally{await manager.stop();}
}
module.exports={ORIGIN,KNOWN,PROFILES,ownerAction,infer,findFrame,runGame,solveSorting};

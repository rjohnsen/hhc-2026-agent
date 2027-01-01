'use strict';
const knowledge=require('./knowledge.cjs');
const {closeDialogue}=require('./exploration.cjs');
const recon=require('./recon.cjs');
const fs=require('node:fs/promises'),path=require('node:path');
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const HHC_ORIGIN='https://2026.holidayhackchallenge.com';
const permitted=u=>{try{const v=new URL(u);return v.protocol==='https:'&&(v.hostname==='2026.holidayhackchallenge.com'||v.hostname.endsWith('.2026.holidayhackchallenge.com')||v.hostname.endsWith('.gx.holidayhackchallenge.com'));}catch{return false;}};
async function visible(loc){try{return await loc.count()===1&&await loc.isVisible();}catch{return false;}}
async function oneOf(locators){for(const loc of locators)if(await visible(loc))return loc;return null;}
// A challenge launched from an in-game terminal may render in a popup or an iframe.
// Keep about:blank child frames under a trusted HHC page, but do not inspect unrelated tabs.
async function collectContexts(game,manager=null){
 if(manager)return manager.frames().map(entry=>entry.frame);
 const pages=[game,...game.context().pages().filter(p=>p!==game&&permitted(p.url()))];
 return pages.flatMap(p=>p.frames().filter(f=>permitted(f.url())||(f.url()==='about:blank'&&permitted(p.url()))));
}
const isHumanLabel=s=>/humancheck|(?:i(?:'| a)?m|i am) (?:not a robot|human)|verify (?:you are|that you are) human|human verification/i.test(s||'');
// Capture DOM evidence without credentials, cookies, full URLs, or HTML dumps.
async function diagnose(game,{screenshot,record,manager=null}){
 if(manager){
  const reports=await manager.inspect();
  for(const [i,entry] of manager.snapshot().entries()){
   try{reports[i].screenshot=await screenshot(entry.page,'orientation-humancheck-diagnostic');}
   catch(e){reports[i].screenshotError=String(e?.name||'ScreenshotError');}
  }
  await record('orientation_dom_diagnostic',{reports});
  return reports;
 }
 const pages=[game,...game.context().pages().filter(p=>p!==game&&permitted(p.url()))];
 const reports=[];
 for(const p of pages){
  const entry={page:new URL(p.url()).origin,frames:[]};
  for(const f of p.frames()){
   if(!permitted(f.url())&&!(f.url()==='about:blank'&&permitted(p.url())))continue;
   try{
    const data=await f.evaluate(()=>{
     const controls=[...document.querySelectorAll('input,button,label,[role="checkbox"],[role="button"],iframe')];
     const sanitize=(s,n=170)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);
     return {title:sanitize(document.title),bodyPreview:sanitize(document.body?.innerText,450),
      controls:controls.slice(0,100).map(e=>({tag:e.tagName.toLowerCase(),role:e.getAttribute('role'),type:e.getAttribute('type'),id:sanitize(e.id,70),name:sanitize(e.getAttribute('name'),70),text:sanitize(e.innerText||e.getAttribute('aria-label')||e.getAttribute('title'),100),checked:e.checked===true,visible:!!e.getClientRects().length}))};
    });
    entry.frames.push({origin:f.url()==='about:blank'?'about:blank':new URL(f.url()).origin,...data});
   }catch(e){entry.frames.push({error:e.message});}
  }
  try{entry.screenshot=await screenshot(p,'orientation-humancheck-diagnostic');}catch(e){entry.screenshotError=e.message;}
  reports.push(entry);
 }
 await record('orientation_dom_diagnostic',{reports});
 return reports;
}
function humanControlChoices(frame){
 return [
  {loc:frame.getByRole('checkbox',{name:/human|robot|verify/i}).and(frame.locator('button[role="checkbox"]')),method:'click'},
  {loc:frame.locator('input[type="checkbox"]'),method:'check'},
  {loc:frame.locator('[role="checkbox"]:not(button):not(input)'),method:'click'},
  {loc:frame.locator('label').filter({hasText:/i am human|i'm human|not a robot/i}),method:'click'},
 ];
}
// Challenge-local CAPTCHA widgets may render in nested about:blank/srcdoc frames.
// Restrict actions to the verified orientation frame and its descendants; do not
// execute controls in unrelated tabs, the game shell, or third-party frames.
function orientationFrames(game,manager){
 const roots=manager ? manager.frames({challengeOnly:true}).map(e=>e.frame) : game.context().pages().flatMap(p=>p.frames());
 const challenges=roots.filter(f=>{try{return new URL(f.url()).hostname==='orientation.2026.holidayhackchallenge.com';}catch{return false;}});
 const out=[];
 for(const root of challenges){
  const visit=f=>{
   const url=f.url();
   const allowed=f===root||url==='about:blank'||url==='about:srcdoc'||url.startsWith('blob:https://orientation.2026.holidayhackchallenge.com/');
   if(!allowed)return;
   if(!out.includes(f))out.push(f);
   for(const child of f.childFrames())visit(child);
  };
  visit(root);
 }
 return out;
}
function verifyChoices(frame){
 return [
  frame.getByRole('button',{name:/^\s*verify\s*$/i}),
  frame.locator('input[type="submit"][value="verify" i],input[type="button"][value="verify" i]'),
  frame.locator('button').filter({hasText:/^\s*verify\s*$/i}),
  frame.locator('[role="button"]').filter({hasText:/^\s*verify\s*$/i}),
  frame.getByText(/^\s*verify\s*$/i),
 ];
}
async function findVerify(game,manager,{timeoutMs=6000}={}){
 const until=Date.now()+timeoutMs;
 do{
  const frames=orientationFrames(game,manager);
  for(const frame of frames){
   for(const candidate of verifyChoices(frame)){
    if(!await visible(candidate))continue;
    // VERIFY is an action, not an arbitrary text span. For text fallback,
    // accept only elements within a clickable button/role-button parent.
    const target=await candidate.evaluate(el=>{
     const control=el.closest('button,[role="button"],input[type="submit"],input[type="button"]');
     return control&&/verify/i.test((control.innerText||control.value||control.getAttribute('aria-label')||'').trim())
      ? {tag:control.tagName,role:control.getAttribute('role')} : null;
    }).catch(()=>null);
    if(target)return candidate;
   }
  }
  if(Date.now()<until)await game.waitForTimeout(150);
 }while(Date.now()<until);
 return null;
}
async function solveHumanCheck(game,{screenshot,record=async()=>{},after=async()=>{},manager=null}){
 const events=[];const emit=async(type,detail={})=>{const event={type,detail,at:new Date().toISOString()};events.push(event);await record(type,detail);};
 const before=await screenshot(game,'orientation-before-check');await emit('orientation_evidence',{step:'before',file:before});
 await game.waitForTimeout(700);
 // A terminal modal may launch an asynchronous cross-origin iframe. Wait for it.
 if(manager){const found=await manager.waitForFrame({timeoutMs:8000});await emit('orientation_challenge_frame',{found:!!found,location:found?.location||null,preexisting:found?.preexisting??null});}
 let frame=null,checkbox=null,method=null;
 for(const f of await collectContexts(game,manager)){
  const hasMarker=await f.getByText(/humancheck|i am human|i'm human|i'm not a robot|i am not a robot/i).count().catch(()=>0);
  if(!hasMarker)continue;
  // HumanCHECK uses <button role="checkbox" aria-checked="false">.
  // Playwright check() insists on a checked state, but this button can replace
  // the entire view with the tile/VERIFY step without ever setting aria-checked.
  // Only native input checkboxes should use check().
  const choices=humanControlChoices(f);
  for(const c of choices){if(await visible(c.loc)){frame=f;checkbox=c.loc;method=c.method;break;}}
  if(checkbox)break;
 }
 if(!checkbox){const reports=await diagnose(game,{screenshot,record,manager});await emit('orientation_blocked',{reason:'HumanCHECK control not uniquely identified',file:before,diagnostics:reports.map(r=>r.screenshot).filter(Boolean)});return {status:'blocked',events};}
 try{
  if(method==='check')await checkbox.check({timeout:5000});else await checkbox.click({timeout:5000});
 }catch(e){const reports=await diagnose(game,{screenshot,record,manager});await emit('orientation_blocked',{reason:'HumanCHECK control action failed: '+e.message,diagnostics:reports.map(r=>r.screenshot).filter(Boolean)});return {status:'blocked',events};}
 await emit('orientation_action',{action:'activate-humancheck',method,control:'role-checkbox-button-or-native-input'});
 const step=await screenshot(game,'orientation-check');await emit('orientation_evidence',{step:'checkbox',file:step});
 await game.waitForTimeout(500);
 // The mock challenge may replace the checkbox with a tile screen after the click.
 // Require a clearly named VERIFY action in the same HHC challenge frame.
 const verify=await findVerify(game,manager,{timeoutMs:6000});
 if(!verify){const reports=await diagnose(game,{screenshot,record,manager});await emit('orientation_blocked',{reason:'VERIFY button not uniquely identified',file:step,diagnostics:reports.map(r=>r.screenshot).filter(Boolean)});return {status:'blocked',events};}
 await verify.click({timeout:5000});await emit('orientation_action',{action:'verify-without-tile-selection',basis:'user writeup: no human in grid'});
 await game.waitForTimeout(800);const result=await screenshot(game,'orientation-after-verify');await emit('orientation_evidence',{step:'after-verify',file:result});
 const bodies=(await Promise.all((await collectContexts(game,manager)).map(f=>f.locator('body').innerText({timeout:2000}).catch(()=>'')))).join('\n');
 const success=/verified|verification complete|you are human|success/i.test(bodies);
 await emit('orientation_observation',{uiSuccessTextDetected:success});await after();
 return {status:success?'ui-confirmed-awaiting-game-progression':'unverified',events};
}
// The game's isometric entities animate and can be outside Playwright's actionability viewport.
// Use real Playwright pointer input on a verified, unobscured terminal hit point.
// Synthetic HTMLElement.click() is insufficient for some game hit handlers.
async function challengeSurface(page){
 return page.evaluate(()=>{
  const modal=document.querySelector('.hhc-modal.challenge.visible');
  const iframe=modal?.querySelector('iframe[title="challenge"]');
  const source=iframe?.getAttribute('src')||'';
  let host=null;
  try{host=new URL(source,location.href).hostname;}catch{}
  return {modalVisible:!!modal,iframePresent:!!iframe,challengeHost:host,
   modalClasses:modal?.className||null,
   visibleModals:document.querySelectorAll('.hhc-modal.challenge.visible').length,
   orientationToken:document.querySelector('.viewport')?.className?.includes('token-termOrientation_attempted')||false};
 });
}
// Find the exact terminal and verify a screen-space hit before real pointer input.
// Never treat a mouse click alone as proof that the challenge modal opened.
async function activateTerminal(page,terminal,{screenshot,record=async()=>{}}){
 if(!/^[\w-]+$/.test(terminal.id||'')||!Number.isInteger(terminal.x)||!Number.isInteger(terminal.y))throw Error('Invalid terminal identity or location');
 const selector='.viewport .ent.type-terminal[data-location]';
 const before=await challengeSurface(page);
 if(before.modalVisible&&before.challengeHost==='orientation.2026.holidayhackchallenge.com'){
  await record('orientation_terminal_activation',{clicked:false,reason:'challenge-already-open'});
  return {status:'opened',alreadyOpen:true,...before};
 }
 const result=await page.locator(selector).evaluateAll((nodes,expected)=>{
  const matches=nodes.filter(el=>el.isConnected&&el.dataset.location===expected.location&&el.classList.contains('terminal-'+expected.id));
  if(matches.length!==1)return {ready:false,reason:'Expected exactly one terminal with matching ID and coordinates',matches:matches.length};
  const terminal=matches[0];
  const hit=terminal.querySelector('.clicky-bit.'+expected.id);
  if(!hit)return {ready:false,reason:'Matching terminal has no exact clicky-bit child'};
  const viewport={width:innerWidth,height:innerHeight};
  const candidates=[];
  for(const node of [hit,hit.parentElement,terminal]){
   if(!node)continue;
   const r=node.getBoundingClientRect();
   const x=Math.max(0,Math.min(innerWidth-1,r.x+r.width/2));
   const y=Math.max(0,Math.min(innerHeight-1,r.y+r.height/2));
   const under=document.elementFromPoint(x,y);
   candidates.push({node:node.className,rect:{x:r.x,y:r.y,width:r.width,height:r.height},point:{x,y},hit:!!under&&(terminal.contains(under)||under===terminal),under:under?.className||under?.tagName||null});
  }
  const valid=candidates.find(c=>c.hit&&c.rect.width>0&&c.rect.height>0);
  return {ready:!!valid,reason:valid?null:'No unobscured terminal hit point in viewport',location:expected.location,id:expected.id,point:valid?.point||null,candidates,viewport};
 },{id:terminal.id,location:`${terminal.x},${terminal.y}`});
 await record('orientation_terminal_hit_test',result);
 if(!result.ready)return {status:'blocked',reason:result.reason,hitTest:result};
 // Real browser input: game interaction handlers may require pointerdown/up.
 await page.mouse.click(result.point.x,result.point.y,{delay:90});
 await record('orientation_terminal_activation',{clicked:true,method:'playwright-mouse-pointer-events',location:result.location,id:result.id,point:result.point});
 let observed=await challengeSurface(page);
 for(let i=0;i<20&&!observed.modalVisible;i++){
  await page.waitForTimeout(150);observed=await challengeSurface(page);
 }
 const evidence=await screenshot(page,'orientation-terminal-activated');
 await record('orientation_terminal_activation_observation',{...observed,evidence});
 if(!observed.modalVisible||!observed.iframePresent){
  return {status:'blocked',reason:'Terminal click did not produce a visible iframe challenge modal',evidence,...observed};
 }
 if(observed.challengeHost!=='orientation.2026.holidayhackchallenge.com'){
  return {status:'blocked',reason:'Unexpected challenge origin',evidence,...observed};
 }
 return {status:'opened',evidence,...observed};
}
// Verification must derive from observed UI and the NPC's actual closing dialogue.
const SUCCESS_RE=/verification successful|you are the only human here/i;
function closingEvidence(dialogue){
 const lines=(dialogue?.unique||[]).map(x=>x.text||'');
 return {confirmed:lines.some(t=>/you passed!|you(?:'re| are) cleared for adventure/i.test(t)),
  matchingLines:lines.filter(t=>/you passed!|you(?:'re| are) cleared for adventure/i.test(t)),
  evidence:(dialogue?.unique||[]).map(x=>x.evidence||x.file).filter(Boolean)};
}
async function orientationSuccess(page,manager){
 for(const frame of orientationFrames(page,manager)){
  try{const text=await frame.locator('body').innerText({timeout:1800});if(SUCCESS_RE.test(text))return {confirmed:true,frameOrigin:new URL(frame.url()).origin,signal:'HumanCHECK success text'};}catch{}
 }
 return {confirmed:false};
}
async function closeOrientationModal(page,{screenshot,record=async()=>{}}){
 const active=page.locator('.hhc-modal.challenge.visible');
 if(await active.count()!==1)return {status:'already-closed'};
 const trusted=await challengeSurface(page);
 if(trusted.challengeHost!=='orientation.2026.holidayhackchallenge.com')return {status:'blocked',reason:'Refusing to close unexpected challenge'};
 const control=active.locator('button.close-modal-btn');
 if(await control.count()!==1||!await control.isVisible())return {status:'blocked',reason:'Unique close button not visible'};
 // Badge notifications can cover the button and intercept pointer events.
 // Press Enter on the verified, visible button so its native click handler runs.
 try{await control.press('Enter',{timeout:5000});}
 catch(error){return {status:'blocked',reason:`Orientation close button keyboard activation failed: ${error.message}`};}
 try{await active.waitFor({state:'hidden',timeout:5000});}catch{return {status:'blocked',reason:'Challenge modal remained visible after close'};}
 const file=await screenshot(page,'orientation-modal-closed');await record('orientation_modal_closed',{file});
 return {status:'closed',file};
}
async function persistCompletion({dialogue,success,evidence,record=async()=>{}},base=process.env.HHC_RUNTIME_ROOT?path.resolve(process.env.HHC_RUNTIME_ROOT):path.resolve(__dirname,'..')){
 const npc=closingEvidence(dialogue);
 if(!npc.confirmed)return {persisted:false,reason:'NPC closing words not observed'};
 const file=path.join(base,'world','objective-status.json');
 let statuses={};try{statuses=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 statuses['holiday-hack-orientation']={status:'verified',verifiedAt:new Date().toISOString(),verification:'NPC closing dialogue',uiVerification:!!success?.confirmed, evidence:[...new Set([...evidence,...npc.evidence])],dialogueTexts:npc.matchingLines};
 await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.tmp-'+process.pid;await fs.writeFile(tmp,JSON.stringify(statuses,null,2));await fs.rename(tmp,file);
 await record('orientation_verified',{objective:'holiday-hack-orientation',file,npcConfirmed:true,uiConfirmed:!!success?.confirmed,evidenceCount:statuses['holiday-hack-orientation'].evidence.length});
 return {persisted:true,file};
}
async function orientationFollowup(page,{state,navigate,talk,screenshot},manager,{success={},evidence=[]}={}){
 const unlocks=await page.locator('.notifications').allTextContents().catch(()=>[]);
 if(unlocks.length)await recon.event('orientation_unlock_notifications',{notifications:unlocks.map(t=>t.trim().slice(0,250)).filter(Boolean)});
 const closed=await closeOrientationModal(page,{screenshot,record:recon.event});
 if(closed.status==='blocked')return {status:'blocked',reason:closed.reason};
 let current=await state(page);
 if(!['staging','orientation'].includes(current.area))return {status:'blocked',reason:'Unexpected scene before Jingle followup',area:current.area};
 await closeDialogue(page);
 const dialogue=await talk(page,'jingleringford');
 const evidenceResult=closingEvidence(dialogue);
 await recon.event('orientation_npc_closing',{confirmed:evidenceResult.confirmed,dialogueStatus:dialogue.status,dialogueFile:dialogue.file,evidence:evidenceResult.evidence});
 if(!evidenceResult.confirmed){
  await knowledge.propose('holiday-hack-orientation',{section:'NPC closing words',type:'missing_confirmation',description:'HumanCHECK success was observed but Jingle did not provide verified closing words.',evidence,confidence:'observed'});
  return {status:'needs-verification',npcStatus:dialogue.status,dialogueFile:dialogue.file};
 }
 const persisted=await persistCompletion({dialogue,success,evidence,record:recon.event});
 return {status:'completed',npcStatus:dialogue.status,dialogueFile:dialogue.file,verified: persisted.persisted,registryFile:persisted.file};
}
async function execute(page,{state,navigate,talk,screenshot,rehearsal=false}){
 const manager=new ChallengeSessionManager(page,{objectiveId:'objOrientation',record:recon.event});
 await manager.start();
 try{return await executeWithSession(page,{state,navigate,talk,screenshot,rehearsal},manager);}finally{await manager.stop();}
}
async function executeWithSession(page,{state,navigate,talk,screenshot,rehearsal=false},manager){
 const article=await knowledge.article('holiday-hack-orientation');
 await recon.event('challenge_retrieved',{slug:article.slug,sha256:article.sha256});
 const initial=await state(page);
 if(!['staging','orientation'].includes(initial.area))return {status:'not-in-orientation',area:initial.area};
 // A prior run may have succeeded and left the challenge open. Do not repeat CAPTCHA.
 const open=await challengeSurface(page);
 if(open.modalVisible&&open.challengeHost==='orientation.2026.holidayhackchallenge.com'){
  const already=await orientationSuccess(page,manager);
  if(already.confirmed){
   if(rehearsal)return {status:'replay-unavailable',reason:'HumanCHECK success was already visible before this attempt',priorCompleted:true,freshObjectiveCompletion:false};
   const file=await screenshot(page,'orientation-success-resumed');
   await recon.event('orientation_ui_verified',{...already,file,resumed:true});
   return orientationFollowup(page,{state,navigate,talk,screenshot},manager,{success:already,evidence:[file]});
  }
 }
 // If the player already finished and dismissed the modal, the NPC confirms it.
 if(!open.modalVisible&&!rehearsal){
  const check=await talk(page,'jingleringford');
  const npc=closingEvidence(check);
  await recon.event('orientation_npc_precheck',{confirmed:npc.confirmed,dialogueStatus:check.status,dialogueFile:check.file});
  if(npc.confirmed){
   const persisted=await persistCompletion({dialogue:check,success:{confirmed:false},evidence:[],record:recon.event});
   await closeDialogue(page);
   return {status:'completed',resumed:true,npcStatus:check.status,registryFile:persisted.file};
  }
  await closeDialogue(page);
 }
 let s=await state(page);
 const terminal=s.terminals.find(t=>/orientation|human|check/i.test([t.id,t.name].join(' ')))||(s.terminals.length===1?s.terminals[0]:null);
 if(!terminal){await recon.event('orientation_blocked',{reason:'Terminal not identified',available:s.terminals});return {status:'blocked',reason:'terminal-not-identified'};}
 if(!open.modalVisible){
  await navigate(page,terminal);
  const activation=await activateTerminal(page,terminal,{screenshot,record:recon.event});
  if(activation.status!=='opened')return activation;
 }
 const result=await solveHumanCheck(page,{screenshot,record:recon.event,manager});
 if(result.status==='blocked')return result;
 const ui=await orientationSuccess(page,manager);
 const files=result.events.filter(e=>e.type==='orientation_evidence').map(e=>e.detail.file).filter(Boolean);
 await recon.event('orientation_ui_verification',{...ui,files});
 if(!ui.confirmed)return {status:'needs-verification',reason:'HumanCHECK success text was not observed',ui:result.status};
 if(rehearsal){
  const closed=await closeOrientationModal(page,{screenshot,record:recon.event});
  if(closed.status==='blocked')return {status:'technical-verified-npc-unverified',reason:closed.reason,priorCompleted:true,freshObjectiveCompletion:false,uiVerified:true};
  await closeDialogue(page);
  const dialogue=await talk(page,'jingleringford');
  const npc=closingEvidence(dialogue);
  await recon.event('orientation_rehearsal_result',{uiVerified:true,npcContacted:dialogue.status!=='blocked',npcClosingConfirmed:npc.confirmed,priorCompleted:true,freshObjectiveCompletion:false});
  return {status:'technical-complete',uiVerified:true,npcContacted:dialogue.status!=='blocked',npcClosingConfirmed:npc.confirmed,priorCompleted:true,freshObjectiveCompletion:false};
 }
 return orientationFollowup(page,{state,navigate,talk,screenshot},manager,{success:ui,evidence:files});
}
module.exports={orientationSuccess,closeOrientationModal,closingEvidence,persistCompletion,orientationFollowup,solveHumanCheck,activateTerminal,challengeSurface,execute,executeWithSession,permitted,collectContexts,isHumanLabel,diagnose,humanControlChoices,orientationFrames,verifyChoices,findVerify};

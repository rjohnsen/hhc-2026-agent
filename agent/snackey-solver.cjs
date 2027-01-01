'use strict';

const ORIGIN='https://snackey-console.2026.holidayhackchallenge.com';
const POLLUTION_PAYLOAD='{"__proto__":{"isAdmin":true}}';
const PANEL_ORIGIN='https://snackey.2026.holidayhackchallenge.com';
const MORSE=Object.freeze({A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..','0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.'});
const FROM_MORSE=Object.freeze(Object.fromEntries(Object.entries(MORSE).map(([character,symbol])=>[symbol,character])));

function parseTicketCode(description){
 const matches=[...String(description||'').matchAll(/\bscrawled\s+([0-9]{4,12})\s+across\b/gi)];
 if(matches.length!==1)throw Error('Could not identify a unique code on the live 5N4CK3Y ticket');
 return matches[0][1];
}

function decodeMorseSpans(spans,unit){
 if(!Array.isArray(spans)||!spans.length||spans.length>1024||!Number.isFinite(unit)||unit<20||unit>1000)throw Error('Invalid Morse timeline');
 const symbols=[];let current='';
 for(const span of spans){
  if(typeof span?.on!=='boolean'||!Number.isFinite(span.ms)||span.ms<=0||span.ms>10000)throw Error('Invalid Morse span');
  if(span.on)current+=span.ms>=unit*2?'-':'.';
  else if(span.ms>=unit*3&&current){symbols.push(current);current='';}
 }
 if(current)symbols.push(current);
 const text=symbols.map(symbol=>FROM_MORSE[symbol]||'?').join('');
 if(!/^[A-Z0-9]{4,64}$/.test(text))throw Error('Morse timeline did not decode to a bounded service flag');
 return {text,symbols};
}

async function ticketCodeFromStory(game){
 await game.goto('https://2026.holidayhackchallenge.com/badge?section=item',{waitUntil:'domcontentloaded'});
 try{
  const ticket=game.locator('.badge-item.item-snackeyTicket');await ticket.waitFor({state:'attached',timeout:15000});
  if(await ticket.count()!==1||!await game.locator('.gamemode-normal').count())throw Error('Live Story item page unavailable');
  return parseTicketCode(await ticket.innerText());
 }finally{
  const exit=game.locator('.badge a[href="/"]').filter({hasText:/^\[Exit\]$/});
  if(await exit.count()===1){
   await exit.click();
   await game.waitForURL(url=>new URL(url).pathname==='/',{timeout:15000}).catch(()=>{});
  }
  await game.locator('.ent.player.me[data-location]').waitFor({state:'attached',timeout:15000});
  if(new URL(game.url()).pathname!=='/')throw Error('Live Story item page did not return to the game');
 }
}

async function submitPanelCode(frame,code){
 if(new URL(frame.url()).origin!==PANEL_ORIGIN||!/^[A-Z0-9]{4,12}$/.test(code||''))throw Error('Invalid panel origin or code');
 const clear=frame.getByRole('button',{name:'Clear',exact:true});await clear.waitFor({state:'visible',timeout:15000});if(await clear.count()!==1)throw Error('Panel clear key unavailable');await clear.click();
 for(const character of code){const key=frame.getByRole('button',{name:character,exact:true});if(await key.count()!==1)throw Error('Ambiguous panel key');await key.click();}
 const enter=frame.getByRole('button',{name:'Enter',exact:true});if(await enter.count()!==1)throw Error('Panel enter key unavailable');await enter.click();
}

async function readPanelMorse(frame,{timeoutMs=5000}={}){
 if(new URL(frame.url()).origin!==PANEL_ORIGIN)throw Error('Unexpected panel origin');
 const end=Date.now()+timeoutMs;
 while(Date.now()<end){
  const timeline=await frame.evaluate(async()=>{
   const module=await import('/core/morse.js');
   const spans=window.__snackey?._morse?.spans;
   return {unit:module.UNIT_MS,spans:Array.isArray(spans)?spans.slice(0,1025).map(span=>({on:span.on,ms:span.ms})):null};
  });
  if(timeline.spans?.length)return decodeMorseSpans(timeline.spans,timeline.unit);
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('No Morse transmission observed after ticket submission');
}

async function openStoryTerminal(game,{state,navigate,terminalId,origin,timeoutMs=8000}={}){
 if(typeof state!=='function'||typeof navigate!=='function'||!/^term[A-Za-z0-9]+$/.test(terminalId||''))throw Error('Story navigation unavailable');
 const sceneDeadline=Date.now()+12000;let sceneReady=false;
 while(Date.now()<sceneDeadline){try{const scene=await state(game);if(scene?.area&&scene?.player){sceneReady=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,150));}
 if(!sceneReady)return {status:'story-scene-unavailable'};
 const before=new Set(game.context().pages());
 const opened=await require('./campaign.cjs').openTerminal(game,{state,navigate,terminal:new RegExp(`^${terminalId}(?:\\s|$)`,'i')});
 if(opened.status!=='terminal-clicked'||opened.terminal!==terminalId)return {status:'terminal-not-opened',activation:opened};
 const end=Date.now()+timeoutMs;
 while(Date.now()<end){
  const matches=game.context().pages().filter(page=>!before.has(page)&&(()=>{try{return new URL(page.url()).origin===origin;}catch{return false;}})());
  if(matches.length===1)return {status:'opened',page:matches[0]};
  if(matches.length>1)return {status:'new-tabs-ambiguous',count:matches.length};
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 return {status:'challenge-tab-unavailable'};
}

async function solveSnackeyStory(game,{state,navigate,record=async()=>{}}={}){
 const before=await state(game),priorCompleted=before.progression?.tokens?.includes('objSnackey_completed')===true;
 const ticketCode=await ticketCodeFromStory(game);
 const panel=await openStoryTerminal(game,{state,navigate,terminalId:'termSnackey',origin:PANEL_ORIGIN});
 if(panel.status!=='opened')return panel;
 await submitPanelCode(panel.page,ticketCode);
 const morse=await readPanelMorse(panel.page);
 await record('snackey_morse_decoded',{symbolCount:morse.symbols.length,source:'live-panel-timeline'});
 const consoleTab=await openStoryTerminal(game,{state,navigate,terminalId:'termSnackeyTerm',origin:ORIGIN});
 if(consoleTab.status!=='opened')return consoleTab;
 const maintenance=await solveMaintenance(consoleTab.page,{serviceFlag:morse.text});
 if(maintenance.status!=='technical-complete')return {status:'maintenance-unverified'};
 await record('snackey_vault_opened',{baselineDenied:maintenance.baselineDenied,preferencesAccepted:maintenance.preferencesAccepted,vaultUnlocked:maintenance.vaultUnlocked});
 await submitPanelCode(panel.page,maintenance.vendCode);
 const end=Date.now()+6000;let panelState=null;
 while(Date.now()<end){panelState=await panel.page.evaluate(()=>window.__snackey?.state||null);if(panelState==='vending')break;await new Promise(resolve=>setTimeout(resolve,100));}
 return panelState==='vending'?{status:'technical-complete',ticketObserved:true,morseSymbolCount:morse.symbols.length,baselineDenied:true,preferencesAccepted:true,vaultUnlocked:true,panelState,serviceFlagLength:morse.text.length,vendCodeLength:maintenance.vendCode.length,priorCompleted}:{status:'vend-unverified',panelState,priorCompleted};
}

async function maintenancePage(game){
 const pages=game.context().pages().filter(p=>{try{return new URL(p.url()).origin===ORIGIN;}catch{return false;}});
 if(pages.length!==1)throw Error(`Expected one SN4CK3Y maintenance page, found ${pages.length}`);
 return pages[0];
}

async function solveMaintenance(page,{serviceFlag}={}){
 const consoleVisible=await page.locator('#console').isVisible();
 if(!consoleVisible){
  if(!/^[A-Za-z0-9]+$/.test(serviceFlag||''))throw Error('A bounded alphanumeric service flag is required');
  await page.locator('#entryInput').fill(serviceFlag);
  await page.locator('#entryBtn').click();
  await page.locator('#console:not([hidden])').waitFor({timeout:5000});
 }
 await page.locator('#vaultBtn').click();
 await page.locator('#vaultOut:not([hidden])').waitFor({timeout:3000});
 const baseline=await page.locator('#vaultOut').innerText();
 if(!/ACCESS DENIED[\s\S]*guest[\s\S]*admin/i.test(baseline))throw Error('Expected guest denial was not observed');
 await page.locator('#prefsInput').fill(POLLUTION_PAYLOAD);
 await page.locator('#saveBtn').click();
 await page.locator('#cfgBox:not([hidden])').waitFor({timeout:3000});
 const saved=await page.locator('#cfgBox').innerText();
 if(!/Preferences saved/i.test(saved))throw Error('Prototype-pollution payload was not accepted');
 await page.locator('#vaultRetryBtn').click();
 await page.locator('#winOverlay:not([hidden])').waitFor({timeout:5000});
 const vendCode=(await page.locator('#winCode').innerText()).trim();
 if(!/^\d{4,12}$/.test(vendCode))throw Error('Vault returned an invalid vend code');
 return {status:'technical-complete',baselineDenied:true,payload:POLLUTION_PAYLOAD,preferencesAccepted:true,vaultUnlocked:true,vendCode};
}

module.exports={ORIGIN,PANEL_ORIGIN,POLLUTION_PAYLOAD,MORSE,parseTicketCode,decodeMorseSpans,ticketCodeFromStory,submitPanelCode,readPanelMorse,openStoryTerminal,solveSnackeyStory,maintenancePage,solveMaintenance};

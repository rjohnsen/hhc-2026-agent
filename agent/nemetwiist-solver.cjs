'use strict';

// Reference-assisted bonus objective. The MIT-licensed third-party PoC is
// inspected and vendored under agent/vendor/iis2shell; run only on the unique
// GateXOR instance opened from the Story terminal. Coupon values stay in memory.
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const tabs=require('./tab-scope.cjs');
const {linuxPath}=require('./router-solver.cjs');
const GATE='https://gatexor.2026.holidayhackchallenge.com';
const HOST=/^nemetwiist-[a-z0-9-]+\.gx\.holidayhackchallenge\.com$/;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const runFile=promisify(execFile);
const isShop=page=>{try{const u=new URL(page.url());return HOST.test(u.hostname)&&!u.port;}catch{return false;}};
const isGate=page=>{try{const u=new URL(page.url());return u.origin===GATE&&u.pathname==='/timey-whimey';}catch{return false;}};

async function scopedPage(game,root,predicate){
 const scope=await tabs.read(root),initial=new Set(scope?.initialIds||[]);
 const candidates=(await tabs.inventory(game.context())).filter(item=>!scope||!initial.has(item.id)).map(item=>item.page).filter(predicate);
 if(candidates.length>1)throw Error('NemetwIISt surfaces ambiguous');
 return candidates[0]||null;
}
async function waitShop(page){
 const end=Date.now()+120000;
 while(Date.now()<end){
  if(await page.getByRole('button',{name:'Shopping Bag',exact:true}).count()===1)return true;
  await sleep(3000);await page.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
 }
 return false;
}
async function challengePage(game,{root,state,navigate}={}){
 let shop=await scopedPage(game,root,isShop);
 if(shop){await shop.bringToFront();return await waitShop(shop)?{status:'opened',page:shop}:{status:'challenge-start-timeout'};}
 let gate=await scopedPage(game,root,isGate);
 if(!gate){
  const opened=await require('./snackey-solver.cjs').openStoryTerminal(game,{state,navigate,terminalId:'termNemetwiist',origin:GATE,timeoutMs:15000});
  if(opened.status!=='opened')return opened;gate=opened.page;
 }
 if(!/NemetwIISt/i.test(await gate.title()))return {status:'gate-mismatch'};
 const link=gate.locator('a[href*=".gx.holidayhackchallenge.com/"]');
 if(await link.count()===0){
  const launch=gate.getByRole('button',{name:'Time Travel (launch)',exact:true});
  if(await launch.count()!==1||await launch.isDisabled())return {status:'gate-launch-unavailable'};
  await gate.bringToFront();await launch.click();
  try{await link.waitFor({state:'visible',timeout:300000});}catch{return {status:'instance-unavailable'};}
 }
 if(await link.count()!==1)return {status:'challenge-link-ambiguous'};
 const target=await link.evaluate(node=>({hostname:new URL(node.href).hostname,target:node.target}));
 if(!HOST.test(target.hostname)||target.target!=='_blank')return {status:'challenge-link-untrusted'};
 const before=new Set(game.context().pages());await link.click();
 const end=Date.now()+25000;
 while(Date.now()<end){
  const pages=game.context().pages().filter(page=>!before.has(page)&&isShop(page));
  if(pages.length===1){shop=pages[0];await shop.bringToFront();break;}
  if(pages.length>1)return {status:'challenge-tabs-ambiguous'};
  await sleep(100);
 }
 if(!shop)return {status:'challenge-tab-unavailable'};
 return await waitShop(shop)?{status:'opened',page:shop}:{status:'challenge-start-timeout'};
}

async function pocCommand(page,command){
 if(!isShop(page))throw Error('NemetwIISt instance host untrusted');
 const script=linuxPath(path.join(__dirname,'vendor','iis2shell','iis2shell.py'));
 const origin=new URL(page.url()).origin;
 let stdout;
 try{({stdout}=await runFile('wsl.exe',['-d','kali-linux','--','python3',script,origin,'--cmd',command,'--timeout','20'],{timeout:180000,maxBuffer:1024*1024,windowsHide:true}));}
 catch{throw Error('NemesIIS PoC did not complete against the scoped challenge');}
 if(!stdout.includes('NEMESIS_OK'))throw Error('NemesIIS command execution unverified');
 return stdout;
}
function couponFromConfig(output){
 const code=output.match(/\{\s*"coupon"\s*:\s*"([A-Z0-9]+)"/)?.[1];
 if(!code||code.length<8||code.length>40)throw Error('Live coupon configuration unavailable');
 return code;
}
function jaredBriefingReady(scene,dialogue){
 return !!dialogue&&!['blocked','error'].includes(dialogue.status)&&
  (scene.progression?.tokens?.includes('spokeToJared')===true||
   (scene.area==='approach'&&(scene.terminals||[]).filter(item=>item.id==='termNemetwiist').length===1));
}
async function redeemInShop(page,code){
 if(!isShop(page)||!/^[A-Z0-9]{8,40}$/.test(code))throw Error('Coupon or shop invalid');
 const bag=page.getByRole('button',{name:'Shopping Bag',exact:true});if(await bag.count()!==1)throw Error('Shopping Bag control unavailable');
 if(/^0$/.test((await bag.innerText()).trim())){
  const add=page.getByRole('button',{name:'+ Add to Bag',exact:true});if(await add.count()<1)throw Error('No product can be added to the bag');
  await add.first().click();
 }
 const input=page.getByPlaceholder('Enter coupon code',{exact:true});
 if(await input.count()!==1)throw Error('Coupon field unavailable');
 if(!await input.isVisible())await bag.click();
 const apply=page.getByRole('button',{name:'Apply',exact:true});
 if(await apply.count()!==1||!await input.isVisible())throw Error('Coupon controls unavailable');
 await input.fill(code);await apply.click();
 const end=Date.now()+12000;
 while(Date.now()<end){
  const body=await page.locator('body').innerText();
  if(/50% OFF UNLOCKED/i.test(body)&&/completion recorded at the North Pole/i.test(body))return {discountVerified:true,completionVisible:true};
  await sleep(200);
 }
 throw Error('Storefront did not verify coupon acceptance and completion');
}

async function solveNemetwiistStory(game,{root,state,navigate,talk,record=async()=>{}}={}){
 if(!root||typeof state!=='function'||typeof navigate!=='function'||typeof talk!=='function')return {status:'story-actions-unavailable'};
 let scene=await state(game);
 if(!scene.progression?.tokens?.includes('spokeToJared')){
  const jared=(scene.npcs||[]).filter(npc=>/jaredfolkins/i.test(npc.id||''));
  if(scene.area!=='approach'||jared.length!==1)return {status:'jared-briefing-required'};
  await navigate(game,jared[0]);const dialogue=await talk(game,jared[0].id);
  if(!dialogue||['blocked','error'].includes(dialogue.status))return {status:'jared-dialogue-unverified'};
  await require('./exploration.cjs').closeDialogue(game);scene=await state(game);
  if(!jaredBriefingReady(scene,dialogue))return {status:'jared-briefing-unverified'};
 }
 const opened=await challengePage(game,{root,state,navigate});if(opened.status!=='opened')return opened;
 const shell=await pocCommand(opened.page,'echo HHC_RCE_OK');
 if(!shell.includes('HHC_RCE_OK'))return {status:'nemesiis-marker-unverified'};
 await record('nemetwiist_command_execution',{verified:true,source:'vendored MIT iis2shell'});
 const config=await pocCommand(opened.page,'type C:\\app\\api\\ops\\redeem.config.example.json');
 const code=couponFromConfig(config);await record('nemetwiist_coupon_source',{liveConfigRead:true,candidateFound:true});
 const redeem=await redeemInShop(opened.page,code);await record('nemetwiist_storefront_redemption',redeem);
 const deadline=Date.now()+10000;let marker=false;
 while(Date.now()<deadline){scene=await state(game);if(scene.progression?.tokens?.includes('objNemetwiist_completed')){marker=true;break;}await sleep(250);}
 return {status:marker?'technical-complete':'badge-unverified',referenceAssisted:true,thirdPartyPoC:true,
  commandVerified:true,liveConfigRead:true,discountVerified:redeem.discountVerified,completionVisible:redeem.completionVisible,badgeObserved:marker};
}
module.exports={GATE,HOST,scopedPage,challengePage,couponFromConfig,jaredBriefingReady,redeemInShop,pocCommand,solveNemetwiistStory};

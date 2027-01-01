'use strict';

// Reference-assisted FrostLink Router Story path. All firmware, keys and packet
// captures stay in the ignored player runtime or a temporary WSL directory.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {promisify}=require('node:util');
const {execFile}=require('node:child_process');
const tabs=require('./tab-scope.cjs');
const {parseContainer,buildContainer}=require('./router-firmware.cjs');
const {decodeCapture}=require('./router-pcap.cjs');
const GATE='https://gatexor.2026.holidayhackchallenge.com';
const HOST=/^router-[a-z0-9-]+\.gx\.holidayhackchallenge\.com$/;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const runFile=promisify(execFile);
const isRouter=page=>{try{const u=new URL(page.url());return HOST.test(u.hostname)&&!u.port;}catch{return false;}};
const isGate=page=>{try{const u=new URL(page.url());return u.origin===GATE&&u.pathname==='/timey-whimey';}catch{return false;}};

async function scopedPage(game,root,predicate){
 const scope=await tabs.read(root),initial=new Set(scope?.initialIds||[]);
 const candidates=(await tabs.inventory(game.context())).filter(item=>!scope||!initial.has(item.id)).map(item=>item.page).filter(predicate);
 if(candidates.length>1)throw Error('Router challenge surfaces ambiguous');
 return candidates[0]||null;
}

async function waitPortal(page){
 const ready=Date.now()+120000;
 while(Date.now()<ready){
  if(await page.getByRole('link',{name:'Extract Firmware',exact:true}).count()===1)return true;
  await sleep(3000);await page.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
 }
 return false;
}

async function resumeRouterPortal(page){
 const url=new URL(page.url());
 if(!HOST.test(url.hostname))throw Error('Router instance host untrusted');
 if(url.pathname==='/extract'){
  const back=page.getByRole('link',{name:/Back to portal/i});
  if(await back.count()!==1)throw Error('Router extraction page has no portal return');
  await back.click();
 }
 if(new URL(page.url()).pathname!=='/')throw Error('Router instance is not at the portal');
}

async function challengePage(game,{root,state,navigate}={}){
 let router=await scopedPage(game,root,isRouter);
 if(router){await router.bringToFront();await resumeRouterPortal(router);return await waitPortal(router)?{status:'opened',page:router}:{status:'challenge-start-timeout'};}
 let gate=await scopedPage(game,root,isGate);
 if(!gate){
  const opened=await require('./snackey-solver.cjs').openStoryTerminal(game,{state,navigate,terminalId:'termRouter',origin:GATE,timeoutMs:15000});
  if(opened.status!=='opened')return opened;gate=opened.page;
 }
 if(!/FrostLink Router/i.test(await gate.title()))return {status:'gate-mismatch'};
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
  const pages=game.context().pages().filter(page=>!before.has(page)&&isRouter(page));
  if(pages.length===1){router=pages[0];await router.bringToFront();break;}
  if(pages.length>1)return {status:'challenge-tabs-ambiguous'};
  await sleep(100);
 }
 if(!router)return {status:'challenge-tab-unavailable'};
 return await waitPortal(router)?{status:'opened',page:router}:{status:'challenge-start-timeout'};
}

async function acquireFirmware(page,output){
 if(!isRouter(page)||new URL(page.url()).pathname!=='/')throw Error('Router firmware portal not open');
 const extract=page.getByRole('link',{name:'Extract Firmware',exact:true});
 if(await extract.count()!==1)throw Error('Extract Firmware link ambiguous');
 await extract.click();await page.locator('canvas').waitFor({state:'visible',timeout:15000});
 const r=await page.locator('canvas').boundingBox();if(!r)throw Error('Firmware bench canvas unavailable');
 const click=async(x,y)=>{await page.mouse.click(r.x+x*r.width/1024,r.y+y*r.height/770);await sleep(300);};
 await click(900,650); // screwdriver
 const iw=440,ih=1221/1418*iw,left=320-iw/2,top=270-ih/2;
 for(const [fx,fy] of [[.175,.424],[.818,.421],[.821,.813],[.175,.816]])await click(Math.round(left+fx*iw),Math.round(top+fy*ih));
 await sleep(1200);await click(500,650); // SOIC-8 clip
 for(let i=0;i<3;i++)await page.keyboard.press('r');
 const openIw=Math.round(555/.62),openIh=1221/1418*openIw,openLeft=345-.5*openIw,openTop=292-.615*openIh;
 const boardLeft=openLeft+.5025*openIw-(.62*openIw)/2,boardTop=openTop+.6045*openIh-(.43*openIh)/2;
 await click(Math.round(boardLeft+.798*.62*openIw),Math.round(boardTop+.315*.43*openIh));
 await click(735,117);await click(820,211); // 3.3 V; Read Flash
 await sleep(5000);
 const download=page.waitForEvent('download',{timeout:15000});await click(820,211);
 const file=await download;await fs.mkdir(path.dirname(output),{recursive:true});await file.saveAs(output);
 const {length,version}=parseContainer(await fs.readFile(output));
 return {length,version};
}

async function currentFirmware(output,scope){
 if(scope?.objectiveId!=='objRouter'||!Number.isFinite(Date.parse(scope.startedAt)))return null;
 try{
  const stat=await fs.stat(output);
  if(stat.mtimeMs<Date.parse(scope.startedAt))return null;
  const {length,version}=parseContainer(await fs.readFile(output));
  return {length,version};
 }catch(error){if(error.code==='ENOENT')return null;throw error;}
}

async function wsl(args,{timeout=120000}={}){
 try{const {stdout}=await runFile('wsl.exe',['-d','kali-linux','-u','root','--',...args],{timeout,maxBuffer:1024*1024,windowsHide:true});return stdout.trim();}
 catch{throw Error(`Local Kali step failed: ${args[0]}`);}
}
function linuxPath(file){
 const resolved=path.resolve(file),match=resolved.match(/^([A-Za-z]):\\(.*)$/);
 if(!match)throw Error('Router runtime must be on a local Windows drive');
 return `/mnt/${match[1].toLowerCase()}/${match[2].replaceAll('\\','/')}`;
}

async function prepareFirmware(original,artifacts){
 const payloadPath=path.join(artifacts,'router-rootfs.squashfs');
 const payload=parseContainer(await fs.readFile(original)).payload;await fs.writeFile(payloadPath,payload);
 const work=`/tmp/hhc-router-${randomBytes(8).toString('hex')}`,root=`${work}/rootfs`,key=`${work}/router-ed25519`;
 await wsl(['mkdir','-p',work]);
 await wsl(['unsquashfs','-d',root,linuxPath(payloadPath)],{timeout:120000});
 await wsl(['test','-s',`${root}/opt/frostlink/uplink.key`]);
 await wsl(['ssh-keygen','-q','-t','ed25519','-N','','-f',key]);
 await wsl(['install','-m','600',`${key}.pub`,`${root}/etc/dropbear/authorized_keys`]);
 const rebuilt=path.join(artifacts,'router-custom.squashfs');
 await wsl(['mksquashfs',root,linuxPath(rebuilt),'-comp','xz','-b','262144','-Xdict-size','262144','-Xbcj','x86','-no-xattrs','-noappend','-nopad','-processors','4'],{timeout:180000});
 const out=path.join(artifacts,'router-custom.bin');
 await fs.writeFile(out,buildContainer(await fs.readFile(rebuilt),1));
 parseContainer(await fs.readFile(out));
 return {work,root,key,custom:out};
}

async function flashAndBoot(page,custom){
 if(new URL(page.url()).pathname==='/extract')await page.getByRole('link',{name:/Back to portal/i}).click();
 if(new URL(page.url()).pathname!=='/')throw Error('Router portal unavailable for flash');
 const form=page.locator('form[action="/firmware"]');if(await form.count()!==1)throw Error('Firmware upload ambiguous');
 await form.locator('input[type="file"]').setInputFiles(custom);
 await form.getByRole('button',{name:'Flash',exact:true}).click();
 const end=Date.now()+120000;
 while(Date.now()<end){
  await sleep(3000);await page.reload({waitUntil:'domcontentloaded'});
  const body=await page.locator('body').innerText();
  const address=body.match(/Management Address\s+(\d{1,3}(?:\.\d{1,3}){3})/i)?.[1];
  if(/Booted Firmware\s+CUSTOM/.test(body)&&/SAT LINK\s+UP/.test(body)&&/SSH\s+UP/.test(body)&&address)return {address};
 }
 throw Error('Custom Router firmware did not boot with link and SSH up');
}

async function captureAndDecode({address,key,root,artifacts}){
 if(!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address))throw Error('Invalid Router management address');
 const common=['-i',key,'-o','BatchMode=yes','-o','StrictHostKeyChecking=accept-new','-o',`UserKnownHostsFile=${root}/known_hosts`,'-o','ConnectTimeout=8'];
 const host=`root@${address}`;
 const id=await wsl(['ssh',...common,host,'id'],{timeout:15000});
 if(!/uid=0\(root\)/.test(id))throw Error('Flashed Router root access unverified');
 await wsl(['ssh',...common,host,'tcpdump','-i','wlan0','-nn','-s','0','-c','20','-w','/tmp/hhc-router-uplink.pcap','udp','port','9477'],{timeout:180000});
 const pcap=path.join(artifacts,'router-uplink.pcap'),keyFile=path.join(artifacts,'router-uplink.key');
 await wsl(['scp','-O','-q',...common,`${host}:/tmp/hhc-router-uplink.pcap`,linuxPath(pcap)],{timeout:30000});
 await wsl(['cp',`${root}/opt/frostlink/uplink.key`,linuxPath(keyFile)]);
 const packets=decodeCapture(pcap,keyFile);
 const broadcasts=packets.filter(packet=>packet.payload?.recipient==='ALL'&&/^frostlink\{[^{}]+\}$/.test(packet.payload?.directive||''));
 const directives=new Set(broadcasts.map(packet=>packet.payload.directive));
 if(packets.length<10||broadcasts.length<2||directives.size!==1)throw Error('Capture lacks a repeated unique broadcast directive');
 return {flag:[...directives][0],packets:packets.length,broadcasts:broadcasts.length};
}

async function submitBadge(game,flag,{rehearsal=false}={}){
 if(!/^frostlink\{[^{}]+\}$/.test(flag))throw Error('Derived Router directive format invalid');
 await game.goto('https://2026.holidayhackchallenge.com/badge?section=objective&id=objRouter',{waitUntil:'domcontentloaded'});
 try{
  const item=game.locator('.badge-item.selected.objective');await item.waitFor({state:'attached',timeout:15000});
  if(await item.count()!==1||!await game.locator('.gamemode-normal').count())return {status:'story-badge-unavailable'};
  if(await item.evaluate(node=>node.classList.contains('completed')))return {status:'already-complete',priorCompleted:true};
  if(rehearsal)return {status:'fresh-badge-required',priorCompleted:false};
  const answer=item.locator('input[type="text"],textarea'),submit=item.getByRole('button',{name:'Submit',exact:true});
  if(await answer.count()!==1||await submit.count()!==1)return {status:'badge-controls-ambiguous'};
  await answer.fill(flag);await submit.click();
  try{await game.locator('.badge-item.selected.objective.completed').waitFor({state:'attached',timeout:7000});return {status:'accepted',priorCompleted:false};}
  catch{return {status:'answer-unverified',priorCompleted:false};}
 }finally{
  const exit=game.locator('.badge a[href="/"]').filter({hasText:/^\[Exit\]$/});if(await exit.count()===1)await exit.click();
  await game.locator('.ent.player.me[data-location]').waitFor({state:'attached',timeout:15000});
 }
}

async function recoverCompletedRouter(game,{root,state}){
 const scene=await state(game);
 if(!scene.progression?.tokens?.includes('objRouter_completed'))return null;
 const scope=await tabs.read(root);
 if(scope?.objectiveId!=='objRouter')return null;
 const artifacts=path.join(root,'artifacts');
 let checkpoint;
 try{checkpoint=JSON.parse(await fs.readFile(path.join(artifacts,'router-recovery.json'),'utf8'));}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const page=await scopedPage(game,root,isRouter);
 if(!page||new URL(page.url()).hostname!==checkpoint.host||checkpoint.scopeStartedAt!==scope.startedAt)return null;
 await resumeRouterPortal(page);
 const body=await page.locator('body').innerText();
 const address=body.match(/Management Address\s+(\d{1,3}(?:\.\d{1,3}){3})/i)?.[1];
 if(!address||!/Booted Firmware\s+CUSTOM/.test(body)||!/SAT LINK\s+UP/.test(body)||!/SSH\s+UP/.test(body))return null;
 const original=path.join(artifacts,'router-firmware.bin'),custom=path.join(artifacts,'router-custom.bin');
 const pcap=path.join(artifacts,'router-uplink.pcap'),keyFile=path.join(artifacts,'router-uplink.key');
 for(const file of [original,custom,pcap,keyFile]){
  if((await fs.stat(file)).mtimeMs<Date.parse(scope.startedAt))return null;
 }
 parseContainer(await fs.readFile(original));parseContainer(await fs.readFile(custom));
 const packets=decodeCapture(pcap,keyFile);
 const broadcasts=packets.filter(packet=>packet.payload?.recipient==='ALL'&&/^frostlink\{[^{}]+\}$/.test(packet.payload?.directive||''));
 if(packets.length<10||broadcasts.length<2||new Set(broadcasts.map(packet=>packet.payload.directive)).size!==1)return null;
 if(!/^\/tmp\/hhc-router-[a-f0-9]{16}$/.test(checkpoint.work))return null;
 const common=['-i',`${checkpoint.work}/router-ed25519`,'-o','BatchMode=yes','-o','StrictHostKeyChecking=accept-new','-o',`UserKnownHostsFile=${checkpoint.work}/rootfs/known_hosts`,'-o','ConnectTimeout=8'];
 const id=await wsl(['ssh',...common,`root@${address}`,'id'],{timeout:15000});
 if(!/uid=0\(root\)/.test(id))return null;
 return {status:'technical-complete',referenceAssisted:true,firmwareExtracted:true,containerVerified:true,customBooted:true,rootSshVerified:true,
  packets:packets.length,broadcasts:broadcasts.length,uniqueDirective:true,submission:{status:'already-complete',priorCompleted:false}};
}

async function solveRouterStory(game,{root,state,navigate,talk,record=async()=>{},rehearsal=false}={}){
 if(!root||typeof state!=='function'||typeof navigate!=='function'||typeof talk!=='function')return {status:'story-actions-unavailable'};
 const recovered=await recoverCompletedRouter(game,{root,state});if(recovered)return recovered;
 let scene=await state(game);
 if(!scene.progression?.tokens?.includes('termRouter_unlocked')){
  const tangle=(scene.npcs||[]).filter(npc=>/tanglecoalbox/i.test(npc.id||''));
  if(scene.area!=='cockpit'||tangle.length!==1)return {status:'tangle-briefing-required'};
  await navigate(game,tangle[0]);const dialogue=await talk(game,tangle[0].id);
  if(!dialogue||['blocked','error'].includes(dialogue.status))return {status:'tangle-dialogue-unverified'};
  await require('./exploration.cjs').closeDialogue(game);scene=await state(game);
  if(!scene.progression?.tokens?.includes('termRouter_unlocked'))return {status:'router-terminal-locked'};
 }
 const opened=await challengePage(game,{root,state,navigate});if(opened.status!=='opened')return opened;
 const artifacts=path.join(root,'artifacts'),original=path.join(artifacts,'router-firmware.bin');
 const scope=await tabs.read(root);
 const acquired=await currentFirmware(original,scope)||await acquireFirmware(opened.page,original);
 await record('router_firmware_acquired',{bytes:acquired.length+16,crcVerified:true});
 const prepared=await prepareFirmware(original,artifacts);await record('router_firmware_rebuilt',{publicKeyAdded:true,containerVerified:true});
 if(scope?.objectiveId==='objRouter')await fs.writeFile(path.join(artifacts,'router-recovery.json'),JSON.stringify({host:new URL(opened.page.url()).hostname,scopeStartedAt:scope.startedAt,work:prepared.work}));
 const boot=await flashAndBoot(opened.page,prepared.custom);await record('router_custom_boot',{linkUp:true,sshUp:true});
 const decoded=await captureAndDecode({...boot,key:prepared.key,root:prepared.root,artifacts});
 await record('router_uplink_decrypted',{packets:decoded.packets,broadcasts:decoded.broadcasts,uniqueDirective:true});
 const submission=await submitBadge(game,decoded.flag,{rehearsal});
 return {status:['accepted','already-complete'].includes(submission.status)?'technical-complete':submission.status,
  referenceAssisted:true,firmwareExtracted:true,containerVerified:true,customBooted:true,rootSshVerified:true,
  packets:decoded.packets,broadcasts:decoded.broadcasts,uniqueDirective:true,submission};
}

module.exports={GATE,HOST,scopedPage,challengePage,resumeRouterPortal,acquireFirmware,currentFirmware,linuxPath,prepareFirmware,flashAndBoot,captureAndDecode,submitBadge,solveRouterStory};

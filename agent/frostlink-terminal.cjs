'use strict';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const COMMANDS=Object.freeze({
 status:'bpftool map dump pinned /sys/fs/bpf/frostguard/fg_status',
 tail:'bpftool map dump pinned /sys/fs/bpf/frostguard/fg_tail_calls',
 programs:'bpftool prog list',
 net:'bpftool net show',
 verify:'relay-verify',
 repair:'bpftool map update pinned /sys/fs/bpf/frostguard/fg_tail_calls key 01 00 00 00 value pinned /sys/fs/bpf/frostguard/fg_fs_audit',
 arm:'sat-uplink-cli arm'
});
async function terminalCommand(page,key){
 const command=COMMANDS[key];if(!command||new URL(page.url()).pathname!=='/release-relay/terminal')throw Error('SAT-TECH command or page unavailable');
 const helper=page.locator('.xterm-helper-textarea');if(await helper.count()!==1)throw Error('SAT-TECH input unavailable');
 const start=await page.evaluate(()=>{const b=window.wetty_term?.buffer?.active;return b?b.baseY+b.cursorY:-1});
 if(start<0)throw Error('SAT-TECH terminal buffer unavailable');
 await helper.focus();await page.keyboard.type(command,{delay:3});await page.keyboard.press('Enter');
 const deadline=Date.now()+45000;let result;
 while(Date.now()<deadline){
  result=await page.evaluate(startY=>{const b=window.wetty_term?.buffer?.active,lines=[];if(b)for(let i=Math.max(startY+1,b.baseY+b.cursorY-48);i<=b.baseY+b.cursorY;i++)lines.push(b.getLine(i)?.translateToString(true)||'');return {end:b?b.baseY+b.cursorY:-1,text:lines.join('\n')};},start);
  if(result.end>start&&/sat-tech@release-relay:[^\n]*\$\s*$/.test(result.text))return result.text;
  await sleep(250);
 }
 throw Error(`SAT-TECH ${key} did not return to prompt`);
}
function programIds(output){
 const ids=new Map();
 for(const match of output.matchAll(/^\s*(\d+):\s+\w+\s+name\s+([a-z0-9_]+)/gim))ids.set(match[2],Number(match[1]));
 return ids;
}
function tailCalls(output){
 const entries=new Map();
 const bytes='((?:[a-f0-9]{2}\\s+){3}[a-f0-9]{2})';
 const pattern=new RegExp(`key:\\s*${bytes}\\s+value:\\s*${bytes}`,'gi');
 for(const match of output.matchAll(pattern)){
  const decode=value=>Buffer.from(value.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16))).readUInt32LE(0);
  entries.set(decode(match[1]),decode(match[2]));
 }
 return entries;
}
async function verifyAndArm(page){
 const baseline=await terminalCommand(page,'status');
 const tailBefore=await terminalCommand(page,'tail');
 const programs=await terminalCommand(page,'programs');
 const netBefore=await terminalCommand(page,'net');
 const ids=programIds(programs),before=tailCalls(tailBefore);
 const sabotaged=before.get(1)===ids.get('ice_hide_fs')&&before.get(2)===ids.get('fg_net_audit');
 const repaired=before.get(1)===ids.get('fg_fs_audit')&&before.get(2)===ids.get('fg_net_audit');
 if((!sabotaged&&!repaired)||
  !ids.has('fg_fs_audit')||!/xdp/i.test(netBefore))throw Error('FrostGuard live baseline differs from expected sabotage');
 const verification=await terminalCommand(page,'verify');
 if(!/signature valid/i.test(verification)||!/Rekor/i.test(verification)||!/queued/i.test(verification))throw Error('Relay did not verify exact signed candidate');
 let detached=false;
 const detachBy=Date.now()+45000;
 while(Date.now()<detachBy){
  const netAfter=await terminalCommand(page,'net');
  if(!/\bxdp:/i.test(netAfter))throw Error('Post-verification XDP state unavailable');
  const xdpSection=netAfter.match(/xdp:\s*([\s\S]*?)(?:\ntc:|\nflow_dissector:|\nsat-tech@)/i)?.[1]||'';
  if(!/hil0|generic id/i.test(xdpSection)){detached=true;break;}
  await sleep(1000);
 }
 if(!detached)throw Error('XDP program remained attached after relay verification');
 const repair=sabotaged?await terminalCommand(page,'repair'):null;
 const tailAfter=await terminalCommand(page,'tail');
 const after=tailCalls(tailAfter);
 if(after.get(1)!==ids.get('fg_fs_audit')||after.get(2)!==ids.get('fg_net_audit'))throw Error('FrostGuard tail-call repair unverified');
 const arm=await terminalCommand(page,'arm');
 if(!/Uplink controls armed|already armed/i.test(arm))throw Error('Satellite uplink was not armed');
 return {baselineObserved:!!baseline,signatureVerified:true,xdpDetached:true,tailCallRepaired:true,uplinkArmed:true,repairResponse:!!repair||repaired};
}
module.exports={COMMANDS,terminalCommand,programIds,tailCalls,verifyAndArm};

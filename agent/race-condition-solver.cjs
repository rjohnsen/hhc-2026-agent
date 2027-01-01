'use strict';
const {ChallengeSessionManager}=require('./challenge-session.cjs');
const ORIGIN='https://race.2026.holidayhackchallenge.com',sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function findFrame(manager,{timeoutMs=12000}={}){const end=Date.now()+timeoutMs;while(Date.now()<end){const matches=manager.frames({challengeOnly:true}).filter(e=>{try{return new URL(e.location).origin===ORIGIN;}catch{return false;}});if(matches.length===1)return matches[0];if(matches.length>1)throw Error('Ambiguous Race Condition frames');await sleep(100);}return null;}
async function terminalCommand(frame,command,{marker,timeoutMs=12000}={}){if(!/^[A-Z_]+$/.test(marker))throw Error('Invalid terminal marker');const input=frame.locator('textarea.xterm-helper-textarea');await input.click();await input.pressSequentially(`${command}; rc=$?; printf '${marker}=%s\\n' "$rc"`,{delay:1});await input.press('Enter');const end=Date.now()+timeoutMs;while(Date.now()<end){const text=await frame.locator('.xterm-rows').innerText();const match=text.match(new RegExp(`^${marker}=(\\d+)$`,'m'));if(match)return {exitCode:Number(match[1]),text};await sleep(100);}throw Error(`Terminal command timed out: ${marker}`);}
function lineValue(text,key){const matches=[...String(text).matchAll(new RegExp(`^${key}=([^\\r\\n]*)$`,'gm'))];return matches.at(-1)?.[1]??null;}
function parseDiscovery(text){const approved=lineValue(text,'HHC_APPROVED'),target=lineValue(text,'HHC_TARGET'),count=Number(lineValue(text,'HHC_FILE_COUNT'));return {approved,target,count,valid:/^[A-Za-z0-9._-]+\.enc$/.test(approved||'')&&/^[A-Za-z0-9._-]+\.enc$/.test(target||'')&&approved!==target&&count>=2};}
function parseHashEvidence(text){const observed=lineValue(text,'HHC_OBSERVED_HASH'),calculated=lineValue(text,'HHC_CALCULATED_HASH');return {observed,calculated,verified:/^[a-f0-9]{64}$/.test(observed||'')&&observed===calculated};}
function parsePlaintext(text){const encoded=lineValue(text,'HHC_RACE_OUTPUT');if(!encoded||!/^[A-Za-z0-9+/=]+$/.test(encoded))return null;const output=Buffer.from(encoded,'base64').toString('utf8'),lines=output.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),ignored=/^(=== Santa Secure Decryptor ===|Decrypting\.\.\.|Done\.)$/;const candidates=lines.filter(line=>!ignored.test(line));return candidates.length===1&&/^[A-Za-z0-9_-]{3,64}$/.test(candidates[0])?{plaintext:candidates[0],outputLines:lines.length}:null;}

async function investigate(frame){
 const discoveryCommand=`approved=$(strings ./decrypt | grep -E '^file[0-9]+\\.enc$' | sort -u | head -1); target=$(for f in ./*.enc; do n=\${f#./}; strings ./decrypt | grep -Fxq "$n" || printf '%s\\n' "$n"; done | head -1); printf 'HHC_APPROVED=%s\\nHHC_TARGET=%s\\nHHC_FILE_COUNT=%s\\n' "$approved" "$target" "$(find . -maxdepth 1 -name '*.enc' | wc -l)"`;
 const discoveryRun=await terminalCommand(frame,discoveryCommand,{marker:'HHC_DISCOVERY_RC'}),discovery=parseDiscovery(discoveryRun.text);if(discoveryRun.exitCode!==0||!discovery.valid)return {status:'discovery-inconclusive',discovery};
 const hashCommand=`approved='${discovery.approved}'; ./decrypt "$approved" >/tmp/hhc-baseline.out 2>&1 & pid=$!; while [ ! -s meta.txt ]; do sleep 0.02; done; observed=$(sed -n 's/^hash=//p' meta.txt); calculated=$(printf '%s' "$approved" | sha256sum | cut -d' ' -f1); printf 'HHC_OBSERVED_HASH=%s\\nHHC_CALCULATED_HASH=%s\\n' "$observed" "$calculated"; wait $pid`;
 const hashRun=await terminalCommand(frame,hashCommand,{marker:'HHC_HASH_RC',timeoutMs:8000}),hash=parseHashEvidence(hashRun.text);if(hashRun.exitCode!==0||!hash.verified)return {status:'hash-hypothesis-rejected',discovery,hash};
 const exploitCommand=`approved='${discovery.approved}'; target='${discovery.target}'; digest=$(printf '%s' "$target" | sha256sum | cut -d' ' -f1); out=$( { ./decrypt "$approved" & pid=$!; while [ ! -s meta.txt ]; do sleep 0.02; done; sleep 0.15; printf 'file=%s\\nhash=%s\\n' "$target" "$digest" > meta.txt; wait $pid; } 2>&1); printf 'HHC_RACE_OUTPUT=%s\\n' "$(printf '%s' "$out" | base64 -w0)"`;
 const exploitRun=await terminalCommand(frame,exploitCommand,{marker:'HHC_EXPLOIT_RC',timeoutMs:8000}),recovery=parsePlaintext(exploitRun.text);return exploitRun.exitCode===0&&recovery?{status:'technical-complete',discovery:{approved:discovery.approved,target:discovery.target,count:discovery.count},hash:{verified:true},recovery}:{status:'exploit-inconclusive',discovery,hash,recovery};
}
async function submitStoryWord(game,word,{rehearsal=false}={}){
 if(!/^[A-Za-z0-9_-]{3,64}$/.test(word||''))throw Error('Derived Race word is invalid');
 await game.goto('https://2026.holidayhackchallenge.com/badge?section=objective&id=objRace',{waitUntil:'domcontentloaded'});
 try{
  const item=game.locator('.badge-item.selected.objective');
  await item.waitFor({state:'attached',timeout:15000});
  if(await item.count()!==1||!await game.locator('.gamemode-normal').count())return {status:'story-badge-unavailable'};
  if(await item.evaluate(node=>node.classList.contains('completed')))return {status:'already-complete',priorCompleted:true};
  if(rehearsal)return {status:'fresh-badge-required',priorCompleted:false};
  const input=item.locator('input[type="text"],textarea'),submit=item.getByRole('button',{name:'Submit',exact:true});
  if(await input.count()!==1||await submit.count()!==1)return {status:'answer-surface-ambiguous'};
  await input.fill(word);await submit.click();
  try{await game.locator('.badge-item.selected.objective.completed').waitFor({state:'attached',timeout:6000});return {status:'accepted',priorCompleted:false};}
  catch{return {status:'answer-unverified',priorCompleted:false};}
 }finally{
  const exit=game.locator('.badge a[href="/"]').filter({hasText:/^\[Exit\]$/});
  if(await exit.count()===1){await exit.click();await game.waitForURL(url=>new URL(url).pathname==='/',{timeout:15000}).catch(()=>{});}
  await game.locator('.ent.player.me[data-location]').waitFor({state:'attached',timeout:15000});
  if(new URL(game.url()).pathname!=='/')throw Error('Story badge did not return to the game');
 }
}
async function solveRaceCondition(game,{ctfProvider,activateChallenge,state,rehearsal=false,record=async()=>{},timeoutMs=12000}={}){
 if(!ctfProvider&&typeof activateChallenge!=='function')return {status:'challenge-activation-required'};
 const manager=await new ChallengeSessionManager(game,{objectiveId:'objRace',record}).start();
 try{
  let found=await findFrame(manager,{timeoutMs:750});
  if(!found){const opened=ctfProvider?await ctfProvider.openTerminal('objRace'):await activateChallenge();if(opened.status!=='terminal-clicked'&&opened.status!=='selected')return {status:'needs-challenge-open',activation:opened};found=await findFrame(manager,{timeoutMs});}
  if(!found)return {status:'runtime-missing'};
  const result=await investigate(found.frame);if(result.status!=='technical-complete')return result;
  const submission=ctfProvider?await ctfProvider.submitAnswer('objRace',result.recovery.plaintext):await submitStoryWord(game,result.recovery.plaintext,{rehearsal});
  const {plaintext,...recovery}=result.recovery;
  return {...result,recovery:{...recovery,plaintextRecovered:true},submission,status:['accepted','already-complete'].includes(submission.status)?'technical-complete':submission.status};
 }finally{await manager.stop();}
}
module.exports={ORIGIN,findFrame,terminalCommand,lineValue,parseDiscovery,parseHashEvidence,parsePlaintext,investigate,submitStoryWord,solveRaceCondition};

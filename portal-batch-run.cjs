#!/usr/bin/env node
'use strict';
// Sequential, restartable HHC Portal batch runner. Never writes progress tokens.
// Does not retry failed level attempts; stop, diagnose, then resume.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const BASE='https://portal.2026.holidayhackchallenge.com/';
const BRIDGE='__hhcPortalProgressBridgeV1';
const safeInt=(value,name,min,max)=>{const n=Number(value);if(!Number.isInteger(n)||n<min||n>max)throw Error(`${name} must be integer ${min}..${max}`);return n};
function options(argv){
 const arg=(key,fallback)=>{const i=argv.indexOf(key);if(i<0)return fallback;if(i+1>=argv.length||argv[i+1].startsWith('--'))throw Error(`Missing value for ${key}`);return argv[i+1]};
 const from=safeInt(arg('--from','1'),'--from',1,99),to=safeInt(arg('--to','99'),'--to',1,99);
 if(from>to)throw Error('--from must be <= --to');
 const delayMs=safeInt(arg('--delay-ms','20'),'--delay-ms',0,1000);
 const player=arg('--player','example-player');if(!/^[\w-]{1,40}$/.test(player))throw Error('Invalid --player');
 return {from,to,delayMs,player,seconds:safeInt(arg('--seconds','75'),'--seconds',15,300),
  dryRun:argv.includes('--dry-run'),skipLeaderboard:argv.includes('--skip-leaderboard'),requirePodium:argv.includes('--require-podium'),
  allowExperimentalDelay:argv.includes('--experimental-delay'),forceResync:argv.includes('--resume'),
  pauseMs:safeInt(arg('--pause-ms','500'),'--pause-ms',0,60000)};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function getReportPath(output){const m=String(output).match(/Saved:\s*([^\r\n]+controller\.json)/g);if(!m)return null;return m[m.length-1].replace(/^Saved:\s*/,'').trim()}
function runChild(file,args,timeout){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[path.join(__dirname,file),...args],{
   cwd:process.cwd(),stdio:['ignore','pipe','pipe'],windowsHide:true
  });
  let stdout='',stderr='',settled=false,timedOut=false;
  // Stream output as the child runs, while retaining bounded text for Saved: report parsing.
  const cap=2*1024*1024;
  child.stdout.on('data',chunk=>{const value=chunk.toString('utf8');process.stdout.write(value);stdout=(stdout+value).slice(-cap)});
  child.stderr.on('data',chunk=>{const value=chunk.toString('utf8');process.stderr.write(value);stderr=(stderr+value).slice(-cap)});
  const heartbeat=setInterval(()=>{
   process.stdout.write(`[batch] ${file} is still running (pid=${child.pid}); waiting for its result...\n`);
  },15000);
  const watchdog=setTimeout(()=>{timedOut=true;child.kill();},timeout);
  const finish=(err,result)=>{
   if(settled)return;settled=true;clearInterval(heartbeat);clearTimeout(watchdog);
   if(err)reject(err);else resolve(result);
  };
  child.on('error',e=>finish(Error(`${file}: ${e.message}`)));
  child.on('close',(code,signal)=>{
   if(timedOut)return finish(Error(`${file} timed out after ${timeout} ms; killed child process`));
   if(code!==0)return finish(Error(`${file} exited with status ${code??signal}; see live output above`));
   finish(null,stdout);
  });
 });
}
async function currentProgress(){
 const {chromium}=require('playwright-core');
 const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 try{
  const pages=browser.contexts().flatMap(c=>c.pages()).filter(p=>p.url().startsWith(BASE));
  if(!pages.length)throw Error('No Portal tab is open');
  const states=await Promise.all(pages.map(async page=>({page,value:await page.evaluate(key=>{
   try{const p=JSON.parse(sessionStorage.getItem(key)||'null');return {highest:p?.highest??null,tokenPresent:typeof p?.token==='string'&&p.token.length>10}}
   catch{return {highest:null,tokenPresent:false}}
  },BRIDGE)})));
  const valid=states.filter(x=>Number.isInteger(x.value.highest)&&x.value.tokenPresent);
  if(!valid.length)throw Error('No Portal tab with valid progress bridge');
  const max=Math.max(...valid.map(x=>x.value.highest));
  if(valid.filter(x=>x.value.highest===max).length!==1)throw Error(`Ambiguous Portal tabs: multiple tabs have highest=${max}; close unused duplicate manually`);
  const value=valid.find(x=>x.value.highest===max).value;
  // No actual token is copied from the browser into Node or checkpoint files.
  if(!Number.isInteger(value.highest)||!value.tokenPresent)throw Error(`Missing or malformed progress bridge (highest=${value.highest})`);
  return value.highest;
 }finally{await browser.close()}
}
function checkpointSave(file,record){fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n')}
function cleanReport(raw,level){
 if(raw.level!==level)throw Error(`Report level ${raw.level} does not match requested ${level}`);
 return {level,status:raw.status,issuedHighest:raw.issuedHighest??null,
  accepted:raw.response?.accepted===true, workerElapsedMs:raw.workerTransport?.sendResults?.at(-1)?.elapsedMs??null,
  durations:raw.timing?.durationsMs??null,reportFile:raw.__file};
}
function checkAcceptance(report,level){
 if(report.status!=='server-accepted'||!report.accepted)throw Error(`Level ${level} was not server-accepted: ${report.status}`);
 if(report.issuedHighest!==null&&report.issuedHighest!==level-1)throw Error(`Level ${level}: issuedHighest=${report.issuedHighest}, expected ${level-1}`);
}
async function run(argv=process.argv.slice(2)){
 const opt=options(argv);
 if(opt.delayMs<20&&!opt.allowExperimentalDelay)throw Error('Sub-20 ms has not been validated; add --experimental-delay or use --delay-ms 20');
 if(opt.requirePodium&&opt.skipLeaderboard)throw Error('--require-podium conflicts with --skip-leaderboard');
 const runDir=path.resolve('runs/portal-batch-run');fs.mkdirSync(runDir,{recursive:true});
 const checkpoint=path.join(runDir,'checkpoint.json');
 const history=fs.existsSync(checkpoint)?JSON.parse(fs.readFileSync(checkpoint,'utf8')):{attempts:[]};
 if(!Array.isArray(history.attempts))history.attempts=[];
 history.updatedAt=new Date().toISOString();history.configuration={from:opt.from,to:opt.to,delayMs:opt.delayMs,player:opt.player};
 const highest=await currentProgress();
 const targetStart=highest+2; // highest is zero-based completed level; next scoreboard level = highest+2
 if(targetStart<opt.from)throw Error(`Progress is behind requested start: next level=${targetStart}, --from=${opt.from}. Do not skip a level.`);
 const start=targetStart>opt.from?targetStart:opt.from;
 console.log(`Bridge highest=${highest}; next uncompleted scoreboard level=${targetStart}. Requested ${opt.from}..${opt.to}; effective ${start}..${opt.to}`);
 if(start>opt.to){console.log('Already completed requested range according to bridge; no rooms created.');return}
 if(opt.dryRun){console.log('DRY RUN: no rooms created or scores changed.');return}
 const begin=Date.now();
 for(let level=start;level<=opt.to;level++){
  const before=await currentProgress();
  if(before!==level-2)throw Error(`Before level ${level}: bridge highest=${before}; expected ${level-2}. Stopping.`);
  console.log(`\n======== Level ${level}/${opt.to} (delay=${opt.delayMs} ms) ========`);
  const attempt={at:new Date().toISOString(),level,beforeHighest:before,status:'started'};
  history.attempts.push(attempt);checkpointSave(checkpoint,history);
  try{
   const runOutput=await runChild('portal-auto-run.cjs',['--level',String(level),'--delay-ms',String(opt.delayMs),'--worker-transport','--auto-room','--player',opt.player,'--seconds',String(opt.seconds)],Math.max(180000,(opt.seconds+100)*1000));
   const reportFile=getReportPath(runOutput);
   if(!reportFile||!fs.existsSync(reportFile))throw Error('Controller output did not identify a readable controller.json');
   const raw=JSON.parse(fs.readFileSync(reportFile,'utf8'));raw.__file=reportFile;
   const report=cleanReport(raw,level);attempt.report=report;checkAcceptance(report,level);
   const after=await currentProgress();attempt.afterHighest=after;
   if(after!==level-1)throw Error(`Level ${level} accepted but bridge highest=${after}; expected ${level-1}. Do not proceed.`);
   attempt.status='server-accepted';checkpointSave(checkpoint,history);
   if(!opt.skipLeaderboard){
    try {
    const lbOutput=await runChild('portal-leaderboard-check.cjs',['--level',String(level),'--refresh','--player',opt.player],60000);
    const lbPath=lbOutput.match(/Saved:\s*([^\r\n]+\.json)/)?.[1]?.trim();
    if(!lbPath||!fs.existsSync(lbPath))throw Error('No readable leaderboard report');
    const lb=JSON.parse(fs.readFileSync(lbPath,'utf8'));
    attempt.leaderboard={file:lbPath,visible:lb.matches?.length>0,rank:lb.matches?.[0]?.rank??null,time:lb.matches?.[0]?.time??null};
    if(opt.requirePodium&&(!attempt.leaderboard.visible||Number(String(attempt.leaderboard.rank).replace('#',''))>3))throw Error(`Level ${level}: podium not confirmed (${JSON.stringify(attempt.leaderboard)})`);
    } catch(e) {
      if(opt.requirePodium)throw e;
      attempt.leaderboard={status:'unverified',reason:String(e.message||e)};
      console.warn(`[batch] Level ${level} accepted; leaderboard unavailable (${attempt.leaderboard.reason}). Continuing without leaderboard verification.`);
    }
   }
   attempt.status='verified';history.updatedAt=new Date().toISOString();checkpointSave(checkpoint,history);
   console.log(`CHECKPOINT: ${level}/${opt.to} completed; leaderboard=${JSON.stringify(attempt.leaderboard??'skipped')}`);
  }catch(e){attempt.status='stopped';attempt.reason=String(e.message||e);history.updatedAt=new Date().toISOString();checkpointSave(checkpoint,history);throw Error(`Stopped at level ${level}: ${attempt.reason}. Check ${checkpoint}; restart with the same command to resume from the live bridge.`)}
  if(level<opt.to&&opt.pauseMs)await sleep(opt.pauseMs);
 }
 console.log(`Finished requested levels; elapsed ${(Date.now()-begin)/1000|0}s. Checkpoint: ${checkpoint}`);
}
if(require.main===module)run().catch(e=>{console.error('ERROR:',e.message);process.exitCode=1});
module.exports={options,getReportPath,checkAcceptance,cleanReport};

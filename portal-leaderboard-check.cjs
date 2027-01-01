#!/usr/bin/env node
'use strict';
// Read-only scoreboard inspection using an ALREADY OPEN leaderboard browser tab.
// Never sends game WebSocket packets, and never reloads the Portal game tab.
const fs=require('node:fs');const path=require('node:path');
function opts(args){const f=k=>{const i=args.indexOf(k);return i<0?null:args[i+1]}; const level=Number(f('--level')??10);if(!Number.isInteger(level)||level<1||level>99)throw Error('--level must be 1..99');return {level,player:f('--player'),refresh:args.includes('--refresh')};}
async function run(argv=process.argv.slice(2)){
 const o=opts(argv);const {chromium}=require('playwright-core');const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');try {const pages=browser.contexts().flatMap(c=>c.pages());
 const candidates=[];for(const p of pages){try{const title=await p.title();if(/Holiday Portal Leaderboards/i.test(title))candidates.push(p)}catch{}}
 if(!candidates.length)throw Error('Open the Holiday Portal Leaderboards page in a separate Chrome tab, then rerun. No game tab was changed.');
 const page=candidates[0];if(o.refresh){await page.reload({waitUntil:'domcontentloaded',timeout:20000});}
 const data=await page.evaluate(level=>{
  const sections=[...document.querySelectorAll('section')];
  const section=sections.find(s=>s.querySelector('h2')?.textContent?.trim()===`Level ${level}`);
  if(!section)return {found:false};
  const rows=[...section.querySelectorAll('tbody tr')].map(tr=>{const tds=[...tr.querySelectorAll('td')];const playerCell=tds[1];const name=playerCell?.childNodes?.[0]?.textContent?.trim()??'';return {rank:tds[0]?.textContent?.trim()??'',player:name,detail:playerCell?.textContent?.trim()??'',time:tds[2]?.textContent?.trim()??''}});
  return {found:true,entries:rows,empty:!!section.querySelector('.empty')};
 },o.level);
 if(!data.found)throw Error(`No Level ${o.level} section in currently open leaderboard page`);
 const report={checkedAt:new Date().toISOString(),level:o.level,entryCount:data.entries.length,entries:data.entries};
 if(o.player){report.playerQuery=o.player;report.matches=data.entries.filter(x=>x.player.toLowerCase()===o.player.toLowerCase());}
 const dir=path.resolve('runs/portal-leaderboard-check');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,`level-${o.level}-${new Date().toISOString().replace(/[:.]/g,'-')}.json`);fs.writeFileSync(file,JSON.stringify(report,null,2));
 console.log(`Level ${o.level}: ${data.entries.length} listed result(s)`);console.table(report.entries);
 if(o.player){console.log(`Player '${o.player}' matches: ${report.matches.length}`);if(!report.matches.length)console.log('Not listed here: only top rows are displayed. This does NOT prove the server failed to record the result.');}
 console.log('Saved:',file);return report;
 } finally { await browser.close(); }
}
if(require.main===module)run().catch(e=>{console.error('Error:',e.message);process.exitCode=1});module.exports={opts};

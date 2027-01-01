'use strict';

const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');

function recentEvents(base=root,now=Date.now()){
 const players=path.join(base,'runs','players');
 if(!fs.existsSync(players))return {status:'no-event-in-last-45-seconds',windowSeconds:45};
 const files=fs.readdirSync(players,{recursive:true}).filter(name=>String(name).endsWith('events.jsonl'))
  .map(name=>path.join(players,String(name))).filter(name=>fs.statSync(name).isFile())
  .map(name=>({name,mtime:fs.statSync(name).mtimeMs})).sort((a,b)=>b.mtime-a.mtime);
 const latest=files[0];
 if(!latest||now-latest.mtime>45000)return {status:'no-event-in-last-45-seconds',windowSeconds:45};
 const lines=fs.readFileSync(latest.name,'utf8').split(/\r?\n/).filter(Boolean);
 const events=lines.flatMap(line=>{try{return [JSON.parse(line)];}catch{return [];}});
 const types=events.map(item=>item.type||item.event||null);
 const whetstone=types.some(type=>String(type).startsWith('whetstone_'));
 return {status:'objective-active',objectiveId:whetstone?'objWhetstone':null,
  lastEvent:types.at(-1)||null,questionCount:types.filter(type=>type==='whetstone_prompt').length,
  revealedCount:types.filter(type=>type==='whetstone_reveal').length,
  secondsSinceActivity:Math.max(0,Math.floor((now-latest.mtime)/1000))};
}
if(require.main===module)console.log(JSON.stringify(recentEvents(),null,2));
module.exports={recentEvents};

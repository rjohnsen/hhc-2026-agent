'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {edgeId,id}=require('./navigation.cjs');
const ttl=30*60*1000;
function signature(s){
 const gates=(s.progression?.tokens||[]).filter(token=>/_completed$|_visited$/.test(token)).sort();
 return createHash('sha256').update(JSON.stringify([s.area,s.rows,s.origin,s.deadEnds,gates])).digest('hex');
}
function file(root){return path.join(root,'world','navigation-memory.json');}
async function load(root){try{return JSON.parse(await fs.readFile(file(root),'utf8'));}catch(e){if(e.code==='ENOENT')return {version:1,edges:{}};throw e;}}
async function withMemory(root,s){const d=await load(root),now=Date.now(),sig=signature(s);return {...s,blockedEdges:Object.values(d.edges).filter(e=>e.signature===sig&&e.until>now).map(e=>e.edge)};}
async function remember(root,s,next){const d=await load(root),sig=signature(s),edge=edgeId(s.player,next),key=sig+':'+edge;const now=Date.now();d.edges[key]={signature:sig,area:s.area,edge,from:s.player,to:{x:next.x,y:next.y},failures:(d.edges[key]?.failures||0)+1,observedAt:new Date(now).toISOString(),until:now+ttl};await fs.mkdir(path.dirname(file(root)),{recursive:true});const tmp=file(root)+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(d,null,2));await fs.rename(tmp,file(root));console.log('[NAV] Temporarily blocked:',edge,'; replanning');}
// Only learn a stationary failure after checking scene, focus, and settled position.
function stationary(before,after){return before.area===after.area&&after.view==='open'&&!after.focusBlocked&&after.rotation===0&&signature(before)===signature(after)&&id(before.player)===id(after.player);}
module.exports={withMemory,remember,stationary,signature};

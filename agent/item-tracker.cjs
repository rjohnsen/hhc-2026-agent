'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const EXPECTED_ITEMS=Object.freeze([
 {name:'Crumpled 5N4CK3Y Ticket',hint:'1337',objectives:['objSnackey']},
 {name:'FrostShip Galley Plans (Amended)',image:'/images/items/steakhouseBlueprintsGalley.png',objectives:[]},
 {name:'Train Station Recording',image:'/images/items/train-station-recording.png',objectives:['objDTMF']},
 {name:'Note on FrostShip Letterhead',image:'/images/items/jackNote.png',objectives:[]},
 {name:'Steakhouse Blueprints',image:'/images/items/steakhouseBlueprints.png',objectives:[]}
]);
// Browser-side snapshot; candidate discovery only. Never infer pickup from a map icon.
function readItemDOM(doc=document){
 const nodes=[...doc.querySelectorAll('.ent.type-item, .ent.item, [data-item-id], .inventory .item, .badge .inventory-item')];
 return nodes.map(el=>{
  const position=el.closest('[data-location]')?.getAttribute('data-location')||el.getAttribute('data-location');
  const itemId=el.getAttribute('data-item-id')||[...el.classList].find(c=>/^item-[\w-]+$/.test(c))?.slice(5)||null;
  const image=el.querySelector('img')?.getAttribute('src')||null;
  const text=(el.getAttribute('aria-label')||el.getAttribute('title')||el.querySelector('.entity-name,.item-name')?.textContent||el.textContent||'').trim().slice(0,400);
  const withinInventory=!!el.closest('.inventory, .badge .inventory-item');
  return {itemId,name:text||null,location:/^-?\d+,-?\d+$/.test(position||'')?position:null,image,source:withinInventory?'inventory-dom':'world-dom',status:withinInventory?'inventory-observed':'candidate'};
 }).filter(x=>x.itemId||x.name||x.image||x.location);
}
function mergeObservations(previous,area,observations,time=new Date().toISOString()){
 const items=structuredClone(previous?.items||{});
 for(const item of observations){
  if(!['inventory-dom','world-dom'].includes(item.source))continue;
  const key=sha([item.itemId,item.name,item.image,item.location,item.source,area]);
  const old=items[key]||{};
  items[key]={...item,area,firstSeen:old.firstSeen||time,lastSeen:time,observations:(old.observations||0)+1};
 }
 return {version:1,items,updated:time,referenceItems:EXPECTED_ITEMS};
}
async function record(root,area,observations){
 const file=path.join(root,'world','items','observations.json');let data={version:1,items:{}};
 try{data=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 const next=mergeObservations(data,area,observations);
 await fs.mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID()+'.tmp';
 await fs.writeFile(temp,JSON.stringify(next,null,2));await fs.rename(temp,file);
 return {file,count:observations.length,total:Object.keys(next.items).length};
}
module.exports={EXPECTED_ITEMS,readItemDOM,mergeObservations,record};

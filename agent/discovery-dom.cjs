'use strict';
// Serializable browser-side reader. Only game entities and public progression flags.
function readDiscoveryDOM(doc= document){
 function requireItemCandidates(doc){
  const nodes=[...doc.querySelectorAll('.ent.type-item, .ent.item, [data-item-id], .inventory .item, .badge .inventory-item')];
  return nodes.map(el=>{
   if(typeof el.getAttribute!=='function'||!el.classList)return null;
   const position=el.closest?.('[data-location]')?.getAttribute('data-location')||el.getAttribute('data-location');
   const itemId=el.getAttribute('data-item-id')||[...el.classList].find(c=>/^item-[\w-]+$/.test(c))?.slice(5)||null;
   const text=(el.getAttribute('aria-label')||el.getAttribute('title')||el.querySelector('.entity-name,.item-name')?.textContent||el.textContent||'').trim().slice(0,400);
   const image=el.querySelector('img')?.getAttribute('src')||null;
   const source=el.closest?.('.inventory, .badge .inventory-item')?'inventory-dom':'world-dom';
   return {itemId,name:text||null,location:/^-?\d+,-?\d+$/.test(position||'')?position:null,image,source,status:source==='inventory-dom'?'inventory-observed':'candidate'};
  }).filter(x=>x&&(x.itemId||x.name||x.image||x.location));
 }
 

 const viewport=doc.querySelector('.viewport.glr-source')||doc.querySelector('.viewport');
 const npcs=[...(viewport||doc).querySelectorAll('.ent.npc[data-location]')].map(e=>{
  const ids=[...e.classList].filter(c=>/^npc-[\w-]+$/.test(c)).map(c=>c.slice(4));
  const id=ids.find(v=>!/-editor-/.test(v))||ids[0];
  const [x,y]=e.getAttribute('data-location').split(',').map(Number);
  return {id,aliases:ids,name:e.querySelector('.npc-username')?.textContent?.trim(),x,y};
 });
 const globalNpcs=[...doc.querySelectorAll('.chat-parent select option')].flatMap(e=>{const m=/^__([\w-]+)__$/.exec(e.value);return m?[{id:m[1],name:e.textContent.trim()}]:[];});
 const tokens=[...new Set([...(viewport?.classList||[])].filter(c=>c.startsWith('token-')).map(c=>c.slice(6)))].sort();
 const progression={gameComplete:tokens.includes('santacastle^^^gamecomplete'),afterCredits:tokens.includes('santacastle^^^afterCredits'),tokens};
 const itemCandidates=requireItemCandidates(doc);
 const interactiveObjects=[...(viewport||doc).querySelectorAll('.scenery[data-glr-hit], .sticker-stack[role="button"], .booth a.banner[href]')].map(e=>({kind:e.matches('.scenery')?'scenery':'control',name:e.getAttribute('data-asset-active-path')||e.getAttribute('aria-label')||e.getAttribute('title')||e.className,cell:e.getAttribute('data-cell'),tag:e.tagName}));
 const activeExits=[...new Set([...(viewport||doc).querySelectorAll('.door-clicker')].flatMap(e=>[...e.classList].filter(c=>/^[\w-]+-[\w-]+$/.test(c)&&c!=='door-clicker')))];
 const doorInstructions=[...(viewport||doc).querySelectorAll('.door-clicker')].flatMap(e=>{
  const text=e.querySelector?.('.tooltip')?.textContent?.trim();
  return text?[...e.classList].filter(c=>/^[\w-]+-[\w-]+$/.test(c)&&c!=='door-clicker').map(exit=>({exit,text})):[];
 });
 const viewMode=[...(viewport?.classList||[])].includes('view2d')?'2d':'3d';
 const inscriptions=[...(viewport||doc).querySelectorAll('[aria-label].pyramid-inscription, [class*="inscription"][aria-label]')].map(e=>({text:e.getAttribute('aria-label'),className:e.className}));
 const terminalLabels=[...(viewport||doc).querySelectorAll('.ent.type-terminal[data-location]')].map(e=>({id:[...e.classList].find(c=>c.startsWith('terminal-'))?.slice(9),name:e.querySelector('.entity-name')?.textContent?.trim()||null}));
 const areaName=doc.querySelector('.glr-chrome .area-name')?.textContent?.trim()||null;
 return {npcs,globalNpcs,progression,interactiveObjects,activeExits,inscriptions,doorInstructions,viewMode,areaName,terminalLabels,itemCandidates};
}
// Keep the browser-side reader serializable: this source is evaluated inside page.evaluate.
function phaseFor(s,override){return override||(s.progression?.gameComplete||s.progression?.afterCredits?'post-endgame':'unspecified');}
function mergeNpcs(dom,redux){
 const result=dom.map(n=>({...n,source:'dom'}));
 for(const n of redux){if(!n.id)continue;const match=result.find(d=>d.x===n.x&&d.y===n.y&&(d.id===n.id||d.aliases?.includes(n.id)));if(match){match.id=n.id;match.source='dom+redux';}else result.push({...n,aliases:[n.id],source:'redux'});}
 return result.sort((a,b)=>String(a.id).localeCompare(String(b.id))||a.x-b.x||a.y-b.y);
}
module.exports={readDiscoveryDOM,phaseFor,mergeNpcs};

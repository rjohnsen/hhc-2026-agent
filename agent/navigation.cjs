'use strict';
const dirs=[{dx:0,dy:-1,bit:1,opp:16,key:'ArrowUp'},{dx:1,dy:0,bit:4,opp:64,key:'ArrowRight'},{dx:0,dy:1,bit:16,opp:1,key:'ArrowDown'},{dx:-1,dy:0,bit:64,opp:4,key:'ArrowLeft'}];
const id=p=>`${p.x},${p.y}`;
const edgeId=(a,b)=>`${id(a)}>${id(b)}`;
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
function graph(scene){const nodes=new Map(); for(const [y,row] of scene.rows.entries()) for(const [x,ch] of [...row].entries()) if(ch!==' '){const p={x:x-scene.origin.x,y:y-scene.origin.y};nodes.set(id(p),p);}return nodes;}
function route(scene,start,target,{exact=false}={}){const nodes=graph(scene), exits=new Set((scene.exits||[]).map(id)), masks=scene.deadEnds||{}, blocked=new Set(scene.blockedEdges||[]), goals=[...nodes.values()].filter(p=>(exact?id(p)===id(target):dist(p,target)===1&&!exits.has(id(p))));
 // The game explicitly marks some door tiles "Press Up or W to Enter Doors!".
 // A lateral step across such a tile is safe; pressing Up while standing on
 // one activates its exit. Other exits remain impassable in route planning.
 const upOnly=new Set((scene.exits||[]).filter(e=>(scene.doorInstructions||[]).some(d=>d.exit===e.id&&/^Press Up or W to Enter Doors!$/i.test(String(d.text||'').trim()))).map(id));
 if(!nodes.has(id(start))||!goals.length)throw Error('Invalid start or no adjacent destination'); const h=p=>Math.min(...goals.map(g=>dist(p,g))); const open=[{p:start,g:0,path:[]}], best=new Map([[id(start),0]]);while(open.length){open.sort((a,b)=>a.g+h(a.p)-b.g-h(b.p));const cur=open.shift();if(cur.g!==best.get(id(cur.p)))continue;if(h(cur.p)===0)return cur.path;for(const d of dirs){const p={x:cur.p.x+d.dx,y:cur.p.y+d.dy},k=id(p);if(blocked.has(edgeId(cur.p,p))||!nodes.has(k)||(exits.has(k)&&!(exact&&k===id(target))&&!(upOnly.has(k)&&d.key!=='ArrowUp'))||(upOnly.has(id(cur.p))&&d.key==='ArrowUp')||((masks[id(cur.p)]||0)&d.bit)||((masks[k]||0)&d.opp)||cur.g+1>=(best.get(k)??Infinity))continue;best.set(k,cur.g+1);open.push({p,g:cur.g+1,path:[...cur.path,{...p,key:d.key}]});}}throw Error('No safe route to adjacent cell');}
function nearest(scene,targets){return targets.map(target=>{try{return {target,distance:route(scene,scene.player,target).length};}catch{return {target,distance:Infinity};}}).sort((a,b)=>a.distance-b.distance)[0]?.target;}
function components(scene){const nodes=graph(scene),masks=scene.deadEnds||{},seen=new Map();for(const p of nodes.values()){if(seen.has(id(p)))continue;const label=id(p),q=[p];seen.set(label,label);for(let i=0;i<q.length;i++){const a=q[i];for(const d of dirs){const b={x:a.x+d.dx,y:a.y+d.dy},k=id(b);if(!nodes.has(k)||seen.has(k)||((masks[id(a)]||0)&d.bit)||((masks[k]||0)&d.opp))continue;seen.set(k,label);q.push(b);}}}return seen;}
function reentryCells(scene,target){const nodes=graph(scene),exits=new Set(scene.exits.map(id));return dirs.flatMap(d=>{const p={x:target.x+d.dx,y:target.y+d.dy};if(!nodes.has(id(p))||exits.has(id(p)))return [];try{const out=route(scene,target,p,{exact:true}),back=route(scene,p,target,{exact:true});return out.length===1&&back.length===1?[{p,key:out[0].key}]:[];}catch{return [];}});}
module.exports={route,graph,id,dist,edgeId,nearest,components,reentryCells};

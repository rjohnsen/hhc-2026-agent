'use strict';

const BITS=[1,2,4,8];
const WORDS={north:1,east:2,south:4,west:8};
const opposite=bit=>bit===1?4:bit===2?8:bit===4?1:2;
const clockwise=mask=>((mask<<1)&15)|((mask>>3)&1);

function options(tile,size){
 const r=tile.r,c=tile.c;
 if(!Number.isInteger(r)||!Number.isInteger(c)||r<0||c<0||r>=size||c>=size)throw Error('PCB tile coordinates invalid');
 let mask=0;for(const word of tile.dirs.split(/,\s*/)){const bit=WORDS[word.trim()];if(!bit)throw Error('PCB trace direction invalid');mask|=bit;}
 if(!mask)throw Error('PCB tile has no trace');
 const seen=new Set(),result=[];
 for(let clicks=0;clicks<4;clicks++){
  if(!seen.has(mask)&&!(r===0&&mask&1)&&!(c===size-1&&mask&2)&&!(r===size-1&&mask&4)&&!(c===0&&mask&8))result.push({mask,clicks});
  seen.add(mask);mask=clockwise(mask);
 }
 if(!result.length)throw Error('PCB tile cannot respect insulated board edge');
 return result;
}
function neighbours(i,size){
 const r=Math.floor(i/size),c=i%size,out=[];
 if(r>0)out.push([i-size,1]);if(c<size-1)out.push([i+1,2]);
 if(r<size-1)out.push([i+size,4]);if(c>0)out.push([i-1,8]);
 return out;
}
function compatible(a,b,bit){return !!(a.mask&bit)===!!(b.mask&opposite(bit));}
function propagate(domains,size){
 let changed=true;
 while(changed){
  changed=false;
  for(let i=0;i<domains.length;i++)for(const [j,bit] of neighbours(i,size)){
   const keep=domains[i].filter(a=>domains[j].some(b=>compatible(a,b,bit)));
   if(!keep.length)return false;
   if(keep.length!==domains[i].length){domains[i]=keep;changed=true;}
  }
 }
 return true;
}
function canConnect(domains,size,possible){
 const source=domains.findIndex((_,i)=>possible.roles[i]==='controller');
 if(source<0)throw Error('PCB controller missing');
 const seen=new Set([source]),queue=[source];
 while(queue.length){const i=queue.shift();for(const [j,bit] of neighbours(i,size)){
  if(seen.has(j))continue;
  const linked=domains[i].some(a=>a.mask&bit)&&domains[j].some(b=>b.mask&opposite(bit));
  if(linked){seen.add(j);queue.push(j);}
 }}
 return seen.size===domains.length;
}
function solveBoard(tiles,size=6){
 if(!Array.isArray(tiles)||tiles.length!==size*size)throw Error('PCB must contain a complete square board');
 const ordered=Array(size*size),roles=Array(size*size);
 for(const tile of tiles){const i=tile.r*size+tile.c;if(ordered[i])throw Error('Duplicate PCB tile');ordered[i]=options(tile,size);roles[i]=tile.role;}
 if(ordered.some(domain=>!domain))throw Error('PCB tile missing');
 let nodes=0;
 function search(domains){
  if(++nodes>250000)throw Error('PCB search budget exhausted');
  if(!propagate(domains,size)||!canConnect(domains,size,{roles}))return null;
  let chosen=-1,best=5;
  for(let i=0;i<domains.length;i++)if(domains[i].length>1&&domains[i].length<best){chosen=i;best=domains[i].length;}
  if(chosen<0)return domains.map(domain=>domain[0]);
  for(const option of domains[chosen]){
   const next=domains.map(domain=>domain.slice());next[chosen]=[option];
   const result=search(next);if(result)return result;
  }
  return null;
 }
 const solution=search(ordered.map(domain=>domain.slice()));
 if(!solution)throw Error('No fully connected PCB layout found');
 return {rotations:solution.map((option,i)=>({r:Math.floor(i/size),c:i%size,clicks:option.clicks,mask:option.mask})),nodes};
}
module.exports={BITS,WORDS,clockwise,options,neighbours,compatible,solveBoard};

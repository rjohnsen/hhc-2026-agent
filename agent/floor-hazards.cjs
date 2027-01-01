'use strict';

function apply(scene){
 const pits=(scene.fixtures?.floor||[]).filter(f=>/\bfallpit\b/i.test(f.style||'')&&Number.isInteger(f.x)&&Number.isInteger(f.y));
 if(!pits.length)return {...scene,floorMask:null};
 const blocked=new Set(pits.map(f=>`${f.x},${f.y}`));let removed=0;
 const rows=scene.rows.map((row,ry)=>[...row].map((ch,rx)=>{
  if(ch===' ')return ch;
  const key=`${rx-scene.origin.x},${ry-scene.origin.y}`;
  if(!blocked.has(key))return ch;
  removed++;return ' ';
 }).join(''));
 const kept=rows.reduce((total,row)=>total+[...row].filter(ch=>ch!==' ').length,0);
 return {...scene,rows,floorMask:{source:'redux-floor-fixtures',removed,kept}};
}

module.exports={apply};

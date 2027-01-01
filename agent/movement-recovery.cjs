'use strict';
const {id}=require('./navigation.cjs');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Never send more movement while the current key state has not been released. */
async function releaseMovement(page){
 if(!page.keyboard?.up)return;
 for(const key of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'])await page.keyboard.up(key);
}
/** Observe a stationary player cell twice; treat an area change or unsafe focus as fatal. */
async function observeSettled(page,state,{area,attempts=8,interval=120,sleep=delay}={}){
 let previous=null,stable=0,last=null;
 for(let i=0;i<attempts;i++){
  const current=await state(page);last=current;
  if(current.area!==area)return {status:'area-changed',state:current};
  if(current.focusBlocked||current.rotation!==0||current.view!=='open')return {status:'unsafe',state:current};
  const at=id(current.player);stable=at===previous?stable+1:1;previous=at;
  if(stable>=2)return {status:'settled',state:current};
  if(i<attempts-1)await sleep(interval);
 }
 return {status:'unstable',state:last};
}
/** Bounds re-planning after an unexpected position, avoiding infinite walks. */
function driftDecision(actual,expected,{count=0,max=3}={}){
 if(actual===expected)return {status:'verified',count:0};
 if(count>=max)return {status:'exhausted',count};
 return {status:'replan',count:count+1};
}
module.exports={releaseMovement,observeSettled,driftDecision};

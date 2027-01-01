'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const {trusted,safeLocation,isMain}=require('./challenge-session.cjs');

const fileFor=root=>path.join(root,'world','active-tab-scope.json');

async function targetInfo(page){
 const session=await page.context().newCDPSession(page);
 try{const info=(await session.send('Target.getTargetInfo')).targetInfo;return {id:info.targetId,openerId:info.openerId||null};}
 finally{await session.detach();}
}
const targetId=async page=>(await targetInfo(page)).id;
async function inventory(context,identify=targetInfo){
 const result=[];
 for(const page of context.pages()){
  if(page.isClosed?.())continue;
  try{const info=await identify(page);result.push({page,id:typeof info==='string'?info:info.id,openerId:typeof info==='string'?null:info.openerId,url:page.url()});}
  catch(error){if(!page.isClosed?.())throw error;}
 }
 return result;
}
async function read(root){
 try{return JSON.parse(await fs.readFile(fileFor(root),'utf8'));}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
}
async function begin(context,root,{objectiveId=null,identify=targetInfo}={}){
 if(await read(root))throw Error('A tab scope is already active; clean it up before starting another objective');
 const before=await inventory(context,identify);
 const scope={version:1,objectiveId,startedAt:new Date().toISOString(),initialIds:before.map(item=>item.id),seenIds:[],focusedId:null};
 await fs.mkdir(path.dirname(fileFor(root)),{recursive:true});
 await fs.writeFile(fileFor(root),JSON.stringify(scope,null,2));
 return {status:'tab-scope-started',objectiveId,existingTabs:before.length};
}
async function focus(context,root,{identify=targetInfo}={}){
 const scope=await read(root);if(!scope)throw Error('No active tab scope');
 const initial=new Set(scope.initialIds);
 const all=await inventory(context,identify),byId=new Map(all.map(item=>[item.id,item]));
 const candidates=all.filter(item=>!initial.has(item.id)&&trusted(item.url)&&!isMain(item.url));
 const seen=new Set(scope.seenIds|| (scope.focusedId?[scope.focusedId]:[]));
 const unseen=candidates.filter(item=>!seen.has(item.id));
 const depth=async item=>{let count=0,current=item;
  while(count<8&&current.openerId){current=byId.get(current.openerId);if(!current)break;count++;}
  if(count||item.openerId)return count;
  let page=item.page;while(count<8&&typeof page.opener==='function'){page=await page.opener();if(!page)break;count++;}return count;
 };
 const rank=async items=>{const ranked=[];for(const item of items)ranked.push({item,depth:await depth(item)});ranked.sort((a,b)=>a.depth-b.depth);return ranked.at(-1)?.item;};
 const chosen=await rank(unseen)||await rank(candidates);
 if(!chosen)return {status:'no-new-challenge-tab',objectiveId:scope.objectiveId};
 if(scope.focusedId!==chosen.id)await chosen.page.bringToFront();
 scope.focusedId=chosen.id;scope.seenIds=[...seen,...unseen.map(item=>item.id)];
 await fs.writeFile(fileFor(root),JSON.stringify(scope,null,2));
 return {status:'challenge-tab-focused',objectiveId:scope.objectiveId,location:safeLocation(chosen.url),newChallengeTabs:candidates.length};
}
async function cleanup(context,root,{identify=targetInfo}={}){
 const scope=await read(root);if(!scope)throw Error('No active tab scope');
 const initial=new Set(scope.initialIds);
 const candidates=(await inventory(context,identify)).filter(item=>!initial.has(item.id)&&trusted(item.url)&&!isMain(item.url)).reverse();
 const closed=[];
 for(const item of candidates){await item.page.close();closed.push(safeLocation(item.url));}
 await fs.unlink(fileFor(root));
 return {status:'tab-scope-cleaned',objectiveId:scope.objectiveId,closedCount:closed.length,closed};
}
async function release(context,root,{identify=targetInfo}={}){
 const scope=await read(root);if(!scope)throw Error('No active tab scope');
 const active=await status(context,root,{identify});
 const archive=path.join(root,'runs','tab-scopes');
 await fs.mkdir(archive,{recursive:true});
 await fs.rename(fileFor(root),path.join(archive,`${Date.now()}-${scope.objectiveId||'unknown'}.json`));
 return {status:'tab-scope-released',objectiveId:scope.objectiveId,preservedChallengeTabs:active.newChallengeTabs.length};
}
async function status(context,root,{identify=targetInfo}={}){
 const scope=await read(root);if(!scope)return {status:'no-active-tab-scope'};
 const initial=new Set(scope.initialIds);
 const opened=(await inventory(context,identify)).filter(item=>!initial.has(item.id)&&trusted(item.url)&&!isMain(item.url));
 return {status:'tab-scope-active',objectiveId:scope.objectiveId,newChallengeTabs:opened.map(item=>safeLocation(item.url))};
}

module.exports={targetInfo,targetId,inventory,read,begin,focus,cleanup,release,status,fileFor};

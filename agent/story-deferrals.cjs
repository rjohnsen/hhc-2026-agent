'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {run,jsonResult,configure}=require('./story-kickoff.cjs');

function file(root){return path.join(root,'world','story-deferrals.json');}
function load(root){try{return JSON.parse(fs.readFileSync(file(root),'utf8'));}catch(error){if(error.code==='ENOENT')return {version:1,items:[]};throw error;}}
function defer(root,objectiveId,reason){
 if(!/^obj[A-Za-z0-9_-]+$/.test(objectiveId||'')||!['challenge-instance-unavailable','instance-unavailable','gate-launch-unavailable'].includes(reason))throw Error('Unsupported Story deferral');
 const current=load(root),items=current.items.filter(item=>item.objectiveId!==objectiveId);
 items.push({objectiveId,reason,at:new Date().toISOString()});
 fs.mkdirSync(path.dirname(file(root)),{recursive:true});
 fs.writeFileSync(file(root),JSON.stringify({version:1,items,history:current.history||[]},null,2));
 return {status:'story-objective-deferred',objectiveId,reason};
}
function clear(root,objectiveId){
 if(!/^obj[A-Za-z0-9_-]+$/.test(objectiveId||''))throw Error('Unsupported Story objective');
 const current=load(root),items=current.items.filter(item=>item.objectiveId!==objectiveId);
 fs.mkdirSync(path.dirname(file(root)),{recursive:true});
 fs.writeFileSync(file(root),JSON.stringify({version:1,items,history:[...(current.history||[]),...current.items.filter(item=>item.objectiveId===objectiveId)]},null,2));
 return {status:'story-deferral-cleared',objectiveId,remaining:items.length};
}
function retry(root){
 const current=load(root),objectiveIds=current.items.map(item=>item.objectiveId);
 fs.mkdirSync(path.dirname(file(root)),{recursive:true});
 fs.writeFileSync(file(root),JSON.stringify({version:1,items:[],history:[...(current.history||[]),...current.items]},null,2));
 return {status:'story-deferrals-ready-for-retry',objectiveIds};
}
function main(){
 const context=configure(jsonResult(run(['story','preflight'])));
 if(process.argv[2]==='add')console.log(JSON.stringify(defer(context.root,process.argv[3],process.argv[4]),null,2));
 else if(process.argv[2]==='clear')console.log(JSON.stringify(clear(context.root,process.argv[3]),null,2));
 else if(process.argv[2]==='retry')console.log(JSON.stringify(retry(context.root),null,2));
 else console.log(JSON.stringify(load(context.root),null,2));
}
if(require.main===module)try{main();}catch(error){console.error(error.message);process.exitCode=1;}
module.exports={file,load,defer,clear,retry};

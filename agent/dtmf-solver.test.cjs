'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {decodeDtmf,LOW,HIGH,browserAudio,submitStoryAnswer}=require('./dtmf-solver.cjs');
test('DTMF decoder derives digits from generated dual-tone samples',()=>{const rate=8000,parts=[],digits=[[1,0],[0,0],[1,2],[1,2],[0,1],[2,1],[2,2],[3,1]];for(const [row,col] of digits){for(let i=0;i<rate*.18;i++)parts.push(.25*Math.sin(2*Math.PI*LOW[row]*i/rate)+.25*Math.sin(2*Math.PI*HIGH[col]*i/rate));for(let i=0;i<rate*.12;i++)parts.push(0);}const result=decodeDtmf(Float64Array.from(parts),rate,{minLiftDb:5});assert.equal(result.sequence,'41662890');assert.equal(result.events.length,8);});
test('DTMF audio uses the borrowed Chrome connection and closes its stream',async()=>{
 const commands=[],session={send:async(name,args)=>{commands.push(name);
  if(name==='Page.getFrameTree')return {frameTree:{frame:{id:'frame'}}};
  if(name==='Network.loadNetworkResource')return {resource:{success:true,httpStatusCode:200,stream:'audio'}};
  if(name==='IO.read')return {data:Buffer.from('RIFF').toString('base64'),base64Encoded:true,eof:true};
  return {};
 },detach:async()=>commands.push('detach')};
 const page={context:()=>({newCDPSession:async()=>session})};
 assert.equal((await browserAudio(page)).toString(),'RIFF');
 assert.deepEqual(commands,['Page.getFrameTree','Network.loadNetworkResource','IO.read','IO.close','detach']);
});
test('DTMF preserves an accepted badge result when the return to the game is slow',async()=>{
 const selected={waitFor:async()=>{},count:async()=>1,evaluate:async()=>false,
  locator:()=>({count:async()=>1,fill:async()=>{}}),getByRole:()=>({count:async()=>1,click:async()=>{}})};
 const page={goto:async()=>{},evaluate:async()=>true,waitForTimeout:async()=>{},locator:selector=>{
  if(selector==='.badge-item.selected.objective')return selected;
  if(selector==='.badge-item.selected.objective.completed')return {waitFor:async()=>{}};
  if(selector==='.badge a[href="/"]')return {filter:()=>({count:async()=>1,click:async()=>{}})};
  if(selector==='.ent.player.me[data-location]')return {waitFor:async()=>{throw Error('game still loading');}};
  throw Error(`Unexpected selector: ${selector}`);
 }};
 assert.deepEqual(await submitStoryAnswer(page,'12345678'),{status:'accepted',priorCompleted:false});
});

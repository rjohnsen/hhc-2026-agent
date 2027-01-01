'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {placement,focusGame}=require('./story-visible.cjs');

test('Story window placement fits the primary work area',()=>{
 assert.deepEqual(placement({left:0,top:0,width:1920,height:1200}),
  {left:20,top:20,width:1260,height:1030});
 assert.deepEqual(placement({left:1920,top:0,width:800,height:600}),
  {left:1940,top:20,width:760,height:560});
});

test('visible Story focus reuses the borrowed game page',async()=>{
 const actions=[];
 const client={send:async(name,args)=>{actions.push([name,args]);return name==='Browser.getWindowForTarget'?{windowId:7}:{};},
  detach:async()=>actions.push(['detach'])};
 const page={context:()=>({newCDPSession:async()=>client}),bringToFront:async()=>actions.push(['front']),
  evaluate:async()=>true};
 const result=await focusGame({connect:async()=>({mainPage:()=>page}),display:{left:0,top:0,width:1920,height:1200}});
 assert.equal(result.status,'game-window-visible');
 assert.deepEqual(actions.map(item=>item[0]),['Browser.getWindowForTarget','Browser.setWindowBounds','front','detach']);
 assert.equal(actions[1][1].windowId,7);
});

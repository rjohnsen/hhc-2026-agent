'use strict';

// Put the borrowed game window on the primary display before unattended play.
// This never creates a tab, profile or browser and never closes one.
const {spawnSync}=require('node:child_process');
const {attach}=require('./browser-session.cjs');

function primaryDisplay(){
 if(process.platform!=='win32')return null;
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  'Add-Type -AssemblyName System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; "{0},{1},{2},{3}" -f $b.X,$b.Y,$b.Width,$b.Height'],
  {encoding:'utf8',windowsHide:true,timeout:5000});
 if(result.error||result.status!==0)throw Error('Could not read the primary display bounds');
 const parts=result.stdout.trim().split(',').map(Number);
 if(parts.length!==4||parts.some(value=>!Number.isInteger(value))||parts[2]<640||parts[3]<480)
  throw Error('Primary display bounds are invalid');
 return {left:parts[0],top:parts[1],width:parts[2],height:parts[3]};
}

function placement(display){
 if(!display)return null;
 const margin=20;
 return {left:display.left+margin,top:display.top+margin,
  width:Math.min(1260,display.width-margin*2),height:Math.min(1030,display.height-margin*2)};
}

async function focusGame({connect=attach,display=primaryDisplay()}={}){
 const session=await connect(),page=session.mainPage();
 const client=await page.context().newCDPSession(page);
 try{
  const window=await client.send('Browser.getWindowForTarget');
  if(!Number.isInteger(window.windowId))throw Error('Game window is unavailable');
  const bounds=placement(display);
  await client.send('Browser.setWindowBounds',{windowId:window.windowId,
   bounds:{...(bounds||{}),windowState:'normal'}});
  await page.bringToFront();
  const visible=await page.evaluate(()=>document.visibilityState==='visible');
  if(!visible)throw Error('Game tab did not become visible');
  return {status:'game-window-visible',display:display?'primary':'current',bounds};
 }finally{await client.detach();}
}

if(require.main===module)focusGame().then(result=>{
 console.log(JSON.stringify(result,null,2));process.exit(0);
},error=>{
 console.error(`Story visibility blocked: ${error.message}`);process.exit(1);
});
module.exports={primaryDisplay,placement,focusGame};

'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const printer=require('./printer-solver.cjs');
const {collectCapture,parseGcode}=require('./printer-forensics.cjs');

const sha256=value=>createHash('sha256').update(value).digest('hex');

function referenceReadings(markdown){
 const credentials=[...String(markdown).matchAll(/Username:\s*([^\r\n]+)\r?\nPassword:\s*([^\r\n]+)/g)];
 const mfa=[...String(markdown).matchAll(/MFA code:\s*([0-9]{3,6}-[0-9]{3,6})/g)];
 if(!credentials.length||mfa.length!==1)throw Error('Printer writeup readings are unavailable or ambiguous');
 const clean=value=>value.trim().replace(/^`|`$/g,'');
 const maintenanceUsername=clean(credentials[0][1]),maintenancePassword=clean(credentials[0][2]);
 if(maintenanceUsername!=='maintenance')throw Error('Unexpected maintenance account in printer writeup');
 return {maintenanceUsername,maintenancePassword,mfaCode:mfa[0][1]};
}

async function fetchJson(page,url){
 const result=await page.evaluate(async url=>{
  const response=await fetch(url,{credentials:'include'});
  return {status:response.status,body:await response.json().catch(()=>null)};
 },url);
 if(result.status!==200||!result.body)throw Error('Printer evidence API unavailable');
 return result.body;
}

async function prepare(game,root,{articlesRoot=process.env.HHC_WRITEUPS_ROOT||path.resolve(__dirname,'..','..','hhc-2026-private','content','articles')}={}){
 const articleFile=path.join(articlesRoot,'3d-printer','index.md');
 const markdown=fs.readFileSync(articleFile,'utf8');
 const readings=referenceReadings(markdown);
 const pages=game.context().pages().filter(page=>{try{return new URL(page.url()).origin===printer.PRINTER_ORIGIN;}catch{return false;}});
 if(pages.length!==1)throw Error('Expected one freshly opened HomeForge tab');
 const page=pages[0];
 printer.parseDevicelist(await fetchJson(page,'/api/devicelist'));
 const feed=printer.parseFeedMetadata(await fetchJson(page,'/api/feed/Maintenance'));
 const frame=await printer.captureVideoFrame(page,feed,4.2);
 const videoFrameSha256=sha256(Buffer.from(frame.dataUrl.split(',')[1]||'','base64'));
 const maintenance=await printer.submitForm(page,'/maintenance',{
  username:readings.maintenanceUsername,password:readings.maintenancePassword
 });
 if(maintenance.status!==200||!/Maintenance Center/i.test(maintenance.text))throw Error('Writeup maintenance reading was rejected by live HomeForge');
 const capture=await collectCapture(page);
 if(capture.packets<=1000||capture.gcode.length<1000)throw Error('Live printer capture was incomplete');
 const segments=parseGcode(capture.gcode);
 const layers=[...new Set(segments.map(item=>item.z))].sort((a,b)=>a-b);
 if(!layers.length)throw Error('Live printer extrusion was unavailable');
 const rendered=await printer.renderGcodeLayer(page,segments,layers.at(-1));
 const renderedLayerSha256=sha256(Buffer.from(rendered.dataUrl.split(',')[1]||'','base64'));
 const evidence=printer.validateVisualEvidence({...readings,videoTime:4.2,videoFrameSha256,renderedLayerSha256});
 const file=path.join(root,'runs','printer-reference-evidence.json');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,JSON.stringify(evidence),{mode:0o600});
 return {status:'reference-evidence-prepared',file,source:'private writeup readings checked against live video, capture and render',
  sourceWriteupSha256:sha256(markdown),videoFrameSha256,renderedLayerSha256,packetCount:capture.packets,segmentCount:segments.length};
}

module.exports={referenceReadings,prepare};

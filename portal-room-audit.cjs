#!/usr/bin/env node
'use strict';
// Passive CDP observer. No WebSocket frames are sent by this program.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const cryptoHash=s=>crypto.createHash('sha256').update(String(s)).digest('hex').slice(0,12);
function varint(b,i){let n=0,m=1;for(let j=0;j<10&&i<b.length;j++){const x=b[i++];n+=(x&127)*m;if(!(x&128))return [n,i];m*=128;}throw Error('bad varint');}
function fields(b){let i=0,a=[];while(i<b.length){let t;[t,i]=varint(b,i);const n=Math.floor(t/8),w=t&7;if(!n)throw Error('zero field');let v;if(w===0)[v,i]=varint(b,i);else if(w===2){let l;[l,i]=varint(b,i);if(l<0||i+l>b.length)throw Error('bad length');v=b.subarray(i,i+l);i+=l;}else if(w===5){if(i+4>b.length)throw Error('short float');v=b.readFloatLE(i);i+=4;}else if(w===1){if(i+8>b.length)throw Error('short fixed64');v=b.subarray(i,i+8);i+=8;}else throw Error('unknown wire '+w);a.push({n,w,v});if(a.length>1000)throw Error('too many fields');}return a;}
const get=(a,n)=>a.find(x=>x.n===n)?.v;
const str=x=>Buffer.isBuffer(x)?x.toString('utf8'):'';
function decode(b){const p=fields(b).find(x=>x.w===2);if(!p)return null;const f=fields(p.v);switch(p.n){
case 1:return {type:'hello',version:str(get(f,2))||null};
case 2:return {type:'create_room',payloadBytes:p.v.length};
case 3:return {type:'room_created',roomCodeHash:cryptoHash(str(get(f,1))),playerIdHash:cryptoHash(str(get(f,2)))};
case 4:return {type:'join_room',roomCodeHash:cryptoHash(str(get(f,1)))};
case 5:return {type:'room_joined',roomCodeHash:cryptoHash(str(get(f,1)))};
case 10:return {type:'server_message',isError:!!get(f,2),message:str(get(f,1)).slice(0,160)};
case 12:{if(str(get(f,3))!=='__level_state__')return null;let payload;try{payload=JSON.parse(str(get(f,10)));}catch{return {type:'level_state',parseError:true};}return {type:'level_state',levelIndex:payload.level_index,levelCount:payload.level_count,levelName:typeof payload.level_name==='string'?payload.level_name:null,hasExitSeal:!!payload.seal,hasProgressToken:!!payload.progress_token,tokenHash:cryptoHash(str(get(f,2))),tokenPrefixFormat:/^\d+:\d+$/.test(str(get(f,2)))};}
case 17:return {type:'level_complete_result',accepted:!!get(f,1),levelIndex:get(f,2),nextLevelIndex:get(f,3),finalComplete:!!get(f,4),progressTokenIssued:str(get(f,5)).startsWith('progress_token:')};
default:return null;}}
function fromFrame(frame){return frame.opcode===2?Buffer.from(frame.payloadData,'base64'):frame.opcode===1?Buffer.from(frame.payloadData,'utf8'):null;}
function parseArgs(argv){const idx=argv.indexOf('--seconds');const val=idx<0?90:Number(argv[idx+1]);if(!Number.isInteger(val)||val<10||val>600)throw Error('--seconds must be 10..600');return {seconds:val};}
async function main(argv=process.argv.slice(2)){
 const {seconds}=parseArgs(argv);const {chromium}=require('playwright-core');const browser=await chromium.connectOverCDP('http://127.0.0.1:9222');
 const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('https://portal.2026.holidayhackchallenge.com/'));
 if(!page)throw Error('Holiday Portal tab not found in CDP browser');
 const cdp=await page.context().newCDPSession(page);await cdp.send('Network.enable');
 const events=[],stats={frames:0,decoded:0,errors:0};
 for(const [name,direction] of [['Network.webSocketFrameSent','sent'],['Network.webSocketFrameReceived','received']])cdp.on(name,e=>{stats.frames++;try{const b=fromFrame(e.response);if(!b)return;const x=decode(b);if(!x)return;const record={at:new Date().toISOString(),direction,...x};events.push(record);stats.decoded++;console.log(JSON.stringify(record));}catch(err){stats.errors++;}});
 console.log('PASSIVE room protocol audit: no packets sent by this tool.');
 console.log('During capture: return to lobby, create a NEW PRIVATE room, then optionally Reset Level.');
 console.log('Observe '+seconds+' seconds. Room codes and player IDs are hashed; progress tokens and page URLs are not saved.');
 await new Promise(r=>setTimeout(r,seconds*1000));
 const out=path.resolve('runs/portal-room-audit/'+new Date().toISOString().replace(/[:.]/g,'-'));
 fs.mkdirSync(out,{recursive:true});const file=path.join(out,'room-audit.json');
 fs.writeFileSync(file,JSON.stringify({generatedAt:new Date().toISOString(),seconds,stats,events},null,2));
 await cdp.detach();console.log('Saved: '+file);console.log('Summary: '+JSON.stringify({stats,roomCreates:events.filter(x=>x.type==='create_room').length,levelAnnouncements:events.filter(x=>x.type==='level_state').length}));
}
if(require.main===module)main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
module.exports={fields,decode,parseArgs};

'use strict';
const {createHash}=require('node:crypto');
function fingerprint(text){return createHash('sha256').update(text.normalize('NFC').replace(/\s+/gu,' ').trim()).digest('hex');}
function bounded(value,fallback,max){if(value===undefined)return fallback;const n=Number(value);if(!Number.isInteger(n)||n<1||n>max)throw Error(`Invalid dialogue limit: ${value}`);return n;}
// Each read must follow a real interaction (except an explicitly supplied initial dialog).
// Persist partial progress, even when the interaction fails.
async function collect({read,advance,record,checkpoint=async()=>{},log=()=>{},initial=false,maxInteractions=20,repeatLimit=3}){
 const report={started:new Date().toISOString(),interactions:0,observations:0,unique:[],sequence:[],consecutiveRepeats:0,status:'running',stopReason:null};
 const seen=new Set();
 try{
  while(report.interactions<maxInteractions){
   if(!(initial&&report.observations===0)){report.interactions++;await advance();}
   const d=await read();if(!d.text?.trim()||d.text.trim()==='...')throw Error('Empty or pending dialogue');
   const hash=fingerprint(d.text),fresh=!seen.has(hash);
   report.observations++;report.sequence.push({hash,timestamp:new Date().toISOString(),fresh});
   log(fresh?`New dialogue (${seen.size+1}): ${d.text}`:`Repeated dialogue (${report.consecutiveRepeats+1}/${repeatLimit})`);
   if(fresh){seen.add(hash);report.consecutiveRepeats=0;report.unique.push(await record(d,hash));}
   else report.consecutiveRepeats++;
   if(report.consecutiveRepeats>=repeatLimit){report.status='repetition-detected';report.stopReason='consecutive-known-dialogues';break;}
   await checkpoint(report);
  }
  if(report.status==='running'){report.status='incomplete';report.stopReason='interaction-limit';}
 }catch(e){report.status=e.code==='NO_RESPONSE'?(report.observations?'partial':'no_response'):'blocked';report.stopReason=e.code==='NO_RESPONSE'?'no-response':'error';report.error=e.message;log(`${report.status}: ${e.message}`);}
 finally{report.finished=new Date().toISOString();await checkpoint(report);}
 return report;
}
module.exports={collect,fingerprint,bounded};

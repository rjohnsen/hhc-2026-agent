'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {api,onboardingAnswers,decodedC2,investigationAnswers}=require('./cold-trail-solver.cjs');

test('read-only Cold Trail API retries a transient unavailable response',async()=>{
 const replies=[{http:503,data:null},{http:200,data:{data:[]}}];
 const page={evaluate:async()=>replies.shift()};
 assert.equal((await api(page,'/api/challenge/objectives')).http,200);
});

test('Cold Trail API does not retry a failed mutation',async()=>{
 let calls=0;const page={evaluate:async()=>{calls++;return {http:503,data:null};}};
 assert.equal((await api(page,'/api/challenge/submit',{method:'POST',body:{}})).http,503);
 assert.equal(calls,1);
});

test('onboarding extracts two answers and requires alert-specific corroboration',()=>{
 const evidence={devices:{data:[{deviceName:'np-dc-01',privateIp:'10.10.2.10'}]},alerts:{data:[
  {title:'Suspicious PowerShell command line',description:'Invoke-WinterPatch.ps1 run by pminstix'},
  {title:'Use of PsExec',mitreTechniques:['T1021.002']},
  {title:'Connection to a low-reputation domain',description:'104.18.32.77'}
 ]},incident:{id:'1',displayName:'Daily triage',summary:'104.18.32.77'}};
 const answers=onboardingAnswers(evidence);
 assert.equal(answers.get(2),'10.10.2.10');
 assert.equal(answers.get(4),'Invoke-WinterPatch.ps1');
 assert.throws(()=>onboardingAnswers({...evidence,alerts:{data:evidence.alerts.data.slice(0,2)}}),/ambiguous/);
});

test('incident answer set requires decoded PowerShell host and separate exfiltration IP',()=>{
 const host='frostlink-cdn.planetfrost.icu';
 const inner=Buffer.from(host).toString('base64');
 const outer=Buffer.from(`$h='${inner}'`,'utf16le').toString('base64');
 const inc101={id:'101',activities:[`powershell -EncodedCommand ${outer}`,'wopenslae','WebView2Host.exe']};
 const inc102={id:'102',activities:['Domain Admins','adm-evergreen','krbtgt','svc-telemetry','np-research-01','185.143.223.47']};
 const alerts={data:[{description:'185.143.223.47'}]};
 assert.equal(decodedC2(inc101),host);
 assert.equal(investigationAnswers({inc101,inc102,alerts}).answers.get(10),host);
 assert.throws(()=>investigationAnswers({inc101,inc102,alerts:{data:[]}}),/Exfiltration address/);
});

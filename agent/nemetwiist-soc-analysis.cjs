'use strict';

// Read-only analysis of the six frozen Security Desk files. The CVE mapping
// is reference-assisted by the attributed NemesIIS research; the other values
// are derived from the downloaded capture and cross-checked across files.
const fs=require('node:fs');
const path=require('node:path');

const REQUIRED=['edge-access.log.txt','case-notes.txt','process-creation.csv','aspnet-temp-files.txt','web.config.txt','host-summary.txt'];
function parseEdge(line){
 const m=line.match(/^(\d{1,3}(?:\.\d{1,3}){3}) - - \[([^\]]+)\] "([A-Z]+) (\S+) HTTP\/1\.[01]" (\d{3}) (\d+) /);
 if(!m)return null;
 return {ip:m[1],time:m[2],method:m[3],url:m[4],status:Number(m[5]),bytes:Number(m[6])};
}
function utcTime(value){
 const m=value.match(/^(\d{2})\/Dec\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) \+0000$/);
 if(!m)throw Error('Edge timestamp format unexpected');
 return Date.UTC(Number(m[2]),11,Number(m[1]),Number(m[3]),Number(m[4]),Number(m[5]));
}
function analyseFiles(files){
 for(const name of REQUIRED)if(typeof files[name]!=='string'||!files[name].length)throw Error(`Missing case evidence: ${name}`);
 const edge=files['edge-access.log.txt'].split(/\r?\n/).map(parseEdge).filter(Boolean);
 const exfil=edge.filter(row=>row.status===200&&row.bytes>100000&&row.url.startsWith('/(X(A))/'));
 if(exfil.length!==1)throw Error('Large NemesIIS response is not unique');
 const main=exfil[0],decoded=decodeURIComponent(main.url);
 const markerCount=edge.filter(row=>row.url.startsWith('/(X(A))/')&&/NEMESIIS|NEMESIS/i.test(decodeURIComponent(row.url))).length;
 if(markerCount<1||!/IO\.Directory\.GetFiles/i.test(decoded)||!/ChrW\(42\),1\)/i.test(decoded)||!/WriteFile\(/i.test(decoded))throw Error('Exploit response lacks archive-read code markers');
 const dotted=decoded.match(/C:\.ProgramData\.TwIISt/i)?.[0];
 if(!dotted||!/Replace\(/i.test(decoded)||!/ChrW\(92\)/i.test(decoded))throw Error('Archive directory expression not verified');
 const directory=dotted.replaceAll('.', '\\');
 const config=files['web.config.txt'],host=files['host-summary.txt'],notes=files['case-notes.txt'];
 const runtime=config.match(/<httpRuntime\b([^>]*)\/>/i)?.[1];
 if(!runtime||/targetFramework\s*=/.test(runtime)||!/maxRequestLength/.test(runtime)||!/defaultLanguage="vb"/.test(config))throw Error('Legacy ASP.NET configuration not verified');
 if(!/Windows Server 2022/.test(host)||!/System\.Web|4\.8\.9344/.test(host)||!/4\.6\.2-or-later/.test(notes))throw Error('NemesIIS host and analyst context not corroborated');
 const stamp=utcTime(main.time);
 const compiled=files['process-creation.csv'].split(/\r?\n/).map(line=>{
  const m=line.match(/^(2026-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}),1,.*\\vbc\.exe.*?\\([a-z0-9]{8})\.cmdline/i);
  return m?{time:Date.parse(m[1].replace(' ','T')+'Z'),stem:m[2],line}:null;
 }).filter(Boolean).filter(row=>stamp-row.time>=0&&stamp-row.time<=5000&&/\\w3wp\.exe/i.test(row.line));
 if(compiled.length!==1)throw Error('Nearest IIS VB compilation is not unique');
 const assembly=`App_Web_${compiled[0].stem}.dll`;
 const listing=files['aspnet-temp-files.txt'];
 if(!listing.includes(assembly))throw Error('Compiled assembly absent from ASP.NET listing');
 const localTime=new Date(compiled[0].time-9*3600*1000),month=localTime.getUTCMonth()+1,day=localTime.getUTCDate();
 const localLine=listing.split(/\r?\n/).find(line=>line.includes(assembly));
 if(!localLine||!localLine.includes(`${month}/${day}/${localTime.getUTCFullYear()}`))throw Error('Assembly local date does not match UTC-09 host time');
 return {answers:{q1:main.ip,q2:'CVE-2026-142748',q3:directory,q4:assembly,q5:'targetFramework'},
  evidence:{edgeRows:edge.length,largeExploitResponses:exfil.length,largeResponseBytes:main.bytes,compilerMatch:true,assemblyMatch:true,legacyRuntime:true,referenceAssistedCve:true}};
}
function analyseDirectory(dir){return analyseFiles(Object.fromEntries(REQUIRED.map(name=>[name,fs.readFileSync(path.join(dir,name),'utf8')])));}
if(require.main===module){
 const dir=process.argv[2];if(!dir)throw Error('Usage: nemetwiist-soc-analysis.cjs <evidence-dir> --summary');
 const result=analyseDirectory(dir);
 if(process.argv.includes('--summary'))console.log(JSON.stringify(result.evidence));
 else console.log(JSON.stringify(result,null,2));
}
module.exports={REQUIRED,parseEdge,utcTime,analyseFiles,analyseDirectory};

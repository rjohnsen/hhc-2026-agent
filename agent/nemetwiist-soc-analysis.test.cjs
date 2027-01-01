'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseEdge,analyseFiles}=require('./nemetwiist-soc-analysis.cjs');

test('Security Desk correlates one large exploit response with its VB assembly',()=>{
 const marker='/(X(A))/NEMESIIS-R';
 const read='/(X(A))/:Shared%20Sub%20New%E2%80%A8IO.Directory.GetFiles(Replace(%E2%80%9CC:.ProgramData.TwIISt%E2%80%9D,%E2%80%9C.%E2%80%9D,ChrW(92)),ChrW(42),1):r.WriteFile(f)';
 const row=(path,bytes,time='03:41:55')=>`203.0.113.77 - - [12/Dec/2026:${time} +0000] "GET ${path} HTTP/1.1" 200 ${bytes} "-" "test"`;
 const files={
  'edge-access.log.txt':[row(marker,25,'03:41:09'),row(read,163382)].join('\n'),
  'case-notes.txt':'opt the site in to 4.6.2-or-later runtime behaviour',
  'process-creation.csv':'2026-12-12 03:41:53.993,1,TWIIST-WEB01,IIS APPPOOL\\DefaultAppPool,9008,C:\\Windows\\vbc.exe,C:\\Temp\\fch36zk3.cmdline,4812,C:\\Windows\\w3wp.exe',
  'aspnet-temp-files.txt':'12/11/2026 6:41:54 PM    6144 App_Web_fch36zk3.dll',
  'web.config.txt':'<httpRuntime maxRequestLength="8192" /><compilation defaultLanguage="vb" debug="false" />',
  'host-summary.txt':'Microsoft Windows Server 2022\nSystem.Web.dll 4.8.9344.0\nTime Zone: (UTC-09:00) Alaska'
 };
 const result=analyseFiles(files);
 assert.deepEqual(result.answers,{q1:'203.0.113.77',q2:'CVE-2026-142748',q3:'C:\\ProgramData\\TwIISt',q4:'App_Web_fch36zk3.dll',q5:'targetFramework'});
 assert.equal(result.evidence.assemblyMatch,true);
 assert.equal(parseEdge(row('/ok',10)).bytes,10);
});

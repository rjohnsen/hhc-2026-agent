'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const os=require('node:os');
const {buildContainer}=require('./router-firmware.cjs');
const {linuxPath,HOST,resumeRouterPortal,currentFirmware}=require('./router-solver.cjs');

test('Router instance scope accepts only challenge hosts',()=>{
 assert.equal(HOST.test('router-example.gx.holidayhackchallenge.com'),true);
 assert.equal(HOST.test('router-example.gx.holidayhackchallenge.com.evil.invalid'),false);
});
test('Router Linux path stays on a local Windows drive',()=>{
 if(process.platform!=='win32')return;
 const local=path.resolve('runs','players','example','artifacts','router.bin');
 assert.match(linuxPath(local),/^\/mnt\/[a-z]\/.*\/runs\/players\/example\/artifacts\/router\.bin$/);
 assert.throws(()=>linuxPath('\\\\server\\share\\router.bin'),/local Windows drive/);
});
test('Router retry returns from the firmware extraction page',async()=>{
 let url='https://router-example.gx.holidayhackchallenge.com/extract';
 const page={url:()=>url,getByRole:()=>({count:async()=>1,click:async()=>{url='https://router-example.gx.holidayhackchallenge.com/';}})};
 await resumeRouterPortal(page);
 assert.equal(new URL(url).pathname,'/');
});
test('Router retry reuses only valid firmware downloaded in the current tab scope',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-router-test-'));
 const file=path.join(directory,'router.bin');
 try{
  const startedAt=new Date(Date.now()-1000).toISOString();
  await fs.writeFile(file,buildContainer(Buffer.from('hsqs-test-payload')));
  assert.equal((await currentFirmware(file,{objectiveId:'objRouter',startedAt})).length,17);
  assert.equal(await currentFirmware(file,{objectiveId:'objRouter',startedAt:new Date(Date.now()+1000).toISOString()}),null);
  assert.equal(await currentFirmware(file,{objectiveId:'objOther',startedAt}),null);
  await fs.writeFile(file,Buffer.from('invalid'));
  await assert.rejects(currentFirmware(file,{objectiveId:'objRouter',startedAt}),/firmware container/);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});

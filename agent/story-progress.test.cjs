'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {recentEvents}=require('./story-progress.cjs');

test('Story progress reports counts without question or answer text',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hhc-progress-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'runs','players','sample','events.jsonl');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,[
  JSON.stringify({type:'whetstone_prompt',question:'private question'}),
  JSON.stringify({type:'whetstone_reveal',answer:'private answer'})
 ].join('\n'));
 const result=recentEvents(root,Date.now());
 assert.equal(result.questionCount,1);
 assert.equal(result.revealedCount,1);
 assert.equal(result.objectiveId,'objWhetstone');
 assert.equal(JSON.stringify(result).includes('private'),false);
 const quiet=recentEvents(root,Date.now()+46000);
 assert.equal(quiet.status,'no-event-in-last-45-seconds');
 assert.equal(quiet.windowSeconds,45);
});

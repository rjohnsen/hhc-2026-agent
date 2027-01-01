'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
const {analyze,dossier}=require('./portal-cheat-analysis.cjs');
test('extracts source documented mismatch rather than inventing address',()=>{
 const s='const GHOST_MIN: float = 0.0\nconst GHOST_MAX: float = 0.35\nconst GHOST_PHASE_THRESHOLD: float = 0.72\nvar should_phase: = ghost_value > GHOST_PHASE_THRESHOLD\n`ghost`';
 const r=analyze(s);assert.equal(r.consoleRange.max,0.35);assert.equal(r.phaseThreshold,0.72);assert.equal(r.validationGap.present,true);assert.equal(r.sourceType,'prior-writeup-not-fresh-recovery');
});
test('missing evidence cannot assert validation gap',()=>assert.equal(analyze('ghost ghost').validationGap.present,false));
test('dossier persists provenance and never downloads runtime',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'hhc-portal-'));
 try{const dir=path.join(root,'knowledge','writeups','articles','holiday-portal');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'index.md'),'const GHOST_MAX: float = 0.35\nconst GHOST_PHASE_THRESHOLD: float = 0.72\nghost_value > GHOST_PHASE_THRESHOLD');const r=await dossier(root);assert.equal(r.status,'analysis-ready');assert.ok(r.referenceSha256);assert.equal((await fs.readFile(r.output,'utf8')).includes('validationGap'),true);}finally{await fs.rm(root,{recursive:true,force:true});}
});

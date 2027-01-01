'use strict';
// Read-only, provenance-preserving portal reverse-engineering dossier.
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const knownPaths=[
 'knowledge/writeups/articles/holiday-portal/index.md',
 'articles/holiday-portal/index.md',
 'articles/holiday-portal/holiday-portal/index.md'
];
function externalReference(root){
 const paths=[];
 if(process.env.HHC_WRITEUPS_ROOT)paths.push(path.join(process.env.HHC_WRITEUPS_ROOT,'holiday-portal','index.md'));
 for(let current=path.resolve(root);;current=path.dirname(current)){
  paths.push(path.join(current,'hhc-2026-private','content','articles','holiday-portal','index.md'));
  if(path.dirname(current)===current)break;
 }
 return paths;
}
async function readReference(root){
 const paths=[...externalReference(root),...knownPaths];
 for(const candidate of paths){try{const source=await fs.readFile(path.resolve(root,candidate),'utf8');if(source.includes('GHOST_PHASE_THRESHOLD'))return {source,candidate};}catch(e){if(e.code!=='ENOENT')throw e;}}
 return null;
}
const extract=(source,re)=>{const m=source.match(re);return m?Number(m[1]):null;};
function analyze(source){
 const max=extract(source,/const GHOST_MAX:\s*float\s*=\s*([\d.]+)/);
 const min=extract(source,/const GHOST_MIN:\s*float\s*=\s*([\d.]+)/);
 const threshold=extract(source,/const GHOST_PHASE_THRESHOLD:\s*float\s*=\s*([\d.]+)/);
 const hasLogic=/ghost_value\s*>\s*GHOST_PHASE_THRESHOLD/.test(source);
 const consoleCommands=['speed','jump','ghost','fly','toggle_char'].filter(cmd=>source.includes('`'+cmd+'`'));
 const discrepancy=Number.isFinite(max)&&Number.isFinite(threshold)&&hasLogic&&max<threshold;
 return {sourceType:'prior-writeup-not-fresh-recovery',consoleCommands,consoleRange:{min,max},phaseThreshold:threshold,phaseCondition:hasLogic?'ghost_value > GHOST_PHASE_THRESHOLD':null,validationGap:discrepancy?{present:true,description:'Console input caps ghost_value below threshold enforced by player controller; local memory state may bypass console validation'}:{present:false},
  memoryCorrelation:{valueType:'float64',referenceScanValues:[0.25,0.125,0.3125],historicalTestValue:0.8,provenance:'prior-writeup',caveat:'Offsets are session-specific and must be reverified after every level transition'},
  possibleTechniques:[
   {id:'developer-console',priority:1,access:'in-game UI',evidence:'writeup',next:'Use help and ghost to verify console is available; record response, no mutation'},
   {id:'runtime-value-correlation',priority:2,access:'browser process memory',evidence:'writeup',next:'Correlate ghost_value at multiple allowed console settings using a local debugger; verify candidates before changing memory'},
   {id:'phase-threshold',priority:3,access:'WASM runtime',evidence:'writeup',next:'If verified and user-authorized, compare phase/collision behavior after a single reversible state change; memory addresses may change between levels'}
  ],
  warnings:['Reference-assisted hypothesis, not newly discovered exploit','Do not infer success from canvas changes or a guessed memory address','Reacquire memory address after each level transition','Verify objPortal_completed and Alabaster closing dialogue before recording completion']};
}
async function dossier(root){
 const ref=await readReference(root);
 if(!ref)return {status:'reference-not-found',searched:knownPaths};
 const result={status:'analysis-ready',createdAt:new Date().toISOString(),referencePath:ref.candidate,referenceSha256:hash(ref.source),...analyze(ref.source)};
 const dir=path.join(root,'runs','portal-cheat-analysis');await fs.mkdir(dir,{recursive:true});
 const output=path.join(dir,'latest.json');await fs.writeFile(output,JSON.stringify(result,null,2));
 return {...result,output};
}
module.exports={analyze,dossier,readReference};

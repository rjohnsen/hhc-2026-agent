'use strict';
const fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {registry}=require('./challenge-registry.cjs');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const root=path.resolve(__dirname,'..');
function findSourceRoot(){
 if(process.env.HHC_WRITEUPS_ROOT)return path.resolve(process.env.HHC_WRITEUPS_ROOT);
 for(let current=root;;current=path.dirname(current)){
  const candidate=path.join(current,'hhc-2026-private','content','articles');
  if(fsSync.existsSync(candidate))return candidate;
  if(path.dirname(current)===current)break;
 }
 throw Error('Writeups not found; set HHC_WRITEUPS_ROOT to the report repository content/articles directory');
}
const sourceRoot=findSourceRoot();
function sections(md){const result={};let current='frontmatter';for(const line of md.split(/\r?\n/)){const h=/^(#{2,3})\s+(.+)$/.exec(line);if(h)current=h[2].trim();(result[current]??=[]).push(line);}return Object.fromEntries(Object.entries(result).map(([k,v])=>[k,v.join('\n').trim()]));}
function imageReferences(md){return [...md.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)].map(m=>({alt:m[1],path:m[2]}));}
async function article(slug,base=sourceRoot){if(!registry.some(e=>e.slug===slug)&&!['end-game','introduction'].includes(slug))throw Error('Unknown knowledge slug');const file=path.join(base,slug,'index.md');const raw=await fs.readFile(file,'utf8');const markdown=raw.replace(/^\uFEFF/,'');return {slug,file,sha256:sha(raw),markdown,sections:sections(markdown),images:imageReferences(markdown)};}
async function index(base=sourceRoot){const records=[];for(const entry of registry){const a=await article(entry.slug,base);records.push({...entry,file:path.relative(root,a.file),sha256:a.sha256,sections:Object.keys(a.sections),imageCount:a.images.length});}return records;}
async function propose(slug,{section,type,description,evidence=[],confidence='candidate',suggestedText=null},base=root){if(!registry.some(e=>e.slug===slug))throw Error('Unknown objective');if(!/^[\w-]+$/.test(type)||!description||!['candidate','observed','verified'].includes(confidence))throw Error('Invalid improvement');const dir=path.join(base,'world','improvements');await fs.mkdir(dir,{recursive:true});const file=path.join(dir,slug+'.json');let items=[];try{items=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const item={id:crypto.randomUUID(),timestamp:new Date().toISOString(),section,type,description,evidence,confidence,suggestedText,status:'proposed'};items.push(item);await fs.writeFile(file,JSON.stringify(items,null,2));return {file,item};}
module.exports={article,index,sections,imageReferences,propose,sourceRoot};

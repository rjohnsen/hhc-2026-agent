'use strict';

const OBJECTIVE_ID=/^obj[A-Za-z0-9_-]+$/;

// Self-contained for page.evaluate(). It reads only bounded gameplay metadata.
function readCtfDOM(doc=document){
 const layer=doc.querySelector('.ui-layer.gamemode-ctf');
 if(!layer)return {mode:'not-ctf',objectives:[],selected:null,completionMarkers:[]};
 const section=layer.querySelector('.content-section.objective');
 if(!section)return {mode:'ctf',objectives:[],selected:null,completionMarkers:[]};
 const completionMarkers=[...section.classList].filter(name=>/^token-(?:obj|term)[A-Za-z0-9_-]+_(?:completed|hard_completed)$/.test(name)).sort();
 const objectives=[...section.querySelectorAll('a.regular-link[href*="section=objective"][href*="id="]')].flatMap(link=>{
  let id=null;try{id=new URL(link.getAttribute('href'),doc.location?.origin||'https://2026.holidayhackchallenge.com').searchParams.get('id');}catch{return [];}
  if(!/^obj[A-Za-z0-9_-]+$/.test(id||''))return [];
  const title=String(link.textContent||'').replace(/\s+/g,' ').trim().slice(0,160);
  return [{id,title,completed:link.classList.contains('completed')||!!link.querySelector('.is-completed'),available:!link.classList.contains('locked'),href:`/badge?section=objective&id=${encodeURIComponent(id)}`}];
 });
 const selectedNode=section.querySelector('.badge-item.selected.objective');let selected=null;
 if(selectedNode){
  const heading=String(selectedNode.querySelector('h2')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,160);
  const category=String(selectedNode.querySelector('.ctf-content .markdown-section strong')?.parentElement?.textContent||'').replace(/^Category:\s*/i,'').replace(/\s+/g,' ').trim().slice(0,100)||null;
  const description=[...selectedNode.querySelectorAll('.ctf-content .markdown-section p')].map(p=>String(p.textContent||'').replace(/\s+/g,' ').trim()).filter(text=>text&&!/^Category:/i.test(text)).join(' ').slice(0,1000);
  const terminal=selectedNode.querySelector('button.terminal-btn[x-tag-id]'),tag=terminal?.getAttribute('x-tag-id')||'',comma=tag.indexOf(','),terminalId=(comma<0?tag:tag.slice(0,comma)).trim();
  let urlId=null;try{const url=new URL(doc.location?.href||'',doc.location?.origin||'https://2026.holidayhackchallenge.com');if(url.searchParams.get('section')==='objective')urlId=url.searchParams.get('id');}catch{}
  const selectedIds=[...section.classList].filter(name=>/^obj[A-Za-z0-9_-]+$/.test(name));
  const matching=objectives.find(item=>item.id===urlId)||(selectedIds.length===1?objectives.find(item=>item.id===selectedIds[0]):null)||objectives.find(item=>item.title===heading)||null;
  const selectedId=/^obj[A-Za-z0-9_-]+$/.test(urlId||'')?urlId:selectedIds.length===1?selectedIds[0]:matching?.id||null;
  selected={id:selectedId,title:heading,category,description,difficulty:selectedNode.querySelector('.difficulty')?.className.match(/level-(\d+)/)?.[1]??null,terminal:terminal&&/^term[A-Za-z0-9_-]+$/.test(terminalId)?{id:terminalId,label:String(terminal.textContent||'').replace(/\s+/g,' ').trim().slice(0,160)}:null};
  if(selected.id&&!objectives.some(item=>item.id===selected.id))objectives.push({id:selected.id,title:selected.title,completed:completionMarkers.includes(`token-${selected.id}_completed`),available:true,href:`/badge?section=objective&id=${encodeURIComponent(selected.id)}`});
 }
 return {mode:'ctf',objectives,selected,completionMarkers};
}

function findObjective(snapshot,id){if(!OBJECTIVE_ID.test(id||''))throw Error('Invalid objective ID');return snapshot?.objectives?.find(item=>item.id===id)||null;}

class CtfObjectiveProvider{
 constructor(page){if(!page?.evaluate)throw Error('An existing game page is required');this.page=page;}
 async inspect(){return this.page.evaluate(readCtfDOM);}
 async objective(id){return findObjective(await this.inspect(),id);}
 async select(id){
  if(!OBJECTIVE_ID.test(id||''))throw Error('Invalid objective ID');const before=await this.inspect();if(before.mode!=='ctf')return {status:'not-ctf'};
  const objective=findObjective(before,id);if(!objective)return {status:'missing'};
  if(before.selected?.id===id)return {status:'selected',objective,selected:before.selected};
  const close=this.page.locator('.hhc-modal.challenge.visible button.close-modal-btn');const closeCount=await close.count();if(closeCount>1)return {status:'challenge-modal-ambiguous'};if(closeCount===1)await close.click();
  const locator=this.page.locator(`a.regular-link.${id}[href="/badge?section=objective&id=${id}"]`);if(await locator.count()!==1)return {status:'ambiguous'};await locator.click();
  let after=null;const end=Date.now()+3000;while(Date.now()<end){after=await this.inspect();if(after.selected?.id===id)break;await new Promise(resolve=>setTimeout(resolve,50));}
  return {status:after?.selected?.id===id?'selected':'selection-unverified',objective:findObjective(after,id),selected:after?.selected||null};
 }
 async openTerminal(id){
  const selected=await this.select(id);if(selected.status!=='selected')return selected;if(!selected.selected?.terminal)return {status:'terminal-missing',selected:selected.selected};
  const button=this.page.locator('button.terminal-btn[x-tag-id]');if(await button.count()!==1)return {status:'terminal-ambiguous'};
  const expected=selected.selected.terminal.id,actual=String(await button.getAttribute('x-tag-id')||'').split(',')[0].trim();if(actual!==expected)return {status:'terminal-changed'};
  await button.click();return {status:'terminal-clicked',objectiveId:id,terminalId:expected};
 }
 async verifyComplete(id){const snapshot=await this.inspect(),objective=findObjective(snapshot,id);return {verified:objective?.completed===true,method:'ctf-badge-objective-class',objectiveId:id};}
 async submitAnswer(id,value){
  if(typeof value!=='string'||!value.length||value.length>200)throw Error('Invalid badge answer');const selected=await this.select(id);if(selected.status!=='selected')return selected;
  const root=this.page.locator('.badge-item.selected.objective'),input=root.locator('input[type="text"],textarea'),submit=root.getByRole('button',{name:'Submit',exact:true});if(await input.count()!==1||await submit.count()!==1)return {status:'answer-surface-ambiguous'};
  await input.fill(value);await submit.click();const end=Date.now()+5000;let snapshot=null;while(Date.now()<end){snapshot=await this.inspect();if(findObjective(snapshot,id)?.completed)break;await new Promise(resolve=>setTimeout(resolve,100));}
  return {status:findObjective(snapshot,id)?.completed?'accepted':'answer-unverified',objectiveId:id};
 }
}

module.exports={OBJECTIVE_ID,readCtfDOM,findObjective,CtfObjectiveProvider};

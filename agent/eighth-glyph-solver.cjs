'use strict';

// Reference-assisted Story interaction: the sentence comes from the user's
// writeup, while the seven prerequisites and the server transition are live.
const TRANSLATION='The launched artifact opens the winter watch.';
const REQUIRED=Object.freeze([1,2,3,4,5,6,7].map(n=>`hieroglyph${n}Translated`));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function prerequisites(tokens){
 const observed=new Set(tokens||[]);
 return {complete:REQUIRED.every(token=>observed.has(token)),count:REQUIRED.filter(token=>observed.has(token)).length};
}

async function solveEighthGlyph(game,{state,navigate,talk,record=async()=>{}}={}){
 if(typeof state!=='function'||typeof navigate!=='function'||typeof talk!=='function')return {status:'story-actions-unavailable'};
 let scene=await state(game);
 if(scene.area!=='queens')return {status:'queens-chamber-required',area:scene.area};
 const learned=prerequisites(scene.progression?.tokens);
 if(!learned.complete)return {status:'glyph-translations-incomplete',observedCount:learned.count};
 const angel=scene.npcs.filter(npc=>/angelcandysalt/i.test(npc.id||''));
 const altar=game.locator('.scenery.queensaltar[role="button"][aria-label="Read the altar and speak the incantation"]');
 const altarCount=await altar.count();
 if(angel.length!==1||altarCount!==1)return {status:'altar-surfaces-not-unique',angelCount:angel.length,altarCount};
 const cell=await altar.getAttribute('data-cell');
 if(!/^-?\d+,-?\d+$/.test(cell||''))return {status:'altar-cell-unavailable'};
 const [x,y]=cell.split(',').map(Number);
 await navigate(game,angel[0]);
 const dialogue=await talk(game,angel[0].id);
 if(!dialogue||['blocked','error'].includes(dialogue.status))return {status:'angel-dialogue-unverified'};
 await require('./exploration.cjs').closeDialogue(game);
 scene=await state(game);
 if(scene.area!=='queens')return {status:'queens-chamber-changed'};
 await navigate(game,{x,y});
 if(await altar.count()!==1||await altar.getAttribute('data-cell')!==cell)return {status:'altar-control-mismatch'};
 await altar.click({timeout:5000});
 const prayer=game.locator('#pyramid-prayer'),submit=game.getByRole('button',{name:'Speak the incantation',exact:true});
 await prayer.waitFor({state:'visible',timeout:5000});
 if(await prayer.count()!==1||await submit.count()!==1)return {status:'altar-form-not-unique'};
 await prayer.fill(TRANSLATION);
 if(await submit.isDisabled())return {status:'altar-submit-disabled'};
 await submit.click();
 await record('eighth_glyph_submitted',{referenceAssisted:true,sevenTranslationsObserved:true});
 const deadline=Date.now()+20000;
 while(Date.now()<deadline){
  try{
   const current=await state(game),tokens=current.progression?.tokens||[];
   if(current.area==='surveillance'&&tokens.includes('frostlinkRevealed')&&tokens.includes('objAltar_completed'))
    return {status:'technical-complete',referenceAssisted:true,sevenTranslationsObserved:true,transitionObserved:true,badgeObserved:true};
  }catch{}
  await sleep(200);
 }
 return {status:'altar-transition-unverified',referenceAssisted:true};
}

module.exports={TRANSLATION,REQUIRED,prerequisites,solveEighthGlyph};

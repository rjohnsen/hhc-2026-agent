'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ORDER,select}=require('./story-next-target.cjs');

test('Story selector skips prior markers and names the next technical route',()=>{
 const next=select(['objHero_completed','objSorting_completed','objSarif_completed'],'staging');
 assert.equal(next.objectiveId,'objDTMF');
 assert.equal(next.mapDestination,'Castle Approach');
 assert.equal(next.storyPath,true);
});
test('Pyramid objectives follow Castle Approach and use its observed exit',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objSantaIce')).map(([id])=>`${id}_completed`);
 const target=select(prior,'approach');
 assert.equal(target.objectiveId,'objSantaIce');
 assert.equal(target.mapDestination,'Castle Approach');
 assert.equal(target.routeExit,'approach-pyramid');
 assert.equal(target.expectedArea,'pyramid');
});
test('first Passageway objective enters through Pyramid before fast travel is unlocked',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objWhetstone')).map(([id])=>`${id}_completed`);
 const target=select(prior,'pyramid');
 assert.equal(target.mapDestination,'Pyramid');
 assert.equal(target.routeExit,'pyramid-passageway');
 assert.equal(target.expectedArea,'passageway');
});
test('Story selector routes the Jigsaw objective to the Subterranean Chamber',()=>{
 const next=select(['objHero_completed','objSorting_completed','objSarif_completed','objDTMF_completed',
  'objSantaIce_completed','objHHZ_completed','objWhetstone_completed','objPortal_completed'],'passageway');
 assert.equal(next.objectiveId,'objJigsaw');
 assert.equal(next.mapDestination,'Passageway');
 assert.equal(next.routeExit,'passageway-subchamber');
 assert.equal(next.storyPath,true);
});
test('Story selector routes Reversing Introduction to the Grand Gallery',()=>{
 const next=select(['objHero_completed','objSorting_completed','objSarif_completed','objDTMF_completed',
  'objSantaIce_completed','objHHZ_completed','objWhetstone_completed','objPortal_completed',
  'objJigsaw_completed'],'subchamber');
 assert.equal(next.objectiveId,'objReverse');
 assert.equal(next.mapDestination,'Passageway');
 assert.equal(next.routeExit,'passageway-gallery');
 assert.equal(next.storyPath,true);
});
test('Story selector routes Buffer Overflow to the Subterranean Chamber',()=>{
 const next=select(['objHero_completed','objSorting_completed','objSarif_completed','objDTMF_completed',
  'objSantaIce_completed','objHHZ_completed','objWhetstone_completed','objPortal_completed',
  'objJigsaw_completed','objReverse_completed'],'gallery');
 assert.equal(next.objectiveId,'objBuffer');
 assert.equal(next.mapDestination,'Subterranean Chamber');
 assert.equal(next.storyPath,true);
});
test('Story selector routes 5n4ck3y to the Grand Gallery',()=>{
 const next=select(['objHero_completed','objSorting_completed','objSarif_completed','objDTMF_completed',
  'objSantaIce_completed','objHHZ_completed','objWhetstone_completed','objPortal_completed',
  'objJigsaw_completed','objReverse_completed','objBuffer_completed'],'subchamber');
 assert.equal(next.objectiveId,'objSnackey');
 assert.equal(next.mapDestination,'Grand Gallery');
 assert.equal(next.storyPath,true);
});
test('Story selector resolves the two missing glyph challenges before Kubernetes',()=>{
 const completed=ORDER.slice(0,12).map(([id])=>`${id}_completed`);
 const sql=select(completed,'gallery');
 assert.equal(sql.objectiveId,'objSqlInjection');
 assert.equal(sql.mapDestination,'Grand Gallery');
 assert.equal(sql.routeExit,'gallery-antechamber');
 assert.equal(sql.storyPath,true);
 const race=select([...completed,'objSqlInjection_completed'],'antechamber');
 assert.equal(race.objectiveId,'objRace');
 assert.equal(race.routeExit,'antechamber-kings');
 assert.equal(race.expectedArea,'kings');
 assert.equal(race.storyPath,true);
 const altar=select([...completed,'objSqlInjection_completed','objRace_completed'],'kings');
 assert.equal(altar.objectiveId,'objAltar');
 assert.equal(altar.routeExit,'passageway-queens');
 const k8s=select([...completed,'objSqlInjection_completed','objRace_completed','objAltar_completed'],'surveillance');
 assert.equal(k8s.objectiveId,'objK8s');
 assert.equal(k8s.mapDestination,'Surveillance Station');
 assert.deepEqual(k8s.routeExit,['surveillance-corridor','corridor-command']);
});
test('Story selector does not claim a fresh endgame from prior objective markers',()=>{
 const result=select(ORDER.map(([id])=>`${id}_completed`),'entry');
 assert.equal(result.status,'objectives-already-marked');
 assert.match(result.next,/prior markers/);
});
test('unavailable objectives can be deferred without being marked complete',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objMicrosoft')).map(([id])=>`${id}_completed`);
 const next=select(prior,'vestibule',{deferredIds:['objMicrosoft']});
 assert.equal(next.objectiveId,'objPrishing');
 const final=select(ORDER.filter(([id])=>id!=='objMicrosoft').map(([id])=>`${id}_completed`),'entry',{deferredIds:['objMicrosoft']});
 assert.equal(final.status,'objectives-deferred');
 assert.deepEqual(final.objectiveIds,['objMicrosoft']);
});
test('Story selector sends Cold Trail to the transformed Vestibule',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objMicrosoft')).map(([id])=>`${id}_completed`);
 const target=select(prior,'command');
 assert.equal(target.objectiveId,'objMicrosoft');
 assert.equal(target.mapDestination,'Constellation Command');
 assert.equal(target.routeExit,'command-vestibule');
 assert.equal(target.storyPath,true);
});
test('Printer reaches Assembly through the Command corridor before fast travel exists',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objPrinter')).map(([id])=>`${id}_completed`);
 const target=select(prior,'command');
 assert.equal(target.mapDestination,'Constellation Command');
 assert.deepEqual(target.routeExit,['command-corridor','corridor-assembly']);
 assert.equal(target.expectedArea,'assembly');
});
test('Story selector reaches FrostLink Router through the Vestibule',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objRouter')).map(([id])=>`${id}_completed`);
 const target=select(prior,'command');
 assert.equal(target.objectiveId,'objRouter');
 assert.equal(target.mapDestination,'Vestibule');
 assert.equal(target.routeExit,'vestibule-cockpit');
 assert.equal(target.expectedArea,'cockpit');
 assert.equal(target.storyPath,true);
});
test('Story selector returns to Castle Approach for the NemetwIISt bonus',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objNemetwiist')).map(([id])=>`${id}_completed`);
 const target=select(prior,'cockpit');
 assert.equal(target.objectiveId,'objNemetwiist');
 assert.equal(target.mapDestination,'Castle Approach');
 assert.equal(target.storyPath,true);
});
test('Story selector locates the Security Desk on Castle Approach',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objNemetwiistSoc')).map(([id])=>`${id}_completed`);
 const target=select(prior,'approach');
 assert.equal(target.objectiveId,'objNemetwiistSoc');
 assert.equal(target.mapDestination,'Castle Approach');
 assert.equal(target.storyPath,true);
});
test('Story selector reaches FrostLink Sabotage in Cold Storage',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objFrostLink')).map(([id])=>`${id}_completed`);
 const target=select(prior,'approach');
 assert.equal(target.objectiveId,'objFrostLink');
 assert.equal(target.mapDestination,'Satellite Assembly');
 assert.equal(target.routeExit,'assembly-coldstorage');
 assert.equal(target.expectedArea,'coldstorage');
 assert.equal(target.storyPath,true);
});
test('FrostLink remains gated when required challenge instances were deferred',()=>{
 const prior=ORDER.slice(0,ORDER.findIndex(([id])=>id==='objFrostLink')).filter(([id])=>id!=='objRouter').map(([id])=>`${id}_completed`);
 const target=select(prior,'coldstorage',{deferredIds:['objRouter']});
 assert.equal(target.status,'objectives-deferred');
 assert.deepEqual(target.objectiveIds,['objRouter']);
});

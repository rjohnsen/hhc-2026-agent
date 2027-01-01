'use strict';
// Explicit identifiers supplied from the official badge objective links, except orientation ID (unverified).
const entries = [
 ['objPrishing','Prishing','phrishing'],
 ['objSqlInjection','SQL Injection','sql-injection'],
 ['objHero','Holiday Hack Hero','holiday-hack-hero'],
 ['objK8s','Kubernetes Introduction','kubernetes-introduction'],
 ['objReverse','Reversing Introduction','reversing-introduction'],
 ['objBuffer','Buffer Overflow','buffer-overflow'],
 ['objSorting','The Shared Responsibility Sorting Game','the-shared-responsibility-sorting-game'],
 ['objPortal','Holiday Portal','holiday-portal'],
 ['objJigsaw','3D Jigsaw Pyramid','3d-jigsaw-pyramid'],
 ['objSantaIce',"Santa's Game of Ice",'santas-game-of-ice'],
 ['objAltar','The Eighth Glyph','the-eight-glyph'],
 ['objFrostLink','FrostLink Sabotage','frostlink-sabotage'],
 ['objWhetstone','CLI Whetstone','cli-whetstone'],
 ['objHHZ','Holiday Hack Z: Freezer Dream Tournament','holiday-hack-z'],
 ['objSnackey','5n4ck3y','5n4ck3y'],
 ['objMicrosoft','Cold Trail','cold-trail'],
 ['objPrinter','3D Printer','3d-printer'],
 ['objDTMF','DTMF','dtmf'],
 ['objRace','Race Condition','race-condition'],
 ['objRouter','FrostLink Router','frostlink-router'],
 ['objSarif','SARIF','sarif'],
 ['objNemetwiist','NemetwIISt','nemetwiist'],
 ['objNemetwiistSoc','NemetwIISt: Security Desk','nemetwiist-security-desk']
];
const registry = entries.map(([objectiveId,title,slug])=>({objectiveId,title,slug,source:'user-supplied-official-badge-link'}));
registry.unshift({objectiveId:null,title:'Holiday Hack Orientation',slug:'holiday-hack-orientation',source:'official-objective-title; ID not supplied',npc:'jingleringford',first:true});
const prerequisite = {
 'objBuffer':['objReverse'],
 'objRouter':['five-completed','full-npc-dialogue'],
 'objK8s':['five-completed','full-npc-dialogue'],
 'objPrishing':['five-completed','full-npc-dialogue'],
 'objMicrosoft':['five-completed','full-npc-dialogue'],
 'objAltar':['seven-glyph-translations'],
 'objFrostLink':['all-other-objectives']
};
for(const entry of registry)entry.prerequisites=prerequisite[entry.objectiveId]||[];
module.exports={registry,byId:id=>registry.find(e=>e.objectiveId===id),bySlug:slug=>registry.find(e=>e.slug===slug)};

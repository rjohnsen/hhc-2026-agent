'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {objectiveComplete, closeMatchingModal, followup} = require('./story-followup.cjs');
const {heroAdapter} = require('./challenge-adapters.cjs');

test('Story Mode completion checks the exact objective marker', () => {
 assert.equal(objectiveComplete(['objHero_completed'], 'objHero'), true);
 assert.equal(objectiveComplete(['objPortal_completed'], 'objHero'), false);
});

test('modal is only closed when its iframe origin matches the observed challenge', async () => {
 let clicked = 0;
 const modal = {
  count: async () => 1,
  locator(selector) {
   if (selector === 'iframe') return {evaluateAll: async () => ['https://hero.2026.holidayhackchallenge.com']};
   return {count: async () => 1, click: async () => { clicked++; }};
  }
 };
 const game = {locator: () => modal};
 assert.equal((await closeMatchingModal(game, 'https://other.2026.holidayhackchallenge.com/')).status, 'modal-mismatch');
 assert.equal(clicked, 0);
 assert.equal((await closeMatchingModal(game, 'https://hero.2026.holidayhackchallenge.com/')).status, 'closed');
 assert.equal(clicked, 1);
 const blocked = await followup(game, {
  state: async () => {throw Error('Should not read scene after modal mismatch');},
  navigate: async () => {}, talk: async () => ({}),
  objectiveId: 'objHero', npcPattern: /noelboetie/i,
  challengeLocation: 'https://other.2026.holidayhackchallenge.com/'
 });
 assert.equal(blocked.status, 'modal-mismatch');
});

test('Hero Story adapter discovers the terminal in the current scene', async () => {
 const adapter = heroAdapter();
 const game = {};
 assert.equal(adapter.capabilities.storyPath, true);
 assert.equal((await adapter.discover({game, state: async () => ({area: 'castleapproach', terminals: [{id: 'termHero'}]})})).status, 'found');
 assert.equal((await adapter.discover({game, state: async () => ({area: 'passageway', terminals: []})})).status, 'story-terminal-not-unique');
});

test('NPC return is verified only after fresh dialogue and completion marker', async () => {
 let visited = 0, navigation = 0, dialogue = 0;
 const state = async () => ++visited === 1
  ? {area: 'castleapproach', npcs: [{id: 'noelboetie'}], progression: {tokens: []}}
  : {area: 'castleapproach', npcs: [{id: 'noelboetie'}], progression: {tokens: ['objHero_completed']}};
 const result = await followup({}, {
  state, navigate: async () => {navigation++;},
  talk: async () => {dialogue++; return {status: 'repetition-detected'};},
  objectiveId: 'objHero', npcPattern: /noelboetie/i
 });
 assert.equal(result.npcContacted, true);
 assert.equal(result.objectiveVerified, true);
 assert.equal(result.freshObjectiveCompletion, true);
 assert.equal(navigation, 1);
 assert.equal(dialogue, 1);
});

test('rehearsal contacts the NPC but never counts an existing badge as fresh', async () => {
 let contacts = 0;
 const result = await followup({}, {
  state: async () => ({area: 'castleapproach', npcs: [{id: 'noelboetie'}],
   progression: {tokens: ['objHero_completed']}}),
  navigate: async () => {}, talk: async () => {contacts++; return {status: 'repetition-detected'};},
  objectiveId: 'objHero', npcPattern: /noelboetie/i, rehearsal: true
 });
 assert.equal(contacts, 1);
 assert.equal(result.npcContacted, true);
 assert.equal(result.priorCompleted, true);
 assert.equal(result.freshObjectiveCompletion, false);
 assert.equal(result.status, 'prior-completion-rehearsal');
});

test('badge-answer objectives still contact their NPC after the badge accepts the answer',async()=>{
 let contacts=0;
 const result=await followup({}, {state:async()=>({area:'approach',npcs:[{id:'shiftymcshuffles'}],progression:{tokens:['objDTMF_completed']}}),navigate:async()=>{},talk:async()=>{contacts++;return {status:'dialogue-observed'};},objectiveId:'objDTMF',npcPattern:/shiftymcshuffles/i,contactEvenIfComplete:true});
 assert.equal(contacts,1);
 assert.equal(result.status,'prior-completion-contacted');
 assert.equal(result.objectiveVerified,true);
 assert.equal(result.freshObjectiveCompletion,false);
});

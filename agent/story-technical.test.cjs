'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {heroProof, whetstoneProof, sortingProof, sarifProof, dtmfProof, snackeyProof} = require('./story-technical.cjs');

test('Hero technical evidence retains the score and server decision without session data', () => {
 const result = heroProof({verification: {currentSong: 'winter_oveland_hard', accuracy: 100,
  hits: {perfect: 0, great: 0, good: 402, miss: 0}}, autoplayer: {fired: 402},
  completionResponses: [{httpStatus: 200, success: true, challengeCompleted: true, secret: 'do-not-keep'}]});
 assert.equal(result.serverAccepted, true);
 assert.equal(result.hits.good, 402);
 assert.equal(result.autoplayerFired, 402);
 assert.equal(JSON.stringify(result).includes('do-not-keep'), false);
});

test('Sorting proof retains the result without challenge identity or answers', () => {
 const result = sortingProof({status: 'technical-complete', won: true, attempts: 2,
  turns: 10, correct: 9, decisions: [{basis: 'semantic-classification'}, {basis: 'feedback-learned'}],
  knowledgeSource: 'live-classification-and-feedback', secret: 'omit'});
 assert.equal(result.won, true);
 assert.equal(result.knowledgeSource, 'live-classification-and-feedback');
 assert.equal(result.decisionCount, 2);
 assert.equal(result.classifiedLive, 1);
 assert.equal(JSON.stringify(result).includes('omit'), false);
});

test('SARIF proof retains review outcome and source hashes without code', () => {
 const result = sarifProof({success: true, httpStatus: 200, passed: ['A', 'B', 'C'],
  originalHash: 'before', fixedHash: 'after', code: 'do-not-keep'});
 assert.equal(result.passed.length, 3);
 assert.equal(result.fixedHash, 'after');
 assert.equal(JSON.stringify(result).includes('do-not-keep'), false);
});

test('Whetstone proof records a server win and independent knowledge policy', () => {
 const result = whetstoneProof({serverResult: {won: true, humanCorrect: 12,
  totalQuestions: 12, humanScore: 60, highestBotScore: 29, secret: 'omit'},
  knowledgeSource: 'new-observations-only', priorCompleted: true,
  freshObjectiveCompletion: false, followup: {status: 'npc-contacted'}});
 assert.equal(result.won, true);
 assert.equal(result.humanCorrect, 12);
 assert.equal(result.knowledgeSource, 'new-observations-only');
 assert.equal(result.priorCompleted, true);
 assert.equal(result.freshObjectiveCompletion, false);
 assert.equal(JSON.stringify(result).includes('omit'), false);
});

test('DTMF proof keeps live frequency evidence without the PIN', () => {
 const result=dtmfProof({analysis:{sequence:'12345678',audioSha256:'abc',sampleRate:8000,duration:10,events:[{digit:'1',low:697,high:1209}]},submission:{status:'already-complete'},priorCompleted:true});
 assert.equal(result.eventCount,1);
 assert.equal(result.priorCompleted,true);
 assert.equal(JSON.stringify(result).includes('12345678'),false);
});

test('SN4CK3Y proof records the trust-boundary steps without codes',()=>{
 const result=snackeyProof({ticketObserved:true,morseSymbolCount:16,baselineDenied:true,preferencesAccepted:true,vaultUnlocked:true,panelState:'vending',serviceFlagLength:16,vendCodeLength:7,priorCompleted:true,serviceFlag:'SECRET',vendCode:'1234567'});
 assert.equal(result.vaultUnlocked,true);
 assert.equal(result.panelState,'vending');
 assert.equal(result.priorCompleted,true);
 assert.equal(JSON.stringify(result).includes('SECRET'),false);
 assert.equal(JSON.stringify(result).includes('1234567'),false);
});

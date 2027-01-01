'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {jsonResult, checkBaseline, checkSession, configure} = require('./story-kickoff.cjs');

test('kickoff reads the final JSON after navigation messages', () => {
 assert.deepEqual(jsonResult('Verified: 1,2\nArrived: screenshot.png\n{\n  "status": "travel-verified"\n}\n'),
  {status: 'travel-verified'});
});

test('kickoff requires an established Story Mode player', () => {
 assert.throws(() => checkBaseline({status: 'wrong-mode', modeMarkers: ['gamemode-ctf'], playerPresent: true}),
  /Story Mode player/);
 assert.equal(checkBaseline({modeMarkers: ['gamemode-normal'], playerPresent: true,
  playerFingerprint: 'a'.repeat(64), completedObjectiveCount: 25}).completedObjectiveCount, 25);
});

test('kickoff resumes only the matching rehearsal session', () => {
 assert.equal(checkSession({status: 'session-already-initialised'}, () => ({session: {
  status: 'session-matched', kind: 'rehearsal'}})).kind, 'rehearsal');
 assert.throws(() => checkSession({status: 'session-already-initialised'}, () => ({session: {
  status: 'player-changed', kind: 'rehearsal'}})), /does not match/);
});

test('kickoff isolates a zero-marker player from established runtime', () => {
 const fresh=configure({status:'story-baseline-candidate',modeMarkers:['gamemode-normal'],
  playerPresent:true,playerFingerprint:'f'.repeat(64),completedObjectiveCount:0});
 assert.equal(fresh.kind,'fresh');
 assert.match(fresh.root,/runs[\\/]players[\\/]f{64}$/);
 const established=configure({status:'existing-progress',modeMarkers:['gamemode-normal'],
  playerPresent:true,playerFingerprint:'e'.repeat(64),completedObjectiveCount:25});
 assert.equal(established.kind,'rehearsal');
 assert.notEqual(established.root,fresh.root);
});

test('kickoff accepts only the matching fresh session', () => {
 assert.equal(checkSession({status:'initialised',kind:'fresh'},()=>{},'fresh').kind,'fresh');
 assert.throws(()=>checkSession({status:'session-already-initialised'},()=>({session:{status:'player-changed',kind:'fresh'}}),'fresh'),/does not match/);
});

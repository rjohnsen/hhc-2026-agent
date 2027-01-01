'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {checkRehearsal, checkStorySession, atNoel} = require('./story-hero-replay.cjs');

test('Hero replay requires the same established-player rehearsal', () => {
 assert.equal(checkRehearsal({session: {status: 'session-matched', kind: 'rehearsal'}}).kind, 'rehearsal');
 assert.throws(() => checkRehearsal({session: {status: 'player-changed', kind: 'rehearsal'}}), /unavailable/);
 assert.throws(() => checkRehearsal({session: {status: 'session-matched', kind: 'fresh'}}), /unavailable/);
});

test('Hero accepts a matching fresh session and rejects a kind switch', () => {
 assert.equal(checkStorySession({session:{status:'session-matched',kind:'fresh'}},'fresh').kind,'fresh');
 assert.throws(()=>checkStorySession({session:{status:'session-matched',kind:'rehearsal'}},'fresh'),/unavailable/);
});

test('Hero replay waits for the visible Noel approach', () => {
 const scene = {area: 'approach', player: {x: 2, y: 3}, npcs: [{
  id: 'noelboetie-editor-5e58603291', x: 3, y: 3}]};
 assert.equal(atNoel(scene), true);
 assert.equal(atNoel({...scene, player: {x: 0, y: 3}}), false);
 assert.equal(atNoel({...scene, area: 'staging'}), false);
});

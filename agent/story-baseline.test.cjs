'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readStoryBaselineDOM, readStoryIdentityDOM, assessStoryBaseline, preflight} = require('./story-baseline.cjs');

function documentWith({mode = 'normal', complete = [], player = true, viewport = true} = {}) {
 const layer = {classList: ['ui-layer', `gamemode-${mode}`]};
 const view = viewport ? {classList: ['viewport', ...complete.map(id => `token-${id}_completed`)]} : null;
 return {querySelectorAll(selector) {return selector === '[class*="gamemode-"]' ? [layer] : [];}, querySelector(selector) {
  if (selector === '.viewport.glr-source' || selector === '.viewport') return view;
  if (selector === '.ent.player.me[data-location]') return player ? {} : null;
  return null;
 }};
}

test('reader exposes mode and completion count without token values or player identity', () => {
 const result = readStoryBaselineDOM(documentWith({complete: ['objHero', 'objPortal']}));
 assert.deepEqual(result, {
  modeMarkers: ['gamemode-normal'], playerPresent: true,
  viewportPresent: true, completedObjectiveCount: 2
 });
});

test('CTF mode, old progress and unknown mode fail closed', () => {
 assert.equal(assessStoryBaseline(readStoryBaselineDOM(documentWith({mode: 'ctf'}))).status, 'wrong-mode');
 assert.equal(assessStoryBaseline(readStoryBaselineDOM(documentWith({complete: ['objHero']}))).status, 'existing-progress');
 assert.equal(assessStoryBaseline(readStoryBaselineDOM(documentWith({mode: 'explore'}))).status, 'mode-unverified');
 assert.equal(assessStoryBaseline(readStoryBaselineDOM(documentWith({player: false}))).status, 'game-unavailable');
});

test('an empty story marker is a candidate, not proof of a new account', () => {
 const result = assessStoryBaseline(readStoryBaselineDOM(documentWith()));
 assert.equal(result.status, 'story-baseline-candidate');
 assert.equal(result.freshPlayerVerified, false);
});

test('preflight exposes a fingerprint rather than the player display name', async () => {
 const doc = documentWith();
 const original = doc.querySelector;
 doc.querySelector = selector => selector === '.ent.player.me .player-username-text'
  ? {textContent: 'newplayer'} : original(selector);
 assert.equal(readStoryIdentityDOM(doc), 'newplayer');
 const page = {evaluate: async fn => fn(doc)};
 const result = await preflight(page);
 assert.match(result.playerFingerprint, /^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(result).includes('newplayer'), false);
});

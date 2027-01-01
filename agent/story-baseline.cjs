'use strict';

const {createHash} = require('node:crypto');

// Serializable, bounded DOM reader for the borrowed HHC game tab. It returns
// counts and mode markers, never tokens, names, cookies or account details.
function readStoryBaselineDOM(doc = document) {
 const viewport = doc.querySelector('.viewport.glr-source') || doc.querySelector('.viewport');
 const modeMarkers = [...new Set([...doc.querySelectorAll('[class*="gamemode-"]')]
  .flatMap(element => [...element.classList])
  .filter(value => /^gamemode-[\w-]+$/.test(value)))].sort();
 const objectiveCompletions = [...(viewport?.classList || [])].filter(value =>
  /^token-obj[A-Za-z0-9_-]+_(?:completed|hard_completed)$/.test(value));
 return {
  modeMarkers,
  playerPresent: !!doc.querySelector('.ent.player.me[data-location]'),
  viewportPresent: !!viewport,
  completedObjectiveCount: new Set(objectiveCompletions).size
 };
}

function assessStoryBaseline(observation) {
 if (!observation?.viewportPresent || !observation.playerPresent)
  return {status: 'game-unavailable', freshPlayerVerified: false};
 if (observation.modeMarkers?.includes('gamemode-ctf'))
  return {status: 'wrong-mode', freshPlayerVerified: false};
 if (!observation.modeMarkers?.includes('gamemode-normal'))
  return {status: 'mode-unverified', freshPlayerVerified: false};
 if (observation.completedObjectiveCount > 0)
  return {status: 'existing-progress', freshPlayerVerified: false};
 return {
  status: 'story-baseline-candidate', freshPlayerVerified: false,
  reason: 'No completion marker is visible; account identity and authoritative badge still require verification.'
 };
}

function readStoryIdentityDOM(doc = document) {
 const label = doc.querySelector('.ent.player.me .player-username-text')?.textContent?.trim() || '';
 return label.length > 0 && label.length <= 100 ? label : null;
}

async function preflight(page) {
 const observation = await page.evaluate(readStoryBaselineDOM);
 const label = await page.evaluate(readStoryIdentityDOM);
 const playerFingerprint = label ? createHash('sha256').update(label).digest('hex') : null;
 return {...observation, ...assessStoryBaseline(observation), playerFingerprint,
  identityStrength: playerFingerprint ? 'display-name-fingerprint' : 'unavailable'};
}

module.exports = {readStoryBaselineDOM, readStoryIdentityDOM, assessStoryBaseline, preflight};

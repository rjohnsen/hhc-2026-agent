'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {runtimeMarkers} = require('./story-readiness.cjs');

const fileFor = root => path.join(root, 'world', 'story-session.json');

async function initialise(root, baseline, {kind = 'fresh'} = {}) {
 if (!['fresh', 'rehearsal'].includes(kind)) throw Error('Invalid Story session kind');
 if (!baseline?.modeMarkers?.includes('gamemode-normal') || !baseline.playerPresent || !baseline.playerFingerprint)
  return {status: 'baseline-unavailable', reason: 'Story Mode and a player fingerprint are required.'};
 if (kind === 'fresh' && baseline.status !== 'story-baseline-candidate')
  return {status: 'baseline-not-fresh', reason: 'A fresh campaign requires zero visible completion markers.'};
 // A rehearsal may coexist with old world records; a fresh run may not.
 const existing = await runtimeMarkers(root);
 if (kind === 'fresh' && existing.length) return {status: 'existing-runtime', markers: existing};
 const session = {version: 1, kind, startedAt: new Date().toISOString(),
  playerFingerprint: baseline.playerFingerprint,
  identityStrength: baseline.identityStrength,
  initialCompletionCount: baseline.completedObjectiveCount,
  preexistingRuntimeMarkers: kind === 'rehearsal' ? existing : []};
 const file = fileFor(root);
 await fs.mkdir(path.dirname(file), {recursive: true});
 try {const handle = await fs.open(file, 'wx');
  try {await handle.writeFile(JSON.stringify(session, null, 2));} finally {await handle.close();}
 } catch (error) {if (error.code === 'EEXIST') return {status: 'session-already-initialised'}; throw error;}
 return {status: 'initialised', kind, startedAt: session.startedAt,
  initialCompletionCount: session.initialCompletionCount, identityStrength: session.identityStrength,
  preexistingRuntimeMarkers: session.preexistingRuntimeMarkers};
}

async function verify(root, baseline) {
 let session;
 try {session = JSON.parse(await fs.readFile(fileFor(root), 'utf8'));}
 catch (error) {if (error.code === 'ENOENT') return {status: 'session-not-initialised'}; throw error;}
 if (session.version !== 1 || !['fresh', 'rehearsal'].includes(session.kind) || !/^[a-f0-9]{64}$/.test(session.playerFingerprint || ''))
  return {status: 'invalid-session'};
 if (!baseline?.modeMarkers?.includes('gamemode-normal') || !baseline.playerPresent)
  return {status: 'story-mode-unavailable'};
 if (!baseline.playerFingerprint || baseline.playerFingerprint !== session.playerFingerprint)
  return {status: 'player-changed'};
 return {status: 'session-matched', kind: session.kind, startedAt: session.startedAt,
  initialCompletionCount: session.initialCompletionCount,
  identityStrength: session.identityStrength};
}

module.exports = {fileFor, initialise, verify};

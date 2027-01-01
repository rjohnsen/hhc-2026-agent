'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {initialise, verify} = require('./story-session.cjs');

const fresh = {status: 'story-baseline-candidate', modeMarkers: ['gamemode-normal'],
 playerPresent: true, playerFingerprint: 'a'.repeat(64),
 identityStrength: 'display-name-fingerprint', completedObjectiveCount: 0};

test('Story session requires an empty baseline and binds later runs to the same player label', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hhc-story-session-'));
 t.after(() => fs.rm(root, {recursive: true, force: true}));
 assert.equal((await verify(root, fresh)).status, 'session-not-initialised');
 assert.equal((await initialise(root, {...fresh, status: 'existing-progress'})).status, 'baseline-not-fresh');
 assert.equal((await initialise(root, fresh)).status, 'initialised');
 assert.equal((await verify(root, fresh)).kind, 'fresh');
 assert.equal((await verify(root, {...fresh, completedObjectiveCount: 5})).status, 'session-matched');
 assert.equal((await verify(root, {...fresh, playerFingerprint: 'b'.repeat(64)})).status, 'player-changed');
 assert.equal((await initialise(root, fresh)).status, 'session-already-initialised');
});

test('Rehearsal allows an established player but records the existing completion count', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hhc-story-rehearsal-'));
 t.after(() => fs.rm(root, {recursive: true, force: true}));
 const established = {...fresh, status: 'existing-progress', completedObjectiveCount: 23};
 const started = await initialise(root, established, {kind: 'rehearsal'});
 assert.equal(started.status, 'initialised');
 assert.equal(started.kind, 'rehearsal');
 assert.equal(started.initialCompletionCount, 23);
 assert.equal((await verify(root, established)).kind, 'rehearsal');
});

test('Story session refuses an existing objective history even when the visible badge is empty', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hhc-story-session-'));
 t.after(() => fs.rm(root, {recursive: true, force: true}));
 await fs.mkdir(path.join(root, 'world', 'objectives'), {recursive: true});
 assert.equal((await initialise(root, fresh)).status, 'existing-runtime');
});

test('Established-player rehearsal preserves and records existing runtime history', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hhc-story-rehearsal-existing-'));
 t.after(() => fs.rm(root, {recursive: true, force: true}));
 await fs.mkdir(path.join(root, 'world', 'objectives'), {recursive: true});
 const established = {...fresh, status: 'existing-progress', completedObjectiveCount: 25};
 const result = await initialise(root, established, {kind: 'rehearsal'});
 assert.equal(result.status, 'initialised');
 assert.equal(result.initialCompletionCount, 25);
 assert.deepEqual(result.preexistingRuntimeMarkers, ['world/objectives']);
 assert.equal((await verify(root, established)).status, 'session-matched');
 assert.deepEqual(await fs.readdir(path.join(root, 'world', 'objectives')), []);
});

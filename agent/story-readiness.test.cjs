'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {coverage, runtimeMarkers, report} = require('./story-readiness.cjs');

test('coverage does not describe the existing CTF adapters as Story Mode solvers', () => {
 const result = coverage();
 assert.equal(result.objectiveCount, 24);
 assert.deepEqual(result.counts, {
  partial: 24,
  'ctf-or-specialist-only': 0,
  'missing-adapter': 0
 });
 assert.equal(result.objectives.find(x => x.objectiveId === 'objWhetstone').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objJigsaw').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objBuffer').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objHero').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objSorting').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objSarif').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objDTMF').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objSnackey').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objK8s').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objSqlInjection').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objRace').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objAltar').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objMicrosoft').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objPrinter').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objPrishing').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objRouter').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objNemetwiist').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objNemetwiistSoc').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objReverse').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objSantaIce').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objHHZ').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objPortal').status, 'partial');
 assert.equal(result.objectives.find(x => x.objectiveId === 'objFrostLink').status, 'partial');
});

test('runtime markers warn that an existing workspace cannot prove a fresh run', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hhc-story-readiness-'));
 t.after(() => fs.rm(root, {recursive: true, force: true}));
 assert.deepEqual(await runtimeMarkers(root), []);
 assert.equal((await report(root)).freshRunEligible, true);
 await fs.mkdir(path.join(root, 'world'), {recursive: true});
 await fs.writeFile(path.join(root, 'world', 'discovery-state.json'), '{}');
 assert.deepEqual(await runtimeMarkers(root), ['world/discovery-state.json']);
 assert.equal((await report(root)).freshRunEligible, false);
});

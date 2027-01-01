'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateVisualEvidence,
  parseDevicelist,
  parseFeedMetadata,
  adminCredentialCandidates,
  solvePrinter
} = require('./printer-solver.cjs');
const {defaultRegistry} = require('./challenge-adapters.cjs');

const hash = 'a'.repeat(64);

test('HomeForge inventory distinguishes hidden Maintenance and MFA devices', () => {
  assert.deepEqual(parseDevicelist({devices: ['Printer1', 'MFA', 'Maintenance']}), {deviceCount: 3, hiddenMaintenanceDevice: true});
  assert.throws(() => parseDevicelist({devices: ['Printer1', 'MFA']}), /Hidden Maintenance/);
  assert.throws(() => parseDevicelist({devices: ['Maintenance', 'MFA', 7]}), /invalid entries/);
});

test('Maintenance feed metadata stays on the static video route', () => {
  assert.equal(parseFeedMetadata({device: 'Maintenance', feed: '/static/Maintenance.mp4'}), '/static/Maintenance.mp4');
  assert.throws(() => parseFeedMetadata({device: 'MFA', feed: '/static/Maintenance.mp4'}), /not returned/);
  assert.throws(() => parseFeedMetadata({device: 'Maintenance', feed: 'https://example.invalid/feed.mp4'}), /Unexpected/);
  assert.throws(() => parseFeedMetadata({device: 'Maintenance', feed: '/static/../Maintenance.mp4'}), /Unexpected/);
});

test('HID administrator credential derivation requires one password and bounded username candidates', () => {
  const result = adminCredentialCandidates([['printadmin', 'printadnim', 'printadmin'], ['derived-pass']]);
  assert.deepEqual(result.usernames, ['printadmin', 'printadnim']);
  assert.equal(result.password, 'derived-pass');
  assert.equal(result.passwordCandidates, 1);
  assert.throws(() => adminCredentialCandidates([['printadmin'], ['one', 'two']]), /one password|bounded/);
  assert.throws(() => adminCredentialCandidates([['printadmin']]), /username and password/);
});

test('visual readings bind credentials and MFA code to live artifact hashes', () => {
  const evidence = validateVisualEvidence({
    maintenanceUsername: 'maintenance-user',
    maintenancePassword: 'derived-maintenance-pass',
    mfaCode: '1234-5678',
    videoFrameSha256: hash,
    renderedLayerSha256: hash,
    videoTime: 4.2
  });
  assert.equal(evidence.videoTime, 4.2);
  assert.throws(() => validateVisualEvidence({...evidence, mfaCode: '12345678'}), /MFA/);
  assert.throws(() => validateVisualEvidence({...evidence, renderedLayerSha256: 'bad'}), /rendered G-code/);
});

test('3D Printer adapter discovers its renamed Satellite Assembly terminal and Piney', async () => {
  const adapter = defaultRegistry().forObjective('objPrinter');
  assert.equal(adapter.capabilities.storyPath, true);
  const scene = {area: 'assembly', terminals: [{id: 'term3dPrinter'}], npcs: [{id: 'pineysappington-editor-91d462003b'}]};
  assert.equal((await adapter.discover({game: {}, state: async () => scene})).surface, 'story-terminal:assembly:term3dPrinter');
  assert.equal((await adapter.discover({game: {}, state: async () => ({...scene, area: 'vestibule'})})).status, 'story-surfaces-not-unique');
  assert.equal((await adapter.discover({game: {}, state: async () => ({...scene, npcs: []})})).status, 'story-surfaces-not-unique');
});

test('3D Printer verification requires live capture, rendered G-code and server stages', async () => {
  const adapter = defaultRegistry().forObjective('objPrinter');
  const valid = {
    status: 'technical-complete',
    forensics: {pcapParsed: true, hidDerived: true, gcodeRendered: true},
    stages: {login: true, mfa: true, shutdown: true}
  };
  assert.equal((await adapter.verifyTechnicalCompletion(valid)).verified, true);
  assert.equal((await adapter.verifyTechnicalCompletion({...valid, stages: {...valid.stages, shutdown: false}})).verified, false);
  assert.equal((await adapter.verifyTechnicalCompletion({...valid, forensics: {...valid.forensics, gcodeRendered: false}})).verified, false);
});

test('3D Printer solver refuses to proceed without fresh visual readings', async () => {
  const result = await solvePrinter({context: () => ({pages: () => []})}, {});
  assert.equal(result.status, 'visual-evidence-required');
});

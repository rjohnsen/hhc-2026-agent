'use strict';

// A source-level coverage audit. It deliberately makes no claim about a live
// player's progress, which must be checked in a fresh Story Mode session.
const fs = require('node:fs/promises');
const path = require('node:path');
const {registry} = require('./challenge-registry.cjs');
const {defaultRegistry} = require('./challenge-adapters.cjs');

const RUNTIME_MARKERS = Object.freeze([
 'world/discovery-state.json',
 'world/objective-status.json',
 'world/challenge-status',
 'world/objectives'
]);

function coverage(entries = registry, adapters = defaultRegistry().list()) {
 const byObjective = new Map(adapters.flatMap(adapter => adapter.objectiveIds.map(id => [id, adapter])));
 const objectives = entries.map(entry => {
  const adapter = byObjective.get(entry.objectiveId);
  if (!entry.objectiveId) return {
   objectiveId: null, title: entry.title, status: 'partial',
   reason: 'Orientation has a Story Mode solver, but no fresh end-to-end campaign verification.'
  };
  if (entry.objectiveId === 'objWhetstone') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story challenge and NPC follow-up paths exist; a fresh full-campaign run is unverified.'
  };
  if (entry.objectiveId === 'objHero') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, Expert solver and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objSorting') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, independent technical play and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objSarif') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live source remediation and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objDTMF') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story badge accepts a PIN derived from live audio analysis and Shifty follow-up is wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objSnackey') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story item, live Morse decode, maintenance exploit, vend and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objK8s') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live command injection, Kubernetes API impersonation, Secret retrieval and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objSqlInjection') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live two-owner task recovery and Sparkle follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objRace') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live decryptor investigation, derived-word badge submission and Rose follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objAltar') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story altar entry, seven-glyph prerequisite checks, ship transition and Jewel follow-up are wired; a fresh autonomous campaign run is unverified.'
  };
  if (entry.objectiveId === 'objMicrosoft') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live SOC evidence, 19 objective validations, targeted response, badge submission and Bow follow-up are wired; a fresh full-campaign run is unverified.'
  };
  if (entry.objectiveId === 'objPrinter') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live hardware forensics, authentication, MFA and Piney follow-up are wired; visual evidence and a fresh full-campaign run remain unverified.'
  };
  if (entry.objectiveId === 'objPrishing') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, internal pivot, printer job metadata, QR delivery, OAuth device authorisation, Graph mailbox, badge and Tinsel follow-up are wired; a one-prompt fresh campaign run remains unverified.'
  };
  if (entry.objectiveId === 'objRouter') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story firmware bench, local SquashFS rebuild, root SSH, live FLNK capture, badge and Tangle follow-up are wired; the integrated adapter and one-prompt campaign still need fresh end-to-end verification.'
  };
  if (entry.objectiveId === 'objNemetwiist') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, scoped NemesIIS command execution using an attributed MIT PoC, live coupon configuration, storefront redemption and badge checks are wired; a one-prompt fresh campaign run is unverified. Jared closing dialogue is deferred until endgame.'
  };
  if (entry.objectiveId === 'objNemetwiistSoc') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story case file download, local proxy/Sysmon/DLL/time-zone analysis, five confirmed answers and badge checks are wired; a one-prompt fresh campaign run is unverified. Chris closing dialogue is deferred until endgame.'
  };
  if (entry.objectiveId === 'objReverse') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, live strings and decompilation analysis, guided submissions and NPC follow-up are wired; a fresh Story Mode run is unverified.'
  };
  if (entry.objectiveId === 'objSantaIce') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, technical Gold-record replay and NPC follow-up are wired; a fresh full objective lifecycle remains unverified.'
  };
  if (entry.objectiveId === 'objHHZ') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, owned save import, bounded Tournament play and NPC follow-up are wired; a fresh full objective lifecycle remains unverified.'
  };
  if (entry.objectiveId === 'objPortal') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, nine-level server-accepted Portal route and NPC follow-up are wired; a fresh full objective lifecycle remains unverified.'
  };
  if (entry.objectiveId === 'objJigsaw') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, hidden builder, exposed-key signed result and Eve follow-up are wired; a fresh full objective lifecycle remains unverified.'
  };
  if (entry.objectiveId === 'objBuffer') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, fresh platform reset when needed, nine guided exploit steps and Ginger follow-up are wired; a fresh full objective lifecycle remains unverified.'
  };
  if (entry.objectiveId === 'objFrostLink') return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter?.id || null,
   status: 'partial', reason: 'Story terminal, scoped instance, gateway, support routing, signed maintenance run, FrostGuard repair, PCB and Angel follow-up are wired. A one-prompt fresh full-campaign run remains unverified.'
  };
  if (!adapter) return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: null,
   status: 'missing-adapter', reason: 'No challenge adapter is registered.'
  };
  return {
   objectiveId: entry.objectiveId, title: entry.title, adapterId: adapter.id,
   status: 'ctf-or-specialist-only',
   reason: 'No verified Story Mode discovery, technical solve, NPC return and completion path is integrated.'
  };
 });
 const counts = Object.fromEntries(['partial','ctf-or-specialist-only','missing-adapter'].map(status => [status, objectives.filter(o => o.status === status).length]));
 return {objectiveCount: objectives.length, counts, objectives};
}

async function runtimeMarkers(root) {
 const found = [];
 for (const relative of RUNTIME_MARKERS) {
  try { await fs.access(path.join(root, relative)); found.push(relative); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
 }
 return found;
}

async function report(root = path.resolve(__dirname, '..')) {
 const source = coverage();
 const existingRuntime = await runtimeMarkers(root);
 return {
  status: 'story-campaign-not-yet-autonomous',
  scope: 'source audit; no live browser, player identity or objective state checked',
  ...source,
  existingRuntime,
  freshRunEligible: existingRuntime.length === 0,
  remainingGates: [
   'Authenticate a new player in one borrowed Chrome tab and verify Story Mode with zero completed objectives.',
   'Integrate Story Mode challenge opening, technical execution, NPC return and authoritative completion for every objective.',
   'Run the complete campaign on that account, preserving a trace for each objective and the endgame.'
  ]
 };
}

if (require.main === module) report().then(value => console.log(JSON.stringify(value, null, 2))).catch(error => {
 console.error(error.message); process.exitCode = 1;
});

module.exports = {RUNTIME_MARKERS, coverage, runtimeMarkers, report};

'use strict';

// A short, deterministic first action for OpenCode's /play-story command.
// Its output is inserted into the prompt after the browser has visibly moved.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const sourceRoot = path.resolve(__dirname, '..');
const runFile = path.join(__dirname, 'run.cjs');
let runtimeRoot = sourceRoot;
const stateFile = () => path.join(runtimeRoot, 'runs', 'story-kickoff-state.json');

function configure(baseline) {
 checkBaseline(baseline);
 const playerRoot=path.join(sourceRoot, 'runs', 'players', baseline.playerFingerprint);
 const priorFresh=fs.existsSync(path.join(playerRoot,'world','story-session.json'));
 const fresh=baseline.status === 'story-baseline-candidate' || priorFresh;
 runtimeRoot=fresh?playerRoot:sourceRoot;
 return {kind:fresh?'fresh':'rehearsal',root:runtimeRoot};
}

function mark(status, details = {}) {
 fs.mkdirSync(path.dirname(stateFile()), {recursive: true});
 fs.writeFileSync(stateFile(), JSON.stringify({status, at: new Date().toISOString(), ...details}));
}

function run(args) {
 const result = spawnSync(process.execPath, [runFile, ...args], {
  cwd: sourceRoot, env: {...process.env, HHC_RUNTIME_ROOT: runtimeRoot}, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
 });
 if (result.error) throw result.error;
 if (result.status !== 0) throw Error(`${args.join(' ')} failed: ${(result.stderr || result.stdout).trim().slice(-1200)}`);
 for(const line of result.stdout.split(/\r?\n/))
  if(/^\[(?:Story dialogue \d+|Challenge question|Agent answer, accepted)\] /.test(line))console.log(line);
 return result.stdout;
}

function jsonResult(output) {
 const lines = output.split(/\r?\n/);
 for (let i = lines.length - 1; i >= 0; i--) {
  if (lines[i].trim() !== '{') continue;
  try { return JSON.parse(lines.slice(i).join('\n')); } catch {}
 }
 throw Error('The agent command returned no JSON result');
}

function checkBaseline(baseline) {
 if (!baseline.modeMarkers?.includes('gamemode-normal') || !baseline.playerPresent || !baseline.playerFingerprint)
  throw Error(`Expected a Story Mode player; observed ${baseline.status || 'unknown state'}`);
 return baseline;
}

function checkSession(initialisation, getStatus, kind='rehearsal') {
 if (initialisation.status === 'initialised' && initialisation.kind === kind) return initialisation;
 if (initialisation.status === 'session-already-initialised') {
  const session = getStatus().session;
  if (session?.status === 'session-matched' && session.kind === kind) return session;
  throw Error(`Existing Story session does not match this player: ${session?.status || 'unknown'}`);
 }
 throw Error(`Could not initialise Story ${kind} session: ${initialisation.status || 'unknown'}`);
}

function resumeOrInitialise(kind) {
 const current=jsonResult(run(['campaign','story','status'])).session;
 if(current?.status==='session-matched') {
  if(current.kind!==kind)throw Error(`Existing Story session kind changed: ${current.kind}`);
  return current;
 }
 if(current?.status!=='session-not-initialised')
  throw Error(`Existing Story session cannot be reused: ${current?.status || 'unknown'}`);
 return checkSession(jsonResult(run(['campaign','story','init',...(kind==='rehearsal'?['--rehearsal']:[])])),
  ()=>jsonResult(run(['campaign','story','status'])),kind);
}

function orientationVerified(root) {
 try {
  const record=JSON.parse(fs.readFileSync(path.join(root,'world','objective-status.json'),'utf8'));
  return record['holiday-hack-orientation']?.status==='verified';
 } catch(error) {if(error.code==='ENOENT')return false;throw error;}
}
function heroState(root) {
 try {return JSON.parse(fs.readFileSync(path.join(root,'world','objectives','objHero.json'),'utf8')).state||'unknown';}
 catch(error) {if(error.code==='ENOENT')return 'unknown';throw error;}
}

function main() {
 const baseline = checkBaseline(jsonResult(run(['story', 'preflight'])));
 const context = configure(baseline);
 mark('running', {kind: context.kind});
 const session = resumeOrInitialise(context.kind);
 const scene = jsonResult(run(['inspect']));
 if(context.kind==='fresh'&&orientationVerified(context.root)) {
  const pending=['technical_success','npc_return','completion_check'].includes(heroState(context.root));
  let area=scene.area;
  if(pending&&area==='staging') {
   run(['travel','stagingapproach']);
   area=jsonResult(run(['inspect'])).area;
   if(area!=='approach')throw Error(`Hero follow-up route reached ${area}, expected Castle Approach`);
  }
  if(pending&&area==='approach')run(['navigate','noelboetie-editor-5e58603291']);
  mark('ready',{kind:context.kind,orientationStatus:'previously-verified',area});
  console.log(JSON.stringify({status:'story-kickoff-resumed',sessionKind:session.kind,
   orientationStatus:'previously-verified',area,heroState:heroState(context.root),
   next:'Continue the current objective from saved lifecycle state; do not replay Orientation.'},null,2));
  return;
 }
 let orientationJourney={status:'already-here'};
 if (!['staging','orientation'].includes(scene.area)) {
  orientationJourney=jsonResult(run(['map', 'travel', 'Orientation']));
  if (!['travel-verified', 'already-here'].includes(orientationJourney.status))
   throw Error(`Orientation map journey failed: ${orientationJourney.status || 'unknown'}`);
 }
 const orientation = jsonResult(run(['solve', 'orientation', ...(context.kind==='rehearsal'?['--rehearsal']:[])]));
 if (!(context.kind==='fresh'?orientation.status==='completed':orientation.status==='technical-complete')) {
  mark('blocked', {step: 'orientation', orientationStatus: orientation.status});
  console.log(JSON.stringify({status: 'story-kickoff-blocked', step: 'orientation',
   orientationStatus: orientation.status, reason: orientation.reason || null,
   priorCompleted: context.kind==='rehearsal', freshObjectiveCompletion: false}, null, 2));
  return;
 }
 let journey;
 if (context.kind==='fresh') {
  run(['travel','stagingapproach']);
  const arrived=jsonResult(run(['inspect']));
  if (arrived.area!=='approach') throw Error(`Orientation exit did not reach Castle Approach: ${arrived.area}`);
  journey={status:'exit-verified'};
 } else {
  journey=jsonResult(run(['map', 'travel', 'Castle Approach']));
  if (!['travel-verified', 'already-here'].includes(journey.status))
   throw Error(`Castle Approach map journey failed: ${journey.status || 'unknown'}`);
 }
 const movement = run(['navigate', 'noelboetie-editor-5e58603291']);
 if (!movement.includes('Arrived:')) throw Error('The agent did not verify movement to Noel Boetie');
 mark('ready', {orientationStatus: orientation.status,kind:context.kind});
 console.log(JSON.stringify({status: 'story-kickoff-ready', mode: 'Story',
  priorCompletedCount: baseline.completedObjectiveCount,
  sessionKind: session.kind, orientationStatus: orientation.status,
  orientationPriorCompleted: orientation.priorCompleted === true,
  orientationFreshObjectiveCompletion: orientation.freshObjectiveCompletion === true,
  journey: journey.status,
  movement: 'Reached Noel Boetie in Castle Approach',
  next: context.kind==='fresh'?'Run tabs begin objHero, campaign story objective objHero, then tabs cleanup.':'Run tabs begin objHero, campaign story technical objHero, npc-test objHero, then tabs cleanup.'}, null, 2));
}

if (require.main === module) {
 try {main();} catch (error) {mark('blocked', {step: 'kickoff'});console.error(`Story kickoff blocked: ${error.message}`);process.exitCode = 1;}
}

module.exports = {run, jsonResult, checkBaseline, checkSession, configure, stateFile, orientationVerified};

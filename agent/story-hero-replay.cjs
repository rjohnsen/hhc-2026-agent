'use strict';

const {run, jsonResult, configure, stateFile} = require('./story-kickoff.cjs');
const fs = require('node:fs');
const path = require('node:path');

function checkRehearsal(status) {
 const session = status?.session;
 if (session?.status !== 'session-matched' || session.kind !== 'rehearsal')
  throw Error(`The established-player session is unavailable: ${session?.status || 'unknown'}`);
 return session;
}

function checkStorySession(status,kind) {
 const session=status?.session;
 if(session?.status!=='session-matched'||session.kind!==kind)
  throw Error(`The ${kind} Story session is unavailable: ${session?.status || 'unknown'}`);
 return session;
}

function atNoel(scene) {
 const noel = scene?.npcs?.find(npc => npc.id === 'noelboetie-editor-5e58603291');
 return scene?.area === 'approach' && noel && scene.player &&
  Math.abs(scene.player.x - noel.x) + Math.abs(scene.player.y - noel.y) === 1;
}

function awaitKickoff() {
 const deadline = Date.now() + 300000;
 while (Date.now() < deadline) {
  let kickoff=null;
  try {kickoff=JSON.parse(fs.readFileSync(stateFile(),'utf8'));} catch (error) {if (error.code!=='ENOENT')throw error;}
  if (kickoff?.status==='blocked')throw Error(`Story kickoff blocked at ${kickoff.step || 'unknown step'}: ${kickoff.orientationStatus || 'no technical result'}`);
  if (kickoff?.status==='ready' && Date.now()-Date.parse(kickoff.at)<15*60*1000 && atNoel(jsonResult(run(['inspect'])))) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
 }
 throw Error('The Story kickoff did not finish Orientation and reach Noel in Castle Approach');
}

function main() {
 const context=configure(jsonResult(run(['story','preflight'])));
 const session=checkStorySession(jsonResult(run(['campaign', 'story', 'status'])),context.kind);
 if(context.kind==='fresh') {
  const file=path.join(context.root,'world','objectives','objHero.json');
  let saved=null;
  try{saved=JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
  if(saved?.state==='verified_complete') {
   console.log(JSON.stringify({status:'hero-already-verified',objectiveId:'objHero',freshObjectiveCompletion:false,next:'Continue to the next objective.'},null,2));
   return;
  }
  if(['technical_success','npc_return','completion_check'].includes(saved?.state)) {
   const scene=jsonResult(run(['inspect']));
   if(scene.area!=='approach') {
    console.log(JSON.stringify({status:'hero-followup-pending',objectiveId:'objHero',state:saved.state,area:scene.area,next:'Return to Castle Approach and run campaign story objective objHero.'},null,2));
    return;
   }
   const resumed=jsonResult(run(['campaign','story','objective','objHero']));
   console.log(JSON.stringify({status:resumed.status==='verified-complete'?'hero-followup-verified':'hero-followup-pending',objectiveId:'objHero',resultStatus:resumed.status,lifecycleVerified:resumed.status==='verified-complete',freshObjectiveCompletion:false,next:resumed.status==='verified-complete'?'Continue to the next objective.':'Inspect the NPC follow-up and badge marker.'},null,2));
   return;
  }
 }
 awaitKickoff();
 const scope = jsonResult(run(['tabs', 'status']));
 if (scope.status !== 'no-active-tab-scope')
  throw Error(`Another challenge tab scope is active: ${scope.objectiveId || 'unknown'}`);
 const begun = jsonResult(run(['tabs', 'begin', 'objHero']));
 if (begun.status !== 'tab-scope-started') throw Error(`Could not start Hero tab scope: ${begun.status}`);
 let technical = null, npc = null, focus = null, error = null, cleanup = null;
 try {
  technical = jsonResult(run(['campaign', 'story', context.kind==='fresh'?'objective':'technical', 'objHero']));
  focus = jsonResult(run(['tabs', 'focus']));
  if(context.kind==='rehearsal')npc = jsonResult(run(['campaign', 'story', 'npc-test', 'objHero']));
 } catch (caught) {error = caught.message;}
 finally {
  try {cleanup = jsonResult(run(['tabs', 'cleanup']));}
  catch (caught) {error = `${error || 'Replay finished'}; tab cleanup failed: ${caught.message}`;}
 }
 const summary = {status: error ? 'hero-replay-blocked' : 'hero-replay-finished',
  objectiveId: 'objHero', sessionKind: session.kind,
  priorCompletedCount: session.initialCompletionCount,
  technicalStatus: technical?.status || null,
  serverAccepted: technical?.proof?.serverAccepted === true,
  accuracy: technical?.proof?.accuracy ?? null,
  npcStatus: npc?.status || null,
  freshObjectiveCompletion: context.kind==='fresh' && technical?.status==='verified-complete',
  focusedChallengeTab: focus?.status === 'challenge-tab-focused',
  closedChallengeTabs: cleanup?.closedCount ?? null,
  ...(error ? {error} : {})};
 console.log(JSON.stringify(summary, null, 2));
 if (error) process.exitCode = 1;
}

if (require.main === module) {
 try {main();} catch (error) {console.error(`Hero replay blocked: ${error.message}`);process.exitCode = 1;}
}

module.exports = {checkRehearsal, checkStorySession, atNoel};

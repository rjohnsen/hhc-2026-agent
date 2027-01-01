'use strict';

function objectiveComplete(tokens, objectiveId) {
 return Array.isArray(tokens) && tokens.includes(`${objectiveId}_completed`);
}

async function closeMatchingModal(game, challengeLocation) {
 if (!challengeLocation) return {status: 'no-challenge-location'};
 let expected;
 try { expected = new URL(challengeLocation).origin; }
 catch { return {status: 'invalid-challenge-location'}; }
 const modal = game.locator('.hhc-modal.challenge.visible');
 const modalCount = await modal.count();
 if (modalCount === 0) return {status: 'absent'};
 if (modalCount !== 1) return {status: 'modal-ambiguous'};
 const origins = await modal.locator('iframe').evaluateAll(nodes => nodes.map(node => {
  try { return new URL(node.src).origin; } catch { return null; }
 }));
 if (origins.length !== 1 || origins[0] !== expected) return {status: 'modal-mismatch'};
 const close = modal.locator('button.close-modal-btn');
 if (await close.count() !== 1) return {status: 'close-control-ambiguous'};
 await close.click({timeout: 5000});
 return {status: 'closed'};
}

async function followup(game, {state, navigate, talk, objectiveId, npcPattern,
 challengeLocation = null, rehearsal = false, contactEvenIfComplete = false, record = async () => {}} = {}) {
 if (typeof state !== 'function' || typeof navigate !== 'function' || typeof talk !== 'function')
  return {npcContacted: false, objectiveVerified: false, status: 'story-actions-unavailable'};
 if (challengeLocation) {
  const modal = await closeMatchingModal(game, challengeLocation);
  if (!['closed', 'absent'].includes(modal.status))
   return {npcContacted: false, objectiveVerified: false, status: modal.status};
 }
 const current = await state(game);
 const priorCompleted = objectiveComplete(current.progression?.tokens, objectiveId);
 if (priorCompleted && !rehearsal && !contactEvenIfComplete)
  return {npcContacted: false, objectiveVerified: true, status: 'already-completed', method: 'observed Story Mode objective marker'};
 const npcs = current.npcs.filter(npc => npcPattern.test(npc.id || ''));
 if (npcs.length !== 1)
  return {npcContacted: false, objectiveVerified: false, status: 'npc-not-unique', area: current.area};
 try {
  await navigate(game, npcs[0]);
  const dialogue = await talk(game, npcs[0].id);
  const after = await state(game);
  const verified = objectiveComplete(after.progression?.tokens, objectiveId);
  const contacted = !!dialogue && dialogue.status !== 'blocked' && dialogue.status !== 'error';
  const freshObjectiveCompletion = !priorCompleted && verified;
  await record('story_npc_followup', {objectiveId, npcContacted: contacted, objectiveVerified: verified, priorCompleted, freshObjectiveCompletion, area: after.area});
  return {npcContacted: contacted, objectiveVerified: verified, priorCompleted, freshObjectiveCompletion,
   status: rehearsal && priorCompleted ? 'prior-completion-rehearsal' : contactEvenIfComplete && priorCompleted && verified ? 'prior-completion-contacted' : verified ? 'verified' : 'completion-not-observed',
   method: rehearsal && priorCompleted ? 'NPC dialogue and pre-existing Story Mode objective marker' : 'NPC dialogue and Story Mode objective marker'};
 } catch (error) {
  const result = {npcContacted: false, objectiveVerified: false, status: 'npc-followup-blocked', reason: String(error?.message || error).slice(0, 160)};
  await record('story_npc_followup_failed', {objectiveId, reason: result.reason});
  return result;
 }
}

module.exports = {objectiveComplete, closeMatchingModal, followup};

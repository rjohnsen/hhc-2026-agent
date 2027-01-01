'use strict';

function heroProof(execution) {
 const result = execution?.verification || {};
 const hits = result.hits || {};
 const responses = (execution?.completionResponses || []).map(response => ({
  httpStatus: response.httpStatus,
  success: response.success === true,
  challengeCompleted: response.challengeCompleted === true
 }));
 return {
  song: result.currentSong || null,
  accuracy: Number.isFinite(result.accuracy) ? result.accuracy : null,
  hits: Object.fromEntries(['perfect', 'great', 'good', 'miss'].map(key => [key, Number.isInteger(hits[key]) ? hits[key] : null])),
  autoplayerFired: Number.isInteger(execution?.autoplayer?.fired) ? execution.autoplayer.fired : null,
  serverResponses: responses,
  serverAccepted: responses.some(response => response.httpStatus === 200 && response.success && response.challengeCompleted)
 };
}

function whetstoneProof(execution) {
 const result = execution?.serverResult || {};
 return {
  won: result.won === true,
  humanCorrect: Number.isInteger(result.humanCorrect) ? result.humanCorrect : null,
  totalQuestions: Number.isInteger(result.totalQuestions) ? result.totalQuestions : null,
  humanScore: Number.isFinite(result.humanScore) ? result.humanScore : null,
  highestBotScore: Number.isFinite(result.highestBotScore) ? result.highestBotScore : null,
  knowledgeSource: execution?.knowledgeSource || null,
  npcFollowupStatus: execution?.followup?.status || null,
  priorCompleted: execution?.priorCompleted === true,
  freshObjectiveCompletion: execution?.freshObjectiveCompletion === true,
  rounds: Array.isArray(execution?.rounds) ? execution.rounds.map(round => ({
   attempt: round.attempt, status: round.status,
   knownAtStart: round.knownAtStart, knownAtEnd: round.knownAtEnd,
   serverWon: round.serverWon === true
  })) : []
 };
}

function sortingProof(execution) {
 return {
  won: execution?.won === true,
  attempts: Number.isInteger(execution?.attempts) ? execution.attempts : null,
  turns: Number.isInteger(execution?.turns) ? execution.turns : null,
  correct: Number.isInteger(execution?.correct) ? execution.correct : null,
  decisionCount: Array.isArray(execution?.decisions) ? execution.decisions.length : null,
  classifiedLive: Array.isArray(execution?.decisions) ? execution.decisions.filter(decision => decision.basis === 'semantic-classification').length : null,
  knowledgeSource: execution?.knowledgeSource || null,
  priorCompletion: execution?.priorCompletion === true
 };
}

function sarifProof(execution) {
 return {
  success: execution?.success === true,
  httpStatus: Number.isInteger(execution?.httpStatus) ? execution.httpStatus : null,
  passed: Array.isArray(execution?.passed) ? execution.passed.filter(item => typeof item === 'string').slice(0, 3) : [],
  originalHash: execution?.originalHash || null,
  fixedHash: execution?.fixedHash || null
 };
}

function dtmfProof(execution) {
 const analysis=execution?.analysis||{};
 return {
  audioSha256: typeof analysis.audioSha256==='string' ? analysis.audioSha256 : null,
  sampleRate: Number.isInteger(analysis.sampleRate) ? analysis.sampleRate : null,
  duration: Number.isFinite(analysis.duration) ? analysis.duration : null,
  eventCount: Array.isArray(analysis.events) ? analysis.events.length : null,
  frequencies: Array.isArray(analysis.events) ? analysis.events.map(event=>({low:event.low,high:event.high})) : [],
  badgeSubmissionStatus: execution?.submission?.status||null,
  priorCompleted: execution?.priorCompleted===true
 };
}

function snackeyProof(execution){
 return {
  ticketObserved:execution?.ticketObserved===true,
  morseSymbolCount:Number.isInteger(execution?.morseSymbolCount)?execution.morseSymbolCount:null,
  baselineDenied:execution?.baselineDenied===true,
  preferencesAccepted:execution?.preferencesAccepted===true,
  vaultUnlocked:execution?.vaultUnlocked===true,
  panelState:execution?.panelState||null,
  priorCompleted:execution?.priorCompleted===true,
  serviceFlagLength:Number.isInteger(execution?.serviceFlagLength)?execution.serviceFlagLength:null,
  vendCodeLength:Number.isInteger(execution?.vendCodeLength)?execution.vendCodeLength:null
 };
}

function kubernetesProof(execution){
 return {
  baselineObserved:execution?.baselineObserved===true,
  shellMarkerObserved:execution?.shellMarkerObserved===true,
  uid:Number.isInteger(execution?.uid)?execution.uid:null,
  tokenMountObserved:execution?.tokenMountObserved===true,
  apiReviewComplete:execution?.apiReviewComplete===true,
  impersonationTarget:execution?.impersonationTarget||null,
  secretListObserved:execution?.secretListObserved===true,
  secretCount:Number.isInteger(execution?.secretCount)?execution.secretCount:null,
  flagFormatVerified:execution?.flagFormatVerified===true,
  flagSha256:execution?.flagSha256||null,
  badgeSubmissionStatus:execution?.submission?.status||null,
  priorCompleted:typeof execution?.priorCompleted==='boolean'?execution.priorCompleted:null
 };
}

function reversingProof(execution){
 return {
  submitted:Number.isInteger(execution?.submitted)?execution.submitted:null,
  completed:Number.isInteger(execution?.completed)?execution.completed:null,
  knowledgeSource:execution?.knowledgeSource||null,
  sourceHashes:execution?.sourceHashes||null,
  priorCompleted:typeof execution?.priorCompleted==='boolean'?execution.priorCompleted:null
 };
}

module.exports = {heroProof, whetstoneProof, sortingProof, sarifProof, dtmfProof, snackeyProof, kubernetesProof, reversingProof};

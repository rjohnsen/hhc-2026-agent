'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {parseDiscovery,parseHashEvidence,parsePlaintext}=require('./race-condition-solver.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');
test('race discovery requires distinct approved and unapproved encrypted files',()=>{assert.equal(parseDiscovery('HHC_APPROVED=file1.enc\nHHC_TARGET=file5.enc\nHHC_FILE_COUNT=5').valid,true);assert.equal(parseDiscovery('HHC_APPROVED=file1.enc\nHHC_TARGET=file1.enc\nHHC_FILE_COUNT=5').valid,false);});
test('race hash evidence requires matching SHA-256 values',()=>{const hash='a'.repeat(64);assert.equal(parseHashEvidence(`HHC_OBSERVED_HASH=${hash}\nHHC_CALCULATED_HASH=${hash}`).verified,true);assert.equal(parseHashEvidence(`HHC_OBSERVED_HASH=${hash}\nHHC_CALCULATED_HASH=${'b'.repeat(64)}`).verified,false);});
test('race plaintext is derived from captured decryptor output',()=>{const value=Buffer.from('=== Santa Secure Decryptor ===\nDecrypting...\nindependent-word\nDone.').toString('base64');assert.deepEqual(parsePlaintext(`HHC_RACE_OUTPUT=${value}`),{plaintext:'independent-word',outputLines:4});assert.equal(parsePlaintext('HHC_RACE_OUTPUT=bad!'),null);});
test('Race Story route requires the Kings Chamber terminal and Rose',async()=>{
 const adapter=defaultRegistry().forObjective('objRace');
 const scene={area:'kings',terminals:[{id:'termRace'}],npcs:[{id:'rosemold'}]};
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,terminals:[]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',hash:{verified:true},recovery:{plaintextRecovered:true},submission:{status:'answer-unverified'}})).verified,false);
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',hash:{verified:true},recovery:{plaintextRecovered:true},submission:{status:'accepted'}})).verified,true);
});

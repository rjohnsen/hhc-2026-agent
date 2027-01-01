'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {POLLUTION_PAYLOAD,MORSE,parseTicketCode,decodeMorseSpans}=require('./snackey-solver.cjs');

test('SN4CK3Y pollution payload tests the special prototype key',()=>{
 const parsed=JSON.parse(POLLUTION_PAYLOAD);
 assert.equal(Object.hasOwn(parsed,'__proto__'),true);
 assert.equal(parsed['__proto__'].isAdmin,true);
 assert.equal(Object.getPrototypeOf(parsed),Object.prototype);
});

test('ticket code is read from the item description rather than from other numbers',()=>{
 const description='Crumpled 5N4CK3Y Ticket: ADMIT ONE, ONE (1) FREE VEND. Someone scrawled 1337 across it in blue marker.';
 assert.equal(parseTicketCode(description),'1337');
 assert.throws(()=>parseTicketCode('No ticket code present'),/unique code/);
});

test('service flag is decoded from observed Morse timings',()=>{
 const unit=92,spans=[];
 for(const character of 'Y0UR4'){
  for(const symbol of MORSE[character]){spans.push({on:true,ms:symbol==='-'?unit*3:unit});spans.push({on:false,ms:unit});}
  spans.push({on:false,ms:unit*3});
 }
 assert.equal(decodeMorseSpans(spans,unit).text,'Y0UR4');
 assert.throws(()=>decodeMorseSpans([{on:true,ms:92}],92),/bounded service flag/);
});

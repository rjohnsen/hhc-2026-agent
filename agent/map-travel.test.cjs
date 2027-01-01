'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readMapPins, selectPin, openMap} = require('./map-travel.cjs');

function pin(label, ...classes) {
 return {textContent: label, classList: {contains: value => classes.includes(value)}, disabled: false};
}

test('map reader identifies visited and locked destinations from live-style classes', () => {
 const doc = {querySelectorAll: () => [pin('Orientation', 'is-current'),
  pin('Castle Approach', 'is-visited'), pin('???', 'is-undiscovered')]};
 const pins = readMapPins(doc);
 assert.equal(pins[0].current, true);
 assert.equal(selectPin(pins, 'Castle Approach').status, 'selected');
 assert.equal(selectPin(pins, '???').status, 'destination-locked');
 assert.equal(selectPin(pins, 'Unknown').status, 'pin-not-unique');
});

test('map navigation exits an open achievement badge before opening the map', async () => {
 const actions=[];let reads=0;
 const page={
  evaluate:async()=>reads++===0?'achievement':false,
  locator:selector=>{
   if(selector==='.badge a[href="/"]')return {filter:()=>({count:async()=>1,click:async()=>actions.push('exit-badge')})};
   if(selector==='a.settings.profile-btn[title=Map]')return {count:async()=>1,getAttribute:async()=>'/badge?section=map',click:async()=>actions.push('open-map')};
   if(selector==='button.hhc-map-pin')return {first:()=>({waitFor:async()=>actions.push('map-ready')})};
   throw Error(`Unexpected selector ${selector}`);
  }
 };
 assert.deepEqual(await openMap(page),{status:'open'});
 assert.deepEqual(actions,['exit-badge','open-map','map-ready']);
});

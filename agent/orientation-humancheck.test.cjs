'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {humanControlChoices} = require('./orientation.cjs');

test('HumanCHECK ARIA checkbox button uses click, not Playwright check()', () => {
  const frame = {
    getByRole: (role, options) => ({and: (other) => ({ role, options, other })}),
    locator: (selector) => ({selector, filter: (options) => ({selector,options})})
  };
  const choices = humanControlChoices(frame);
  assert.equal(choices[0].method, 'click');
  assert.equal(choices[0].loc.role, 'checkbox');
  assert.equal(choices[0].loc.other.selector, 'button[role="checkbox"]');
  assert.equal(choices[1].method, 'check');
  assert.equal(choices[1].loc.selector, 'input[type="checkbox"]');
  assert.equal(choices[2].method, 'click');
});

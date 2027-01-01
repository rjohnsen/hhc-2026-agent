'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {combineAnswers} = require('./challenge-orchestrator.cjs');

test('independent Whetstone mode excludes archived writeup answers', () => {
 const learnt = {'live question': 'live answer'};
 const archived = {'archived question': 'archived answer'};
 assert.deepEqual(combineAnswers('solve', learnt, archived, 'deny'), learnt);
 assert.deepEqual(combineAnswers('learn', learnt, archived, 'allow'), learnt);
 assert.deepEqual(combineAnswers('solve', learnt, archived, 'allow'), {...archived, ...learnt});
 assert.throws(() => combineAnswers('solve', learnt, archived, 'unknown'), /reference policy/);
});

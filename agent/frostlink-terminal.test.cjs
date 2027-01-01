'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {programIds,tailCalls}=require('./frostlink-terminal.cjs');

test('FrostGuard verification resolves live program IDs and little-endian tail calls',()=>{
 const ids=programIds('41: tracepoint name ice_hide_fs\n42: tracepoint name fg_fs_audit\n43: tracepoint name fg_net_audit');
 const before=tailCalls('key: 01 00 00 00  value: 29 00 00 00\nkey: 02 00 00 00  value: 2b 00 00 00');
 const after=tailCalls('key: 01 00 00 00  value: 2a 00 00 00\nkey: 02 00 00 00  value: 2b 00 00 00');
 assert.equal(before.get(1),ids.get('ice_hide_fs'));
 assert.equal(before.get(2),ids.get('fg_net_audit'));
 assert.equal(after.get(1),ids.get('fg_fs_audit'));
 assert.equal(after.get(2),ids.get('fg_net_audit'));
});

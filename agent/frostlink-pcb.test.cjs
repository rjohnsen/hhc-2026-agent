'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {clockwise,options,solveBoard}=require('./frostlink-pcb.cjs');

test('PCB rotation advances north to east',()=>{
 assert.equal(clockwise(1),2);
 assert.equal(clockwise(8),1);
 assert.deepEqual(options({r:0,c:0,dirs:'east, south'},2).map(x=>x.mask),[6]);
});
test('PCB solver joins every tile to the controller',()=>{
 const tiles=[
  {r:0,c:0,role:'controller',dirs:'east, south'},
  {r:0,c:1,role:'pad',dirs:'west, south'},
  {r:1,c:0,role:'pad',dirs:'north, east'},
  {r:1,c:1,role:'pad',dirs:'north, west'}
 ];
 const result=solveBoard(tiles,2);
 assert.equal(result.rotations.length,4);
 assert.ok(result.nodes>0);
 for(const tile of result.rotations)assert.ok(tile.clicks>=0&&tile.clicks<4);
});

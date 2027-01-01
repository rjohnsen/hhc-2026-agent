'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {apply}=require('./floor-hazards.cjs');

test('fallpit floor fixtures are removed from the navigation grid',()=>{
 const scene={rows:['111','111'],origin:{x:1,y:1},fixtures:{floor:[
  {x:0,y:0,style:'floors/fallpit.jpg'},
  {x:1,y:0,style:'floors/pyramid_512.png'}
 ]}};
 const result=apply(scene);
 assert.deepEqual(result.rows,['111','1 1']);
 assert.deepEqual(result.floorMask,{source:'redux-floor-fixtures',removed:1,kept:5});
});

test('ordinary floors and scenes without floor fixtures are unchanged',()=>{
 const scene={rows:['11'],origin:{x:0,y:0},fixtures:{floor:[{x:0,y:0,style:'floors/stone.png'}]}};
 const result=apply(scene);
 assert.deepEqual(result.rows,scene.rows);
 assert.equal(result.floorMask,null);
});

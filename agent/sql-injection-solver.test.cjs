'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateRows,LOGIN_PASSWORD,SEARCH_PAYLOAD,recoverRows,login}=require('./sql-injection-solver.cjs');
const {defaultRegistry}=require('./challenge-adapters.cjs');

test('SQL payloads remain exact and bounded',()=>{assert.equal(LOGIN_PASSWORD,"') OR 1=1 --");assert.equal(SEARCH_PAYLOAD,"' OR 1--");});
test('row evidence requires complete records from at least two users',()=>{const rows=[{id:1,item:'one',item_order:1,user_id:1},{id:2,item:'two',item_order:1,user_id:2}];assert.deepEqual(validateRows(rows),{valid:true,rowCount:2,userCount:2,userIds:[1,2]});assert.equal(validateRows(rows.slice(0,1)).valid,false);assert.equal(validateRows([{...rows[0],item:null},rows[1]]).valid,false);});
test('row evidence does not return todo text',()=>{const evidence=validateRows([{id:1,item:'sensitive challenge value',item_order:1,user_id:1},{id:2,item:'other',item_order:1,user_id:2}]);assert.equal(JSON.stringify(evidence).includes('sensitive'),false);});
test('SQL read retries a transient post-login denial before classifying the rows',async()=>{
 let calls=0;
 const frame={evaluate:async()=>++calls===1?{ok:false,status:403,contentType:'application/json',body:'{}'}:
  {ok:true,status:200,contentType:'application/json',body:JSON.stringify([{id:1,item:'a',item_order:1,user_id:1},{id:2,item:'b',item_order:1,user_id:2}])}};
 assert.equal((await recoverRows(frame)).status,'both-lists-recovered');
 assert.equal(calls,2);
});
test('SQL login does not mistake a redirect back to the login form for authentication',async()=>{
 const username={count:async()=>1,fill:async()=>{},waitFor:async()=>{throw Error('login form remained')}};
 const frame={url:()=> 'https://sqli.2026.holidayhackchallenge.com/',
  locator:selector=>selector.includes('username')?username:selector.includes('password')?{count:async()=>1,fill:async()=>{}}:{count:async()=>1,click:async()=>{}},
  waitForNavigation:async()=>{}};
 assert.equal((await login(frame)).status,'login-rejected');
});
test('SQL Story route requires the Antechamber terminal and Sparkle',async()=>{
 const adapter=defaultRegistry().forObjective('objSqlInjection');
 const scene={area:'antechamber',terminals:[{id:'termSqlInjection'}],npcs:[{id:'sparkleredberry-editor-4a8bc4ded0'}]};
 assert.equal(adapter.capabilities.storyPath,true);
 assert.equal((await adapter.discover({game:{},state:async()=>scene})).status,'found');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,npcs:[]})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.discover({game:{},state:async()=>({...scene,area:'gallery'})})).status,'story-surfaces-not-unique');
 assert.equal((await adapter.verifyTechnicalCompletion({status:'technical-complete',evidence:{userCount:1}})).verified,false);
});

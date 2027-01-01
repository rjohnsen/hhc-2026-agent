'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {keyFor,encodeSeal,decodeSeal,rewrite,completion,options}=require('./portal-consistent-level11.cjs');
const enc=new TextEncoder();function vi(n){let a=[];do{let b=n&127;n=Math.floor(n/128);if(n)b|=128;a.push(b)}while(n);return Uint8Array.from(a)}const cat=a=>Uint8Array.from(a.flatMap(x=>Array.from(x)));function f(n,b){return cat([vi(8*n+2),vi(b.length),b])};
test('same coordinates with new token and index',()=>{const p={x:-7.451,y:49.206,z:-21.418,radius:4},s=encodeSeal('0:1',0,p);assert.deepEqual(decodeSeal('10:1',10,encodeSeal('10:1',10,decodeSeal('0:1',0,s))),p)});
test('seal changes when level changes',()=>{assert.notDeepEqual(encodeSeal('0:1',0,{x:1,y:2,z:3,radius:4}),encodeSeal('10:1',10,{x:1,y:2,z:3,radius:4}))});
test('key depends on token and level',()=>{assert.notEqual(keyFor('0:1',0),keyFor('10:1',9))});
test('reject broken seal',()=>assert.throws(()=>decodeSeal('0:1',0,{m:0,v:[1,2,3],r:1})));
test('rewrite updates both token and seal preserving coordinates',()=>{const p={x:0.04,y:4.278,z:-17.047,radius:4};const old='0:1',js=enc.encode(JSON.stringify({level_index:0,level_count:9,seal:encodeSeal(old,0,p),progress_token:'dummy'}));const ws=cat([f(2,enc.encode(old)),f(3,enc.encode('__level_state__')),f(10,js)]);const packet=f(12,ws);const r=rewrite(packet);assert.equal(r.status,'modified');assert.deepEqual(r.exit,p);assert.equal(r.newToken,'10:1');assert.equal(r.progressTokenPresent,true);assert.notDeepEqual(r.bytes,packet)});
test('completion packet is bounded',()=>{const b=completion('10:1',{x:1,y:2,z:3});assert.ok(b.length<200);assert.equal(b[0],0x82);assert.equal(b[1],1)});
test('default is dry run',()=>{const x=options([]);assert.equal(x.active,false);assert.equal(x.completion,false)});
const {isNavigationContextError,installInPage}=require('./portal-consistent-level11.cjs');
test('recognizes destroyed execution context during Portal navigation',()=>{
 assert.equal(isNavigationContextError(new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation')),true);
 assert.equal(isNavigationContextError(new Error('socket closed')),false);
});
test('bootstrap allows standalone post-navigation hook',()=>{
 const src=String(installInPage);
 assert.match(src,/allowStandalone=false/);
 assert.match(src,/!old\?\.installed&&!allowStandalone/);
});

const vm=require('node:vm');
test('standalone installer works with no previous WorldSync hook',()=>{
 const context={window:{},WebSocket:{OPEN:1,CONNECTING:0,prototype:{send(){}}},TextDecoder,Uint8Array,Date};
 const res=vm.runInNewContext('('+String(installInPage)+')({active:true,allowStandalone:true})',context);
 assert.equal(res.ok,true);
 assert.equal(context.window.__hhcConsistentLevel11.installed,true);
});
test('installer refuses open previous room without throwing',()=>{
 const context={window:{__hhcWorldSyncProbe:{installed:true,observedSocket:{readyState:1}}},WebSocket:{OPEN:1,CONNECTING:0,prototype:{send(){}}},TextDecoder,Uint8Array,Date};
 const res=vm.runInNewContext('('+String(installInPage)+')({active:true,allowStandalone:true})',context);
 assert.equal(res.ok,false);
 assert.match(res.reason,/old room is still open/);
});

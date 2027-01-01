'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {ChallengeSessionManager,trusted,safeLocation,allowedFrame}=require('./challenge-session.cjs');
const gameURL='https://2026.holidayhackchallenge.com/';
function fakePage(url,extraFrames=[]){const p=new EventEmitter();p._url=url;p.url=()=>p._url;p.setURL=u=>{p._url=u;p.emit('framenavigated',p.mainFrame());};p.isClosed=()=>false;p.mainFrame=()=>()=>{};const main={url:()=>p._url};p.mainFrame=()=>main;p.frames=()=>[main,...extraFrames.map(u=>({url:()=>u}))];return p;}
function fixture(){const ctx=new EventEmitter();const game=fakePage(gameURL,['https://orientation.2026.holidayhackchallenge.com/?secret=42']);const unrelated=fakePage('https://example.com/');let pages=[game,unrelated];ctx.pages=()=>pages;game.context=()=>ctx;return {ctx,game,unrelated,add:p=>{pages.push(p);ctx.emit('page',p);game.emit('popup',p);}};}
test('only HHC 2026 subdomains and game are trusted',()=>{
 for(const u of [gameURL,'https://orientation.2026.holidayhackchallenge.com/?tokens=secret','https://abc.gx.holidayhackchallenge.com/access/?token=one'])assert.equal(trusted(u),true);
 for(const u of ['https://holidayhackchallenge.com','https://evilholidayhackchallenge.com','https://orientation.2026.holidayhackchallenge.com.evil.net','http://orientation.2026.holidayhackchallenge.com/'])assert.equal(trusted(u),false);
 assert.equal(safeLocation('https://abc.gx.holidayhackchallenge.com/access/?tokens=secret#fragment'),'https://abc.gx.holidayhackchallenge.com/access/');
 assert.equal(allowedFrame({url:()=> 'about:blank'},fakePage(gameURL)),true);
});
test('manager observes existing iframe and newly opened popup, excludes unrelated tab',async()=>{
 const {game,add}=fixture();const events=[];const m=new ChallengeSessionManager(game,{objectiveId:'objOrientation',record:async(...args)=>events.push(args)});await m.start();
 assert.equal(m.snapshot().length,1);
 assert.equal(m.frames().length,2);
 const found=await m.waitForFrame({timeoutMs:10});assert.equal(found.location,'https://orientation.2026.holidayhackchallenge.com/');
 const popup=fakePage('about:blank');add(popup);popup.setURL('https://frostlink-abc.gx.holidayhackchallenge.com/access/?id=secret');
 assert.equal(m.snapshot().length,2);assert.equal(m.snapshot()[1].preexisting,false);
 assert.ok(events.some(([t,d])=>t==='challenge_tab_observed'&&d.location==='https://frostlink-abc.gx.holidayhackchallenge.com/access/'));
 await m.stop();assert.equal(m.running,false);assert.equal(game.listenerCount('popup'),0);
});
test('manager never adopts unrelated popups, even if already open',async()=>{
 const {game,add}=fixture();const m=new ChallengeSessionManager(game);await m.start();add(fakePage('https://google.com/'));assert.equal(m.snapshot().length,1);await m.stop();
});
test('new trusted popup and its nested child take focus without focusing baseline tabs',async()=>{
 const {game,add}=fixture();const focused=[];game.bringToFront=async()=>focused.push('game');
 const m=new ChallengeSessionManager(game);await m.start();
 const gate=fakePage('about:blank');gate.bringToFront=async()=>focused.push('gate');add(gate);
 gate.setURL('https://gatexor.2026.holidayhackchallenge.com/timey-whimey');
 const child=fakePage('https://demo.gx.holidayhackchallenge.com/');child.bringToFront=async()=>focused.push('child');add(child);
 await Promise.resolve();assert.deepEqual(focused,['gate','child']);await m.stop();
});
test('ambiguous matching frames fail closed',async()=>{
 const {game,add}=fixture();const m=new ChallengeSessionManager(game);await m.start();add(fakePage('https://orientation.2026.holidayhackchallenge.com/'));await assert.rejects(()=>m.waitForFrame({timeoutMs:10}),/Ambiguous/);await m.stop();
});
test('link activation refuses unknown selectors, untrusted hosts, or same-tab links',async()=>{
 const {game}=fixture();const m=new ChallengeSessionManager(game);await m.start();
 let didClick=false;
 const configure=attrs=>game.locator=()=>({count:async()=>1,first:()=>({evaluate:async()=>attrs,click:async()=>{didClick=true;}})});
 configure({tag:'A',href:'https://evil.com/',target:'_blank'});
 await assert.rejects(()=>m.activateLink({selector:'a[href]'}),/non-challenge/);
 configure({tag:'A',href:'https://x.gx.holidayhackchallenge.com/',target:null});
 await assert.rejects(()=>m.activateLink({selector:'a[href]'}),/not confirmed/);
 assert.equal(didClick,false);await m.stop();
});
test('external link activation only uses user-visible click and adopts new tab',async()=>{
 const {game,add}=fixture();const events=[];const m=new ChallengeSessionManager(game,{objectiveId:'objFrostLink',record:async(...args)=>events.push(args)});await m.start();
 game.locator=()=>({count:async()=>1,first:()=>({evaluate:async()=>({tag:'A',href:'https://demo.gx.holidayhackchallenge.com/access/?id=secret',target:'_blank'}),click:async()=>add(fakePage('https://demo.gx.holidayhackchallenge.com/access/?id=secret'))})});
 const opened=await m.activateLink({selector:'a.challenge-link',expectedHostname:'demo.gx.holidayhackchallenge.com'});
 assert.equal(opened.url().includes('secret'),true);assert.ok(events.some(([t,d])=>t==='challenge_link_opened'&&!JSON.stringify(d).includes('secret')));
 await m.stop();
});

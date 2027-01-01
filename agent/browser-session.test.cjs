'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {originOf,pagesForOrigin,requireSinglePage,attach,MAIN_ORIGIN}=require('./browser-session.cjs');

const page=url=>({url:()=>url});
const browser=(groups)=>({contexts:()=>groups.map(pages=>({pages:()=>pages}))});

test('origin parsing fails closed',()=>{
 assert.equal(originOf('not a URL'),null);
 assert.equal(originOf(MAIN_ORIGIN+'/game'),MAIN_ORIGIN);
});

test('selects only the exact main origin across contexts',()=>{
 const wanted=page(MAIN_ORIGIN+'/');
 const b=browser([[page('https://example.com/')],[wanted,page('https://portal.2026.holidayhackchallenge.com/')]]);
 assert.deepEqual(pagesForOrigin(b,MAIN_ORIGIN),[wanted]);
 assert.equal(requireSinglePage(b),wanted);
});

test('ambiguous or missing game tabs fail closed',()=>{
 assert.throws(()=>requireSinglePage(browser([[]])),/found 0/);
 assert.throws(()=>requireSinglePage(browser([[page(MAIN_ORIGIN),page(MAIN_ORIGIN+'/other')]])),/found 2/);
});

test('borrowed session exposes no browser close operation',async()=>{
 const b=browser([[page(MAIN_ORIGIN)]]);
 const chromium={connectOverCDP:async endpoint=>{assert.equal(endpoint,'http://test:9222');return b;}};
 const session=await attach({endpoint:'http://test:9222',chromium});
 assert.equal(session.ownership,'borrowed');
 assert.equal(session.mainPage().url(),MAIN_ORIGIN);
 assert.equal(Object.hasOwn(session,'close'),false);
});


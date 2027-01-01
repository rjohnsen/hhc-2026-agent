'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {orientationFrames,verifyChoices}=require('./orientation.cjs');

test('only includes orientation frame and its safe nested child, excludes unrelated frames',()=>{
 const frame=(url,children=[])=>({url:()=>url,childFrames:()=>children});
 const nested=frame('about:blank');
 const thirdParty=frame('https://example.org/captcha');
 const orientation=frame('https://orientation.2026.holidayhackchallenge.com/?challenge=termOrientation',[nested,thirdParty]);
 const unrelated=frame('https://example.org/');
 const manager={frames:()=>[{frame:orientation},{frame:unrelated}]};
 assert.deepEqual(orientationFrames(null,manager),[orientation,nested]);
});
test('VERIFY candidate selectors cover buttons, custom role buttons, and submit inputs',()=>{
 const locators=[];
 const makeLoc=name=>({name,filter:({hasText})=>{locators.push(['filter',name,String(hasText)]);return makeLoc(name);}});
 const frame={getByRole:(r,o)=>{locators.push(['role',r,String(o.name)]);return makeLoc('role');},getByText:r=>{locators.push(['text',String(r)]);return makeLoc('text');},locator:s=>{locators.push(['css',s]);return makeLoc('css');}};
 assert.equal(verifyChoices(frame).length,5);
 assert.ok(locators.some(x=>x[0]==='css'&&x[1].includes('input[type="submit"]')));
 assert.ok(locators.some(x=>x[0]==='role'&&x[1]==='button'));
});

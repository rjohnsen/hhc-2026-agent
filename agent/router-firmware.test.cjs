'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crc32,parseContainer,buildContainer}=require('./router-firmware.cjs');

test('FRST build and parse verify payload length, CRC32 and version',()=>{
 const payload=Buffer.concat([Buffer.from('hsqs'),Buffer.from('fixture data')]);
 const container=buildContainer(payload,1);
 assert.equal(container.length,payload.length+16);
 assert.equal(parseContainer(container).version,1);
 assert.deepEqual(parseContainer(container).payload,payload);
 assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
});
test('FRST rejects a changed payload and a truncated image',()=>{
 const image=buildContainer(Buffer.from('hsqs fixture'));
 const changed=Buffer.from(image);changed[20]^=1;
 assert.throws(()=>parseContainer(changed),/CRC32/);
 assert.throws(()=>parseContainer(image.subarray(0,-1)),/length/);
});

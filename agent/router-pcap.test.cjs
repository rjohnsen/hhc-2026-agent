'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { decodeFlnk,udpPayloadFromEthernet,parseClassicPcap } = require('./router-pcap.cjs');

test('decodeFlnk decrypts an AES-256-CBC FrostLink packet', () => {
  const key = Buffer.alloc(32, 0x42);
  const iv = Buffer.alloc(16, 0x24);
  const payload = { recipient: 'ALL', directive: 'frostlink{test}' };
  const plaintext = Buffer.from(JSON.stringify(payload));
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const header = Buffer.alloc(32);
  header.write('FLNK');
  header.writeUInt16LE(1, 4);
  header.writeUInt16LE(3, 6);
  header.writeBigUInt64LE(1234n, 8);
  iv.copy(header, 16);

  assert.deepEqual(decodeFlnk(key, Buffer.concat([header, encrypted])), {
    version: 1,
    messageType: 3,
    timestamp: 1234,
    payload,
  });
});

test('decodeFlnk ignores unrelated UDP payloads', () => {
  assert.equal(decodeFlnk(Buffer.alloc(32), Buffer.from('not FrostLink')), null);
});

test('Ethernet packet extraction returns the UDP application payload',()=>{
 const data=Buffer.from('FLNK-example');
 const frame=Buffer.alloc(14+20+8+data.length);
 frame.writeUInt16BE(0x0800,12);frame[14]=0x45;frame[14+9]=17;
 frame.writeUInt16BE(8+data.length,14+20+4);data.copy(frame,14+20+8);
 assert.deepEqual(udpPayloadFromEthernet(frame),data);
 const pcap=Buffer.alloc(24+16+frame.length);pcap.writeUInt32LE(0xa1b2c3d4,0);pcap.writeUInt32LE(1,20);
 pcap.writeUInt32LE(frame.length,24+8);frame.copy(pcap,24+16);
 assert.deepEqual(parseClassicPcap(pcap),[frame]);
});

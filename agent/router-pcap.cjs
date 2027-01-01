'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

function parseClassicPcap(buffer) {
  if (buffer.length < 24 || buffer.readUInt32LE(0) !== 0xa1b2c3d4) {
    throw new Error('Expected a little-endian classic PCAP file');
  }
  const linkType = buffer.readUInt32LE(20);
  if (linkType !== 276 && linkType !== 1) throw new Error(`Expected Linux cooked v2 (276) or Ethernet (1), got ${linkType}`);
  const packets = [];
  for (let offset = 24; offset + 16 <= buffer.length;) {
    const capturedLength = buffer.readUInt32LE(offset + 8);
    const start = offset + 16;
    const end = start + capturedLength;
    if (end > buffer.length) throw new Error('Truncated PCAP packet');
    packets.push(buffer.subarray(start, end));
    offset = end;
  }
  return packets;
}

function udpPayloadFromSll2(frame) {
  const ip = 20; // Linux cooked v2 header
  if (frame.length < ip + 20 || frame[ip] >> 4 !== 4) return null;
  const ihl = (frame[ip] & 0x0f) * 4;
  if (frame[ip + 9] !== 17 || frame.length < ip + ihl + 8) return null;
  const udp = ip + ihl;
  const length = frame.readUInt16BE(udp + 4);
  return frame.subarray(udp + 8, Math.min(frame.length, udp + length));
}

function udpPayloadFromEthernet(frame) {
  if (frame.length < 34 || frame.readUInt16BE(12) !== 0x0800) return null;
  return udpPayloadFromIp(frame, 14);
}

function udpPayloadFromIp(frame, ip) {
  if (frame.length < ip + 20 || frame[ip] >> 4 !== 4) return null;
  const ihl = (frame[ip] & 0x0f) * 4;
  if (frame[ip + 9] !== 17 || frame.length < ip + ihl + 8) return null;
  const udp = ip + ihl;
  const length = frame.readUInt16BE(udp + 4);
  return frame.subarray(udp + 8, Math.min(frame.length, udp + length));
}

function decodeFlnk(key, datagram) {
  if (datagram.length < 48 || datagram.subarray(0, 4).toString('ascii') !== 'FLNK') return null;
  const version = datagram.readUInt16LE(4);
  const messageType = datagram.readUInt16LE(6);
  const timestamp = Number(datagram.readBigUInt64LE(8));
  const iv = datagram.subarray(16, 32);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  const plaintext = Buffer.concat([decipher.update(datagram.subarray(32)), decipher.final()]);
  return { version, messageType, timestamp, payload: JSON.parse(plaintext.toString('utf8')) };
}

function decodeCapture(pcapPath, keyPath) {
  const key = fs.readFileSync(keyPath);
  if (key.length !== 32) throw new Error(`Expected a 32-byte AES key, got ${key.length}`);
  const pcap=fs.readFileSync(pcapPath),linkType=pcap.readUInt32LE(20);
  return parseClassicPcap(pcap)
    .map(frame=>linkType===1?udpPayloadFromEthernet(frame):udpPayloadFromSll2(frame))
    .filter(Boolean)
    .map(packet => decodeFlnk(key, packet))
    .filter(Boolean);
}

if (require.main === module) {
  const [pcapPath, keyPath] = process.argv.slice(2);
  if (!pcapPath || !keyPath) throw new Error('Usage: node agent/router-pcap.cjs <capture.pcap> <uplink.key>');
  const decoded=decodeCapture(pcapPath,keyPath);
  if(process.argv.includes('--summary')){
    const broadcasts=decoded.filter(packet=>packet.payload?.recipient==='ALL'&&typeof packet.payload.directive==='string');
    console.log(JSON.stringify({packets:decoded.length,broadcasts:broadcasts.length,distinctDirectives:new Set(broadcasts.map(packet=>packet.payload.directive)).size,validFlagShape:broadcasts.every(packet=>/^frostlink\{[^{}]+\}$/.test(packet.payload.directive))}));
  }else console.log(JSON.stringify(decoded, null, 2));
}

module.exports = { parseClassicPcap, udpPayloadFromSll2, udpPayloadFromEthernet, decodeFlnk, decodeCapture };

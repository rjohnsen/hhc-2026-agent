'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {extractEntry,oidcCandidate}=require('./frostlink-artifact.cjs');

function zipOne(name,contents){
 const filename=Buffer.from(name),body=Buffer.from(contents),local=Buffer.alloc(30+filename.length);
 local.writeUInt32LE(0x04034b50,0);local.writeUInt32LE(body.length,18);local.writeUInt32LE(body.length,22);local.writeUInt16LE(filename.length,26);filename.copy(local,30);
 const central=Buffer.alloc(46+filename.length);central.writeUInt32LE(0x02014b50,0);central.writeUInt32LE(body.length,20);central.writeUInt32LE(body.length,24);central.writeUInt16LE(filename.length,28);filename.copy(central,46);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(local.length+body.length,16);
 return Buffer.concat([local,body,central,end]);
}
test('extracts only the requested signed artifact entry',()=>{
 const token='a.'+Buffer.from(JSON.stringify({run_id:'8'})).toString('base64url')+'.b';
 const archive=zipOne('build/oidc-token.jwt',token);
 assert.equal(extractEntry(archive,'oidc-token.jwt').toString(),token);
 assert.equal(oidcCandidate(archive).claims.run_id,'8');
 assert.throws(()=>extractEntry(archive,'other.jwt'),/exact-run OIDC/);
});

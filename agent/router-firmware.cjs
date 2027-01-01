'use strict';

const fs=require('node:fs');

function crc32(buffer){
 let crc=0xffffffff;
 for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}

function parseContainer(buffer){
 if(buffer.length<16||buffer.toString('ascii',0,4)!=='FRST')throw Error('Not a FRST firmware container');
 const length=buffer.readUInt32LE(4),expectedCrc=buffer.readUInt32LE(8),version=buffer.readUInt32LE(12);
 if(length!==buffer.length-16)throw Error('FRST payload length mismatch');
 const payload=buffer.subarray(16);
 if(crc32(payload)!==expectedCrc)throw Error('FRST payload CRC32 mismatch');
 if(payload.toString('ascii',0,4)!=='hsqs')throw Error('FRST payload is not SquashFS');
 return {payload,version,length};
}

function buildContainer(payload,version=1){
 if(payload.toString('ascii',0,4)!=='hsqs')throw Error('Expected SquashFS payload');
 const header=Buffer.alloc(16);header.write('FRST');header.writeUInt32LE(payload.length,4);header.writeUInt32LE(crc32(payload),8);header.writeUInt32LE(version,12);
 return Buffer.concat([header,payload]);
}

if(require.main===module){
 const [command,input,output]=process.argv.slice(2);
 if(command==='extract'&&input&&output){
  const {payload,version,length}=parseContainer(fs.readFileSync(input));fs.writeFileSync(output,payload);
  console.log(JSON.stringify({status:'extracted',length,version}));
 }else if(command==='build'&&input&&output){
  const data=buildContainer(fs.readFileSync(input));fs.writeFileSync(output,data);
  console.log(JSON.stringify({status:'built',length:data.length}));
 }else throw Error('Usage: router-firmware.cjs extract|build input output');
}
module.exports={crc32,parseContainer,buildContainer};

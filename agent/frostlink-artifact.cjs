'use strict';
const zlib=require('node:zlib');

function extractEntry(zip,name){
 if(!Buffer.isBuffer(zip)||zip.length<22)throw Error('Signed artifact is not a ZIP archive');
 let eocd=-1;
 for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--)if(zip.readUInt32LE(i)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw Error('ZIP directory missing');
 const entries=zip.readUInt16LE(eocd+10),central=zip.readUInt32LE(eocd+16);
 if(entries<1||entries>64||central>=eocd)throw Error('ZIP directory invalid');
 let p=central,matches=[];
 for(let i=0;i<entries;i++){
  if(p+46>zip.length||zip.readUInt32LE(p)!==0x02014b50)throw Error('ZIP central entry invalid');
  const method=zip.readUInt16LE(p+10),compressed=zip.readUInt32LE(p+20),uncompressed=zip.readUInt32LE(p+24),
   nameLength=zip.readUInt16LE(p+28),extraLength=zip.readUInt16LE(p+30),commentLength=zip.readUInt16LE(p+32),
   localOffset=zip.readUInt32LE(p+42),entryName=zip.subarray(p+46,p+46+nameLength).toString('utf8');
  if(entryName===name||entryName.endsWith('/'+name))matches.push({method,compressed,uncompressed,localOffset});
  p+=46+nameLength+extraLength+commentLength;
 }
 if(matches.length!==1)throw Error('Expected one exact-run OIDC token in signed artifact');
 const {method,compressed,uncompressed,localOffset}=matches[0];
 if(localOffset+30>zip.length||zip.readUInt32LE(localOffset)!==0x04034b50)throw Error('ZIP local entry invalid');
 const offset=localOffset+30+zip.readUInt16LE(localOffset+26)+zip.readUInt16LE(localOffset+28);
 if(offset+compressed>zip.length||compressed>1024*1024||uncompressed>1024*1024)throw Error('ZIP entry exceeds bounds');
 const data=zip.subarray(offset,offset+compressed),out=method===0?data:method===8?zlib.inflateRawSync(data):null;
 if(!out||out.length!==uncompressed)throw Error('ZIP entry compression invalid');
 return out;
}
function oidcCandidate(zip){
 const token=extractEntry(zip,'oidc-token.jwt').toString('utf8').trim();
 const parts=token.split('.');if(parts.length!==3||parts.some(part=>!part))throw Error('Workflow OIDC token format invalid');
 let claims;try{claims=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));}catch{throw Error('Workflow OIDC claims invalid');}
 return {token,claims};
}
module.exports={extractEntry,oidcCandidate};

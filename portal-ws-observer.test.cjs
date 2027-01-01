const {test}=require('node:test');const assert=require('node:assert/strict');const {decode,fields}=require('./portal-ws-observer.cjs');
const v=n=>{const a=[];while(n>127){a.push((n&127)|128);n=Math.floor(n/128)}a.push(n);return Buffer.from(a)};
const vi=(id,n)=>Buffer.concat([v(id*8),v(n)]);const string=(id,s)=>{const b=Buffer.from(s);return Buffer.concat([v(id*8+2),v(b.length),b]);};const f32=(id,n)=>{const b=Buffer.alloc(5);b[0]=id*8+5;b.writeFloatLE(n,1);return b;};const msg=(id,data)=>Buffer.concat([v(id*8+2),v(data.length),data]);
test('decodes completed request from exact Godot field layout',()=>{const b=msg(16,Buffer.concat([string(1,'0:1'),vi(2,0),f32(3,10),f32(4,20),f32(5,30)]));const d=decode(b);assert.equal(d.type,'level_complete_request');assert.equal(d.levelIndex,0);assert.deepEqual(d.position,{x:10,y:20,z:30});assert.equal(typeof d.levelTokenHash,'string');});
test('redacts issued token',()=>{const b=msg(17,Buffer.concat([vi(1,1),vi(2,0),vi(3,1),string(5,'progress_token:hp1.secret.signature')]));const d=decode(b);assert.equal(d.accepted,true);assert.equal(d.message,'progress_token:[REDACTED]');});
test('rejects malformed wire values',()=>assert.throws(()=>fields(Buffer.from([0x0b]))));
test('decodes player position',()=>{const d=decode(msg(8,Buffer.concat([vi(1,13),f32(2,5.5)])));assert.equal(d.type,'player_state');assert.equal(d.position.x,5.5)});

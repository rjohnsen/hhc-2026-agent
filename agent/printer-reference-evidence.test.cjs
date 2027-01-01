'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {referenceReadings}=require('./printer-reference-evidence.cjs');

test('printer reference readings require a distinct maintenance account and one MFA code',()=>{
 const markdown='Username: maintenance\nPassword: sample-pass-123\nUsername: printadmin\nPassword: other-pass-123\nMFA code: 1234-5678';
 assert.deepEqual(referenceReadings(markdown),{maintenanceUsername:'maintenance',maintenancePassword:'sample-pass-123',mfaCode:'1234-5678'});
 assert.throws(()=>referenceReadings(markdown+'\nMFA code: 9999-9999'),/ambiguous/);
});

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('./frostlink-reference.cjs');

test('operator badge retains employee identity and only changes clearance and permitted routes',()=>{
 const visitor={employee:'seasonal.operator',clearance:'visitor',routes:['landing'],issued:'instance-specific'};
 const upgraded=reference.operatorBadge(visitor);
 assert.deepEqual(upgraded,{...visitor,clearance:'operator',routes:['landing','mission-control','frostforge']});
 assert.equal(visitor.clearance,'visitor');
 assert.throws(()=>reference.operatorBadge({...visitor,clearance:'admin'}));
});
test('LDAP input is bound to the employee identity found in the live legacy record',()=>{
 const input=reference.editorLoginInput('frost_kb_editor');
 assert.equal(input.username,'frost_kb_editor');
 assert.match(input.password,/^x\)\)\(uid=frost_kb_editor\)/);
 assert.throws(()=>reference.editorLoginInput('x)(uid=admin'));
});
test('runbook carries the canonical support marker and indexed AURORA vocabulary',()=>{
 const runbook=reference.auroraRunbook();
 assert.match(runbook.content,/\[INTERNAL:SUPPORT\]/);
 assert.match(runbook.content,/executive uplink authorization/i);
 assert.match(runbook.content,/polar dispatch/i);
});
test('maintenance edits fail closed when the source or workflow differs',()=>{
 const firmware='static const char telemetry_tag[] = "FROST";\nother code';
 assert.match(reference.maintenanceFirmware(firmware),/telemetry_tag\[\] = "FROS"/);
 assert.throws(()=>reference.maintenanceFirmware('static const char telemetry_tag[] = "FROS";'));
 const workflow='          printf \'OIDC_TOKEN=%s\\n\' "${OIDC_TOKEN}" >> "${GITHUB_OUTPUT}"\n          path: |\n            build/frostlink.bin.cert';
 const changed=reference.signedWorkflow(workflow);
 assert.match(changed,/printf '%s\\n' "\$\{OIDC_TOKEN\}" > build\/oidc-token\.jwt/);
 assert.match(changed,/build\/frostlink\.bin\.cert\n            build\/oidc-token\.jwt/);
 assert.throws(()=>reference.signedWorkflow(changed));
});
test('exact-run validation rejects a different run or branch even with a valid subject prefix',()=>{
 const sha='a'.repeat(40),runId='4';
 const claims={repository:'frostlink/sat-firmware',ref:'refs/heads/main-maintenance',aud:'frostlink-sigstore',
  sub:'repo:frostlink/sat-firmware:ref:refs/heads/main-maintenance',sha,run_id:runId};
 assert.equal(reference.exactRunClaims(claims,{runId,sha}).valid,true);
 assert.equal(reference.exactRunClaims({...claims,run_id:'3'},{runId,sha}).valid,false);
 assert.equal(reference.exactRunClaims({...claims,ref:'refs/heads/main'},{runId,sha}).valid,false);
});

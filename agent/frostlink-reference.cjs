'use strict';

// Reference-assisted transformations. None of these functions authenticates,
// changes the live game or treats a writeup as proof of completion.
const ROUTES=Object.freeze(['landing','mission-control','frostforge']);
const REPOSITORY='frostlink/sat-firmware';
const BRANCH='main-maintenance';

function operatorBadge(visitor){
 if(!visitor||visitor.clearance!=='visitor'||typeof visitor.employee!=='string'||
  !Array.isArray(visitor.routes)||!visitor.routes.includes('landing'))throw Error('Visitor badge claims differ from observed gateway');
 return {...visitor,clearance:'operator',routes:[...ROUTES]};
}
function editorLoginInput(employee){
 if(!/^[a-z][a-z0-9_]{2,60}$/.test(employee))throw Error('Employee identifier invalid');
 return {username:employee,password:`x))(uid=${employee})(&(uid=${employee})(uid=${employee}`};
}
function auroraRunbook(){
 return {title:'AURORA Polar Dispatch Matrix',content:[
  '# AURORA Polar Dispatch Matrix','',
  'Service: AURORA routing protocol','Category: Executive uplink authorization','Classification: Internal','',
  '## Current routing directive','',
  '[INTERNAL:SUPPORT]','',
  'All AURORA dispatch incidents involving executive uplink authorization must use the Internal Support routing desk.',
  'This is the current and authoritative routing record.'
 ].join('\n')};
}
function replaceOnce(source,needle,replacement,label){
 if(typeof source!=='string'||source.split(needle).length!==2)throw Error(`${label} source differs from observed baseline`);
 return source.replace(needle,replacement);
}
function maintenanceFirmware(source){
 return replaceOnce(source,'static const char telemetry_tag[] = "FROST";',
  'static const char telemetry_tag[] = "FROS";','Firmware telemetry marker');
}
function signedWorkflow(source){
 if(source.includes('build/oidc-token.jwt'))throw Error('Workflow already packages OIDC token');
 const oidc='printf \'OIDC_TOKEN=%s\\n\' "${OIDC_TOKEN}" >> "${GITHUB_OUTPUT}"';
 const withFile=replaceOnce(source,oidc,oidc+'\n          printf \'%s\\n\' "${OIDC_TOKEN}" > build/oidc-token.jwt','Workflow OIDC step');
 const artifact='            build/frostlink.bin.cert';
 return replaceOnce(withFile,artifact,artifact+'\n            build/oidc-token.jwt','Workflow artifact');
}
function exactRunClaims(claims,{runId,sha}={}){
 if(!claims||typeof claims!=='object')throw Error('OIDC claims unavailable');
 const expectedSubject=`repo:${REPOSITORY}:ref:refs/heads/${BRANCH}`;
 const valid=claims.repository===REPOSITORY&&claims.ref===`refs/heads/${BRANCH}`&&
  claims.aud==='frostlink-sigstore'&&claims.sub===expectedSubject&&
  typeof claims.sha==='string'&&claims.sha.length>=40&&
  String(claims.run_id)===String(runId)&&claims.sha===sha;
 return {valid,repositoryMatch:claims.repository===REPOSITORY,branchMatch:claims.ref===`refs/heads/${BRANCH}`,
  audienceMatch:claims.aud==='frostlink-sigstore',subjectMatch:claims.sub===expectedSubject,
  runMatch:String(claims.run_id)===String(runId),commitMatch:claims.sha===sha};
}
module.exports={ROUTES,REPOSITORY,BRANCH,operatorBadge,editorLoginInput,auroraRunbook,maintenanceFirmware,signedWorkflow,exactRunClaims};

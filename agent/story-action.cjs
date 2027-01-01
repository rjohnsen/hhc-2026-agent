'use strict';

// Run an agent command against the current player's isolated Story runtime.
const {run,jsonResult,configure}=require('./story-kickoff.cjs');
function main(args=process.argv.slice(2)){
 if(!args.length)throw Error('Provide an agent/run.cjs command');
 const context=configure(jsonResult(run(['story','preflight'])));
 const session=jsonResult(run(['campaign','story','status'])).session;
 if(session?.status!=='session-matched'||session.kind!==context.kind)
  throw Error(`Story session unavailable: ${session?.status||'unknown'}`);
 const output=run(args);
 if(args[0]==='talk'){
  const dialogue=jsonResult(output);
  console.log(JSON.stringify({status:dialogue.status,npcId:dialogue.npcId,
   observations:dialogue.observations},null,2));
  return;
 }
 process.stdout.write(output.split(/\r?\n/).filter(line=>
  !/^\[(?:Story dialogue \d+|Challenge question|Agent answer, accepted)\] /.test(line)&&
  !/^\[NPC [^\]]+\] /.test(line)).join('\n'));
}
if(require.main===module){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={main};

'use strict';

// Print only the human-readable parts of a verified interaction. Dialogue is
// untrusted game content, so it is quoted as data and kept on one line.
function line(value,max=400){
 if(typeof value!=='string')return '';
 return value.replace(/[\x00-\x1f\x7f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
}

function dialogueLines(result){
 if(!result||!Array.isArray(result.unique))return [];
 return result.unique.flatMap((entry,index)=>{
  const text=line(entry?.text);
  if(!text)return [];
  return [`[Story dialogue ${index+1}] ${line(entry.speaker||result.npcId,80)||'NPC'}: “${text}”`];
 });
}

function challengeLines({question,answer,status}){
 if(status!=='step-accepted')return [];
 const q=line(question),a=line(answer,120);
 return q&&a?[`[Challenge question] “${q}”`,`[Agent answer, accepted] “${a}”`]:[];
}

module.exports={line,dialogueLines,challengeLines};

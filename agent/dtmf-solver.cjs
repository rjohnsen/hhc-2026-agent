'use strict';

const {createHash}=require('node:crypto');
const AUDIO_URL='https://www.holidayhackchallenge.com/2026/assets/train_station.wav';
const LOW=Object.freeze([697,770,852,941]);
const HIGH=Object.freeze([1209,1336,1477,1633]);
const KEYS=Object.freeze([['1','2','3','A'],['4','5','6','B'],['7','8','9','C'],['*','0','#','D']]);

function parseWav(buffer){
 const bytes=Buffer.isBuffer(buffer)?buffer:Buffer.from(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')throw Error('Not a RIFF/WAVE file');
 let offset=12,format=null,data=null;
 while(offset+8<=bytes.length){const id=bytes.toString('ascii',offset,offset+4),size=view.getUint32(offset+4,true),start=offset+8;if(id==='fmt ')format={audioFormat:view.getUint16(start,true),channels:view.getUint16(start+2,true),sampleRate:view.getUint32(start+4,true),bits:view.getUint16(start+14,true)};if(id==='data')data={start,size};offset=start+size+(size&1);}
 if(!format||!data||format.audioFormat!==1||format.bits!==16)throw Error('Expected 16-bit PCM WAV');
 const frames=Math.floor(data.size/(format.channels*2)),samples=new Float64Array(frames);
 for(let i=0;i<frames;i++){let sum=0;for(let c=0;c<format.channels;c++)sum+=view.getInt16(data.start+(i*format.channels+c)*2,true)/32768;samples[i]=sum/format.channels;}
 return {sampleRate:format.sampleRate,samples};
}

function tonePower(samples,start,length,sampleRate,frequency){
 const coefficient=2*Math.cos(2*Math.PI*frequency/sampleRate);let previous=0,beforePrevious=0,energy=0;
 for(let i=0;i<length;i++){const value=samples[start+i]*(0.5-0.5*Math.cos(2*Math.PI*i/(length-1))),current=value+coefficient*previous-beforePrevious;beforePrevious=previous;previous=current;energy+=value*value;}
 return (previous*previous+beforePrevious*beforePrevious-coefficient*previous*beforePrevious)/(energy*length+1e-18);
}
const median=values=>{const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;return n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;};

function decodeDtmf(samples,sampleRate,{windowMs=80,hopMs=20,minFrames=3,minLiftDb=8,expectedDigits=8,maxInterDigitGap=.9}={}){
 const length=Math.round(sampleRate*windowMs/1000),hop=Math.round(sampleRate*hopMs/1000),frequencies=[...LOW,...HIGH],frames=[];
 for(let start=0;start+length<=samples.length;start+=hop)frames.push({start,powers:frequencies.map(f=>tonePower(samples,start,length,sampleRate,f))});
 const baselines=frequencies.map((_,i)=>median(frames.map(frame=>frame.powers[i]))+1e-18),detections=[];
 for(const frame of frames){const lift=frame.powers.map((power,i)=>10*Math.log10((power+1e-18)/baselines[i])),row=lift.slice(0,4),column=lift.slice(4),ri=row.indexOf(Math.max(...row)),ci=column.indexOf(Math.max(...column)),rowSorted=[...row].sort((a,b)=>b-a),colSorted=[...column].sort((a,b)=>b-a);if(row[ri]>=minLiftDb&&column[ci]>=minLiftDb&&rowSorted[0]-rowSorted[1]>=2&&colSorted[0]-colSorted[1]>=2)detections.push({frame:Math.round(frame.start/hop),time:frame.start/sampleRate,digit:KEYS[ri][ci],low:LOW[ri],high:HIGH[ci],liftDb:Math.min(row[ri],column[ci])});}
 const events=[];
 for(const item of detections){const prior=events.at(-1);if(prior&&prior.digit===item.digit&&item.frame-prior.lastFrame<=2){prior.lastFrame=item.frame;prior.end=item.time+windowMs/1000;prior.peakLiftDb=Math.max(prior.peakLiftDb,item.liftDb);prior.frames++;}else events.push({digit:item.digit,low:item.low,high:item.high,start:item.time,end:item.time+windowMs/1000,firstFrame:item.frame,lastFrame:item.frame,peakLiftDb:item.liftDb,frames:1});}
 const candidates=events.filter(event=>event.frames>=minFrames).filter((event,index,array)=>!array.some((other,otherIndex)=>otherIndex!==index&&other.frames>event.frames&&Math.min(event.end,other.end)-Math.max(event.start,other.start)>0));
 const merged=[];
 for(const event of candidates){const prior=merged.at(-1);if(prior&&prior.digit===event.digit&&event.start-prior.end<=.03){prior.end=Math.max(prior.end,event.end);prior.frames+=event.frames;prior.peakLiftDb=Math.max(prior.peakLiftDb,event.peakLiftDb);}else merged.push({...event});}
 const clusters=[];
 for(const event of merged){const cluster=clusters.at(-1);if(cluster&&event.start-cluster.at(-1).end<=maxInterDigitGap)cluster.push(event);else clusters.push([event]);}
 const eligible=clusters.filter(cluster=>cluster.length===expectedDigits).sort((a,b)=>b.reduce((n,e)=>n+e.frames,0)-a.reduce((n,e)=>n+e.frames,0));
 const accepted=eligible.length===1?eligible[0]:[];
 return {sequence:accepted.map(event=>event.digit).join(''),events:accepted.map(({firstFrame,lastFrame,...event})=>event),sampleRate,duration:samples.length/sampleRate};
}

async function browserAudio(page,url=AUDIO_URL){
 const session=await page.context().newCDPSession(page);let stream;
 try{
  const frameId=(await session.send('Page.getFrameTree')).frameTree.frame.id;
  const loaded=await session.send('Network.loadNetworkResource',{frameId,url,options:{disableCache:false,includeCredentials:false}});
  const resource=loaded.resource;
  if(!resource?.success||resource.httpStatusCode!==200||!resource.stream)
   throw Error(`DTMF audio download failed: HTTP ${resource?.httpStatusCode||'unknown'}`);
  stream=resource.stream;
  const chunks=[];let size=0;
  for(;;){
   const part=await session.send('IO.read',{handle:stream,size:1024*1024});
   const bytes=Buffer.from(part.data||'',part.base64Encoded?'base64':'utf8');
   size+=bytes.length;
   if(size>32*1024*1024)throw Error('DTMF audio exceeds the size limit');
   chunks.push(bytes);
   if(part.eof)break;
   if(!bytes.length)throw Error('DTMF audio stream stalled');
  }
  return Buffer.concat(chunks,size);
 }finally{
  if(stream)await session.send('IO.close',{handle:stream}).catch(()=>{});
  await session.detach();
 }
}
async function analyzeFromPage(page,{url=AUDIO_URL}={}){const bytes=await browserAudio(page,url),wav=parseWav(bytes);return {...decodeDtmf(wav.samples,wav.sampleRate),audioSha256:createHash('sha256').update(bytes).digest('hex')};}

async function submitStoryAnswer(page,value,{rehearsal=false}={}){
 if(!/^\d{8}$/.test(value))throw Error('DTMF analysis did not yield eight digits');
 await page.goto('https://2026.holidayhackchallenge.com/badge?section=objective&id=objDTMF',{waitUntil:'domcontentloaded'});
 const selected=page.locator('.badge-item.selected.objective');
 let completionObserved=false;
 try{
  await selected.waitFor({state:'attached',timeout:15000});
  const matched=await page.evaluate(()=>location.pathname==='/badge'&&new URLSearchParams(location.search).get('id')==='objDTMF'&&!!document.querySelector('.gamemode-normal'));
  if(!matched||await selected.count()!==1)return {status:'story-badge-unavailable'};
  if(await selected.evaluate(node=>node.classList.contains('completed'))){completionObserved=true;return {status:'already-complete',priorCompleted:true};}
  if(rehearsal)return {status:'fresh-badge-required',priorCompleted:false};
  const input=selected.locator('input[type="text"],textarea'),submit=selected.getByRole('button',{name:'Submit',exact:true});
  if(await input.count()!==1||await submit.count()!==1)return {status:'answer-surface-ambiguous',priorCompleted:false};
  await input.fill(value);await submit.click();
  try{await page.locator('.badge-item.selected.objective.completed').waitFor({state:'attached',timeout:5000});completionObserved=true;return {status:'accepted',priorCompleted:false};}
  catch{return {status:'answer-unverified',priorCompleted:false};}
 }finally{
  const exit=page.locator('.badge a[href="/"]').filter({hasText:/^\[Exit\]$/});
  if(await exit.count()===1){
   try{
    await exit.click();
    await page.locator('.ent.player.me[data-location]').waitFor({state:'visible',timeout:15000});
    await page.waitForTimeout(500);
   }catch(error){
    // Returning to the game can lag behind an accepted badge update. Keep the
    // technical result so a later NPC follow-up can resume independently.
    if(!completionObserved)throw error;
   }
  }
 }
}

async function solveDtmf(game,{ctfProvider,storyMode=false,rehearsal=false}={}){if(!ctfProvider&&!storyMode)return {status:'ctf-provider-required'};const analysis=await analyzeFromPage(game);if(!/^\d{8}$/.test(analysis.sequence)||analysis.events.length!==8)return {status:'analysis-inconclusive',analysis};const submission=storyMode?await submitStoryAnswer(game,analysis.sequence,{rehearsal}):await ctfProvider.submitAnswer('objDTMF',analysis.sequence);const accepted=submission.status==='accepted'||rehearsal&&submission.status==='already-complete';return {status:accepted?'technical-complete':submission.status,analysis,submission,priorCompleted:submission.priorCompleted===true};}

module.exports={AUDIO_URL,LOW,HIGH,KEYS,parseWav,tonePower,decodeDtmf,browserAudio,analyzeFromPage,submitStoryAnswer,solveDtmf};

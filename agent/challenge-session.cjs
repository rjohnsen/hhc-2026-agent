'use strict';

// A browser-context observer. Never creates a page, navigates the main game,
// reloads a session or closes a tab. An optional link action is explicitly
// scoped to an existing game/challenge page and trusted HHC challenge URLs.
const {EventEmitter}=require('node:events');
const MAIN_HOST='2026.holidayhackchallenge.com';
const HHC_HOST='holidayhackchallenge.com';
const MAX_SESSIONS=64;
const asURL=raw=>{try{return new URL(raw);}catch{return null;}};
function trusted(raw){const u=asURL(raw);return !!u&&u.protocol==='https:'&&(u.hostname===MAIN_HOST||u.hostname.endsWith('.2026.'+HHC_HOST)||u.hostname.endsWith('.gx.'+HHC_HOST));}
function safeLocation(raw){const u=asURL(raw);if(!u||!trusted(raw))return null;return u.origin+u.pathname;} // no query, fragment, ID or auth tokens
function isMain(raw){return asURL(raw)?.origin==='https://'+MAIN_HOST;}
function allowedFrame(frame,parent){const u=frame.url();return trusted(u)||(u==='about:blank'&&trusted(parent.url()));}
const safeError=e=>String(e?.name||'Error')+': '+String(e?.message||'').replace(/https?:\/\/[^\s"']+/g,'[redacted-url]').slice(0,160);

class ChallengeSessionManager extends EventEmitter{
 constructor(game,{record=async()=>{},objectiveId=null}={}){
  super();if(!game?.context)throw Error('An existing game page is required');
  if(!isMain(game.url()))throw Error('Expected the existing main HHC game page');
  this.game=game;this.context=game.context();this.record=record;this.objectiveId=objectiveId;
  this.preexisting=new Set(this.context.pages());this.pages=new Map();this.running=false;
  this._onPage=p=>this._track(p,false,'context-page');
  this._onPopup=p=>this._track(p,false,'game-popup');
 }
 async start(){if(this.running)return this;this.running=true;
  // Listeners first, then snapshot: page event between these steps is deduplicated.
  this.context.on('page',this._onPage);this.game.on('popup',this._onPopup);
  for(const p of this.context.pages())this._track(p,this.preexisting.has(p),'existing-tab');
  await this.record('challenge_session_manager_started',{objectiveId:this.objectiveId,existingTabs:this.preexisting.size});return this;
 }
 _track(p,existed,source){if(this.pages.has(p))return;
  const entry={page:p,existed,source,firstSeen:Date.now(),lastSafe:null,focused:false};this.pages.set(p,entry);
  const observe=()=>{const url=p.url();if(!trusted(url))return;entry.lastSafe=safeLocation(url);
   // Only pages opened during this challenge take focus. A nested popup is
   // observed through the browser context even when its parent is not the game.
   if(!entry.existed&&!entry.focused&&!isMain(url)){
    entry.focused=true;
    Promise.resolve(p.bringToFront?.()).catch(()=>{});
   }
   this.emit('trusted-page',{page:p,location:entry.lastSafe,preexisting:entry.existed,source:entry.source});
   Promise.resolve(this.record('challenge_tab_observed',{location:entry.lastSafe,preexisting:entry.existed,source:entry.source,objectiveId:this.objectiveId})).catch(()=>{});
  };
  entry.onNavigate=observe;entry.onClose=()=>{this.pages.delete(p);this.emit('page-closed',{page:p});};
  p.on('framenavigated',entry.onNavigate);p.on('close',entry.onClose);observe();
 }
 snapshot(){const found=[];
  for(const [p,entry] of this.pages){if(p.isClosed?.())continue;if(!trusted(p.url()))continue;
   const frames=p.frames().filter(f=>allowedFrame(f,p)).map(f=>({frame:f,location:f.url()==='about:blank'?'about:blank':safeLocation(f.url()),main:f===p.mainFrame()}));
   found.push({page:p,location:safeLocation(p.url()),preexisting:entry.existed,source:entry.source,frames});
  }return found;
 }
 frames({challengeOnly=false}={}){return this.snapshot().flatMap(p=>p.frames.filter(f=>!challengeOnly||f.frame!==this.game.mainFrame()).map(f=>({...f,page:p.page,preexisting:p.preexisting})));}
 async waitForFrame({urlPattern=/orientation\.2026\.holidayhackchallenge\.com/,timeoutMs=10000}={}){
  const matches=()=>this.frames({challengeOnly:true}).filter(f=>urlPattern.test(f.frame.url()));
  let results=matches();if(results.length===1)return results[0];if(results.length>1)throw Error('Ambiguous challenge frames');
  const end=Date.now()+timeoutMs;
  while(Date.now()<end){await new Promise(r=>setTimeout(r,150));results=matches();if(results.length===1)return results[0];if(results.length>1)throw Error('Ambiguous challenge frames');}
  return null;
 }
 async activateLink({selector,expectedHostname,source=this.game}={}){
  if(!this.running)throw Error('Manager must be started first');
  if(typeof selector!=='string'||selector.length>250||!selector)throw Error('Exact selector required');
  if(source!==this.game&&!this.pages.has(source))throw Error('Untracked source page');
  if(!trusted(source.url()))throw Error('Source is not a trusted HHC page');
  // Restrict to HTTPS HHC challenge hosts, not arbitrary links or same-tab navigation.
  const anchors=source.locator(selector);if(await anchors.count()!==1)throw Error('Expected exactly one challenge link');
  const target=await anchors.first().evaluate(el=>({href:el.href,target:el.getAttribute('target'),tag:el.tagName}));
  const url=asURL(target.href);
  if(target.tag!=='A'||!trusted(target.href)||url.hostname===MAIN_HOST)throw Error('Refusing non-challenge link');
  if(expectedHostname&&url.hostname!==expectedHostname)throw Error('Challenge link host mismatch');
  if(target.target!=='_blank')throw Error('Link is not confirmed to open in a new tab');
  const before=new Set(this.context.pages());
  await anchors.first().click({timeout:5000});
  let opened=[];const end=Date.now()+5000;
  while(Date.now()<end){opened=this.context.pages().filter(p=>!before.has(p)&&trusted(p.url()));if(opened.length)break;await new Promise(r=>setTimeout(r,100));}
  if(opened.length!==1)throw Error('Challenge link did not open exactly one trusted new tab');
  await opened[0].bringToFront?.();
  await this.record('challenge_link_opened',{objectiveId:this.objectiveId,source:safeLocation(source.url()),destination:safeLocation(opened[0].url())});
  return opened[0];
 }
 async inspect({limit=40}={}){const snapshot=this.snapshot();const result=[];
  for(const {page,location,preexisting,frames} of snapshot){const report={location,preexisting,frames:[]};
   for(const {frame,location:frameLocation} of frames){try{const summary=await frame.evaluate((n)=>{
    const clean=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,120);
    const controls=[...document.querySelectorAll('input,button,label,[role="checkbox"],[role="button"],a')].slice(0,n);
    return {title:clean(document.title),bodyPreview:clean(document.body?.innerText).slice(0,120),controls:controls.map(el=>({tag:el.tagName.toLowerCase(),role:el.getAttribute('role'),type:el.getAttribute('type'),label:clean(el.getAttribute('aria-label')||el.innerText||el.getAttribute('title')),visible:!!el.getClientRects().length}))};
   },limit);report.frames.push({location:frameLocation,...summary});}
   catch(e){report.frames.push({location:frameLocation,error:safeError(e)});}}
   result.push(report);
  }
  await this.record('challenge_surface_snapshot',{objectiveId:this.objectiveId,report:result});return result;
 }
 async stop(){if(!this.running)return;this.running=false;this.context.off('page',this._onPage);this.game.off('popup',this._onPopup);
  for(const [p,e] of this.pages){p.off('framenavigated',e.onNavigate);p.off('close',e.onClose);}
  this.pages.clear();await this.record('challenge_session_manager_stopped',{objectiveId:this.objectiveId});
 }
}
module.exports={ChallengeSessionManager,trusted,safeLocation,isMain,allowedFrame};

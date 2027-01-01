'use strict';
// Experimental same-session Worker-owned WebSocket transport for a Godot/Emscripten game.
// Must be installed by addInitScript BEFORE loading the Godot runtime.
function installWorkerTransport() {
  if (window.__hhcWorkerTransport) return;
  const NativeWS = window.WebSocket;
  const workerCode = `
    let ws=null;
    let ready=0;
    self.onmessage = e => {
      const m=e.data;
      try {
        if (m.type==='connect') {
          ws = m.protocols === undefined ? new WebSocket(m.url) : new WebSocket(m.url,m.protocols);
          ws.binaryType='arraybuffer';
          ws.onopen=()=>{ready=1;self.postMessage({type:'open',protocol:ws.protocol,extensions:ws.extensions})};
          ws.onmessage=ev=>{const d=ev.data;if(d instanceof ArrayBuffer)self.postMessage({type:'message',data:d},[d]);else self.postMessage({type:'message',data:d})};
          ws.onerror=()=>self.postMessage({type:'error'});
          ws.onclose=ev=>{ready=3;self.postMessage({type:'close',code:ev.code,reason:ev.reason,wasClean:ev.wasClean})};
        } else if(m.type==='send') {
          if(!ws||ws.readyState!==1)throw Error('socket-not-open');
          ws.send(m.data);
        } else if(m.type==='sendAndComplete') {
          if(!ws||ws.readyState!==1)throw Error('socket-not-open');
          const start=performance.now();
          ws.send(m.data);
          const finish=()=>{
            if(!ws||ws.readyState!==1){self.postMessage({type:'completionError',message:'socket-closed'});return}
            try{ws.send(m.completion);self.postMessage({type:'completionSent',elapsedMs:performance.now()-start,bytes:m.completion.byteLength})}
            catch(err){self.postMessage({type:'completionError',message:String(err).slice(0,120)})}
          };
          if(m.delayMs===0)finish();else setTimeout(finish,m.delayMs);
        } else if(m.type==='sendCombined') {
          if(!ws||ws.readyState!==1)throw Error('socket-not-open');
          const first=new Uint8Array(m.data),second=new Uint8Array(m.completion);
          const combined=new Uint8Array(first.byteLength+second.byteLength);
          combined.set(first,0);combined.set(second,first.byteLength);
          const start=performance.now();
          ws.send(combined.buffer);
          self.postMessage({type:'completionSent',elapsedMs:performance.now()-start,bytes:second.byteLength,combinedBytes:combined.byteLength});
        } else if(m.type==='primeAndComplete') {
          if(!ws||ws.readyState!==1)throw Error('socket-not-open');
          ws.send(m.data);
          setTimeout(()=>{
            if(!ws||ws.readyState!==1){self.postMessage({type:'completionError',message:'socket-closed'});return}
            const start=performance.now();
            ws.send(m.data);
            ws.send(m.completion);
            self.postMessage({type:'completionSent',elapsedMs:performance.now()-start,bytes:m.completion.byteLength});
          },m.primeMs);
        } else if(m.type==='complete') {
          if(!ws||ws.readyState!==1)throw Error('completion-socket-not-open');
          const start=performance.now();
          const sendCompletion=()=>{
            if(!ws||ws.readyState!==1){self.postMessage({type:'completionError',message:'socket-closed'});return}
            try{ws.send(m.data);self.postMessage({type:'completionSent',elapsedMs:performance.now()-start,bytes:m.data.byteLength})}
            catch(err){self.postMessage({type:'completionError',message:String(err).slice(0,120)})}
          };
          if(m.delayMs===0)sendCompletion();else setTimeout(sendCompletion,m.delayMs);
        } else if(m.type==='close') {if(ws)ws.close(m.code,m.reason)}
      } catch(err){self.postMessage({type:'transportError',message:String(err).slice(0,150)})}
    };
  `;
  const workerUrl = URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
  const status={installed:true,created:0,opened:0,transportErrors:[],workerSendResults:[]};
  class WorkerWS extends EventTarget {
    constructor(url,protocols) {
      super();
      this.url=String(url);this.protocol='';this.extensions='';this.binaryType='blob';this.bufferedAmount=0;
      this.readyState=NativeWS.CONNECTING;this.onopen=null;this.onmessage=null;this.onerror=null;this.onclose=null;
      const worker=this._worker=new Worker(workerUrl);status.created++;
      worker.onmessage=e=>{
        const m=e.data;
        if(m.type==='open') {this.readyState=NativeWS.OPEN;this.protocol=m.protocol||'';this.extensions=m.extensions||'';status.opened++;this._emit(new Event('open'))}
        else if(m.type==='message'){
          let data=m.data;
          if(data instanceof ArrayBuffer&&this.binaryType==='blob')data=new Blob([data]);
          this._emit(new MessageEvent('message',{data,origin:new URL(this.url).origin}));
        } else if(m.type==='error')this._emit(new Event('error'));
        else if(m.type==='close') {this.readyState=NativeWS.CLOSED;this._emit(new CloseEvent('close',{code:m.code,reason:m.reason||'',wasClean:!!m.wasClean}));worker.terminate()}
        else if(m.type==='completionSent'){
          status.workerSendResults.push({elapsedMs:m.elapsedMs,bytes:m.bytes});
          if(status.workerSendResults.length>10)status.workerSendResults.shift();
          const c=window.__hhcLevelController;
          if(c)c.events.push({kind:'worker-completion-reported',at:Date.now(),monoMs:performance.now(),workerElapsedMs:m.elapsedMs,bytes:m.bytes});
        } else if(m.type==='transportError'||m.type==='completionError'){
          status.transportErrors.push({type:m.type,message:m.message});
          const c=window.__hhcLevelController;
          if(c){c.error='Worker transport: '+m.message;c.events.push({kind:'worker-transport-error',at:Date.now(),monoMs:performance.now(),message:m.message})}
        }
      };
      worker.onerror=e=>{status.transportErrors.push({type:'worker-onerror',message:String(e.message).slice(0,120)});this._emit(new Event('error'))};
      worker.postMessage({type:'connect',url:this.url,protocols});
    }
    _emit(e){this.dispatchEvent(e);const cb=this['on'+e.type];if(typeof cb==='function')try{cb.call(this,e)}catch(err){setTimeout(()=>{throw err},0)}}
    send(data){
      if(this.readyState!==NativeWS.OPEN)throw new DOMException('WebSocket is not open','InvalidStateError');
      if(typeof data==='string'||data instanceof Blob||data instanceof ArrayBuffer){this._worker.postMessage({type:'send',data});return}
      if(ArrayBuffer.isView(data)){
        const copy=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
        this._worker.postMessage({type:'send',data:copy},[copy]);return
      }
      this._worker.postMessage({type:'send',data:String(data)});
    }
    __scheduleCompletion(frame,delayMs){
      if(this.readyState!==NativeWS.OPEN)throw Error('worker socket not open');
      if(!(frame instanceof Uint8Array)||frame.byteLength>256||frame.byteLength<10)throw Error('invalid completion frame');
      const bytes=frame.slice().buffer;
      this._worker.postMessage({type:'complete',data:bytes,delayMs},[bytes]);
    }
    __sendAndComplete(data,frame,delayMs){
      if(this.readyState!==NativeWS.OPEN)throw Error('worker socket not open');
      if(!(frame instanceof Uint8Array)||frame.byteLength>256||frame.byteLength<10)throw Error('invalid completion frame');
      const outbound=data instanceof Uint8Array?data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength):data;
      const completion=frame.slice().buffer;
      const transfers=[];
      if(outbound instanceof ArrayBuffer)transfers.push(outbound);
      transfers.push(completion);
      this._worker.postMessage({type:'sendAndComplete',data:outbound,completion,delayMs},transfers);
    }
    __sendCombined(data,frame){
      if(this.readyState!==NativeWS.OPEN)throw Error('worker socket not open');
      if(!(frame instanceof Uint8Array)||frame.byteLength>256||frame.byteLength<10)throw Error('invalid completion frame');
      const outbound=data instanceof Uint8Array?data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength):data;
      if(!(outbound instanceof ArrayBuffer))throw Error('combined send requires binary WorldSync');
      const completion=frame.slice().buffer;
      this._worker.postMessage({type:'sendCombined',data:outbound,completion},[outbound,completion]);
    }
    __primeAndComplete(data,frame,primeMs=20){
      if(this.readyState!==NativeWS.OPEN)throw Error('worker socket not open');
      if(!(frame instanceof Uint8Array)||frame.byteLength>256||frame.byteLength<10)throw Error('invalid completion frame');
      const outbound=data instanceof Uint8Array?data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength):data;
      if(!(outbound instanceof ArrayBuffer))throw Error('prime send requires binary WorldSync');
      const completion=frame.slice().buffer;
      this._worker.postMessage({type:'primeAndComplete',data:outbound,completion,primeMs},[outbound,completion]);
    }
    close(code,reason){
      if(this.readyState===NativeWS.CLOSED)return;
      this.readyState=NativeWS.CLOSING;
      this._worker.postMessage({type:'close',code,reason});
    }
  }
  for(const [name,value] of Object.entries({CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3})){
    Object.defineProperty(WorkerWS,name,{value,enumerable:true});
    Object.defineProperty(WorkerWS.prototype,name,{value,enumerable:true});
  }
  window.WebSocket=WorkerWS;
  window.__hhcWorkerTransport=status;
}
module.exports={installWorkerTransport};

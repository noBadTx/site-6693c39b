export type Segment = {start:number; end:number; text:string};
type Options = {signal:AbortSignal; maxSeconds:number; resumeFrame:number; streaming?:boolean; beforeRecognize:(seconds:number)=>Promise<void>; onStage:(s:string)=>void; onBytes:(bytes:number,total:number)=>void; onChunk:(rows:Segment[],frame:number,total:number)=>void};
const rate=16000;
// One interval is in flight at a time. A checkpoint is advanced only after
// its rows have reached the editor, so aborting an inference cannot skip it.
export async function transcribe(file:File,o:Options){
 const {signal}=o;
 o.onStage('Decoding your recording…');
 const source=o.streaming?await (await import('./recording-source')).openRecording(file):null;
 try{
 const buffer=source?null:await new OfflineAudioContext(1,1,rate).decodeAudioData(await file.arrayBuffer());
 signal.throwIfAborted();
 const seconds=source?.seconds??buffer?.duration??0;
 if(!(Number.isFinite(seconds)&&seconds>0))throw Error('No audio could be decoded.');
 if(seconds>o.maxSeconds)throw Error(`This file exceeds the ${o.maxSeconds/60}-minute limit.`);
 await o.beforeRecognize(seconds);signal.throwIfAborted();
 const worker=new Worker('/__shipsite/media/worker.mjs',{type:'module'});
 let seq=0;
 function call(type:string,audio?:Float32Array<ArrayBuffer>):Promise<Segment[]>{return new Promise((resolve,reject)=>{
  const id=++seq;const abort=()=>reject(new DOMException('Stopped','AbortError'));
  function clean(){signal.removeEventListener('abort',abort)}
  if(signal.aborted){abort();return}signal.addEventListener('abort',abort,{once:true});
  worker.onerror=()=>{clean();reject(Error('Speech processing could not start in this browser.'))};
  worker.onmessage=({data})=>{if(typeof data.bytes==='number'){o.onBytes(data.bytes,data.total);return}if(data.id!==id)return;clean();if(data.ok)resolve(data.segments??[]);else reject(Error(data.error||'Speech recognition stopped.'))};
  worker.postMessage({type,id,audio},audio?[audio.buffer]:[]);
 })}
 try{
  o.onStage('Loading the English speech model…');await call('load');
  o.onStage('Model ready. Recognizing English speech…');
  if(source){let start=o.resumeFrame;for await(const pcm of source.windows(start,signal)){const end=start+pcm.length,rows=await call('recognize',pcm);signal.throwIfAborted();o.onChunk(rows.map(r=>({...r,start:r.start+start/rate,end:r.end+start/rate})),end,Math.round(seconds*rate));start=end}return}
  if(!buffer)throw Error('Recording unavailable.');
  for(let start=o.resumeFrame;start<buffer.length;){
   signal.throwIfAborted();let end=Math.min(start+16*rate,buffer.length);
   // Prefer a quiet boundary in the final two seconds, without dropping samples.
   if(end<buffer.length){const ch=buffer.getChannelData(0);let best=Infinity,cut=end;for(let i=end-2*rate;i+320<=end;i+=320){let energy=0;for(let j=i;j<i+320;j++)energy+=ch[j]*ch[j];if(energy<best){best=energy;cut=i+160}}end=cut}
   const pcm=new Float32Array(end-start);for(let c=0;c<buffer.numberOfChannels;c++){const ch=buffer.getChannelData(c);for(let i=0;i<pcm.length;i++)pcm[i]+=ch[start+i]/buffer.numberOfChannels}
   const rows=await call('recognize',pcm);signal.throwIfAborted();o.onChunk(rows.map(r=>({...r,start:r.start+start/rate,end:r.end+start/rate})),end,buffer.length);start=end;
  }
 }finally{worker.terminate()}
 }finally{source?.dispose()}
}

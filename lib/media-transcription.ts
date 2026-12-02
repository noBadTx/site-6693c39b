export type Segment = {start:number; end:number; text:string};
type Options = {signal:AbortSignal; maxSeconds:number; resumeFrame:number; onStage:(s:string)=>void; onBytes:(bytes:number)=>void; onChunk:(rows:Segment[],frame:number,total:number)=>void};
const rate=16000;
// One interval is in flight at a time. A checkpoint is advanced only after
// its rows have reached the editor, so aborting an inference cannot skip it.
export async function transcribe(file:File,o:Options){
 const {signal}=o;
 o.onStage('Decoding your recording…');
 const ctx=new OfflineAudioContext(1,1,rate);
 const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
 signal.throwIfAborted();
 if(!buffer.length||!Number.isFinite(buffer.duration))throw Error('No audio could be decoded.');
 if(buffer.duration>o.maxSeconds)throw Error(`This file exceeds the ${o.maxSeconds/60}-minute limit.`);
 const worker=new Worker('/__shipsite/media/worker.mjs',{type:'module'});
 let seq=0;
 function call(type:string,audio?:Float32Array<ArrayBuffer>):Promise<Segment[]>{return new Promise((resolve,reject)=>{
  const id=++seq;const abort=()=>reject(new DOMException('Stopped','AbortError'));
  function clean(){signal.removeEventListener('abort',abort)}
  if(signal.aborted){abort();return}signal.addEventListener('abort',abort,{once:true});
  worker.onerror=()=>{clean();reject(Error('Speech processing could not start in this browser.'))};
  worker.onmessage=({data})=>{if(typeof data.bytes==='number'){o.onBytes(data.bytes);return}if(data.id!==id)return;clean();if(data.ok)resolve(data.segments??[]);else reject(Error(data.error||'Speech recognition stopped.'))};
  worker.postMessage({type,id,audio},audio?[audio.buffer]:[]);
 })}
 try{
  o.onStage('Loading the English speech model…');await call('load');
  o.onStage('Recognizing English speech…');
  for(let start=o.resumeFrame;start<buffer.length;){
   signal.throwIfAborted();let end=Math.min(start+16*rate,buffer.length);
   // Prefer a quiet boundary in the final two seconds, without dropping samples.
   if(end<buffer.length){const ch=buffer.getChannelData(0);let best=Infinity,cut=end;for(let i=end-2*rate;i+320<=end;i+=320){let energy=0;for(let j=i;j<i+320;j++)energy+=ch[j]*ch[j];if(energy<best){best=energy;cut=i+160}}end=cut}
   const pcm=new Float32Array(end-start);for(let c=0;c<buffer.numberOfChannels;c++){const ch=buffer.getChannelData(c);for(let i=0;i<pcm.length;i++)pcm[i]+=ch[start+i]/buffer.numberOfChannels}
   const rows=await call('recognize',pcm);signal.throwIfAborted();o.onChunk(rows.map(r=>({...r,start:r.start+start/rate,end:r.end+start/rate})),end,buffer.length);start=end;
  }
 }finally{worker.terminate()}
}

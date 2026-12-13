import {uiStringsFor} from './ui-strings';
export const speechLanguages = {en:'speechEnglish',zh:'speechMandarin',es:'speechSpanish',fr:'speechFrench'} as const;
export type SpeechLanguage = keyof typeof speechLanguages;
const ui = uiStringsFor('en');
export type Segment = {start:number; end:number; text:string};
type Options = {model:'tiny'|'small';language:SpeechLanguage; signal:AbortSignal; maxSeconds:number; resumeFrame:number; streaming?:boolean; beforeRecognize:(seconds:number)=>Promise<void>; onStage:(s:string)=>void; onBytes:(bytes:number,total:number)=>void; onChunk:(rows:Segment[],frame:number,total:number)=>void};
const rate=16000;

function monoWindow(buffer:AudioBuffer,start:number,end:number){
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
 const pcm=new Float32Array(end-start);
 if(channels.length===1){pcm.set(channels[0].subarray(start,end));return pcm}
 let mixedEnergy=0,strongestEnergy=0,strongest=channels[0];
 for(const ch of channels){
  let energy=0;
  for(let i=0;i<pcm.length;i++){const sample=ch[start+i];pcm[i]+=sample/channels.length;energy+=sample*sample}
  if(energy>strongestEnergy){strongestEnergy=energy;strongest=ch}
 }
 for(const sample of pcm)mixedEnergy+=sample*sample;
 // An inverted or phase-shifted channel can erase otherwise clear speech.
 // Only bypass the normal mix after a substantial loss from cancellation.
 if(mixedEnergy*channels.length**2<strongestEnergy*0.1)pcm.set(strongest.subarray(start,end));
 return pcm;
}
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
 const label=o.model==='small'?'Accurate':'Fast';
 const failure=o.model==='small'?ui.smallFailed:ui.fastFailed;
 const worker=new Worker('/__shipsite/media/worker.mjs',{type:'module'});
 let seq=0;
 function call(type:string,audio?:Float32Array<ArrayBuffer>):Promise<Segment[]>{return new Promise((resolve,reject)=>{
  const id=++seq;const abort=()=>reject(new DOMException('Stopped','AbortError'));
  function clean(){signal.removeEventListener('abort',abort)}
  if(signal.aborted){abort();return}signal.addEventListener('abort',abort,{once:true});
  worker.onerror=()=>{clean();reject(Error(failure))};
  worker.onmessage=({data})=>{if(typeof data.bytes==='number'){o.onBytes(data.bytes,data.total);return}if(data.id!==id)return;clean();if(data.ok)resolve(data.segments??[]);else reject(Error(type==='load'||o.model==='small'?failure:data.error||failure))};
  worker.postMessage({type,id,audio,model:o.model,language:o.language},audio?[audio.buffer]:[]);
 })}
 try{
  o.onStage(label+' · '+ui.loadingSpeech);await call('load');
  o.onStage(label+' · '+ui.recognizingSpeech.replace('{language}',ui[speechLanguages[o.language]]));
  if(source){let start=o.resumeFrame;for await(const pcm of source.windows(start,signal)){const end=start+pcm.length,rows=await call('recognize',pcm);signal.throwIfAborted();o.onChunk(rows.map(r=>({...r,start:r.start+start/rate,end:r.end+start/rate})),end,Math.round(seconds*rate));start=end}return}
  if(!buffer)throw Error('Recording unavailable.');
  for(let start=o.resumeFrame;start<buffer.length;){
   signal.throwIfAborted();let end=Math.min(start+16*rate,buffer.length);
   // Prefer a quiet boundary in the final two seconds, without dropping samples.
   if(end<buffer.length){const ch=buffer.getChannelData(0);let best=Infinity,cut=end;for(let i=end-2*rate;i+320<=end;i+=320){let energy=0;for(let j=i;j<i+320;j++)energy+=ch[j]*ch[j];if(energy<best){best=energy;cut=i+160}}end=cut}
   const pcm=monoWindow(buffer,start,end);
   const rows=await call('recognize',pcm);signal.throwIfAborted();o.onChunk(rows.map(r=>({...r,start:r.start+start/rate,end:r.end+start/rate})),end,buffer.length);start=end;
  }
 }finally{worker.terminate()}
 }finally{source?.dispose()}
}

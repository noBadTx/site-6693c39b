// Long recordings are demuxed from Blob slices. Keep at most one recognition
// window and the decoder's packet queue in memory, not hours of decoded PCM.
import {Input,BlobSource,ALL_FORMATS,AudioBufferSink} from 'mediabunny';
const rate=16000;
export async function openRecording(file:File){
 const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
 try{const track=await input.getPrimaryAudioTrack();if(!track)throw Error('No audio track was found.');
 const first=await track.getFirstTimestamp(),seconds=(await track.computeDuration())-first;
 if(!(Number.isFinite(seconds)&&seconds>0))throw Error('No audio could be decoded.');
 return {seconds,dispose:()=>input.dispose(),async *windows(start:number,signal:AbortSignal){
  const sink=new AudioBufferSink(track);let pos=start,window=new Float32Array(16*rate),used=0;
  // Start just before the checkpoint so the packet containing it is decoded.
  for await(const {buffer,timestamp} of sink.buffers(first+Math.max(0,start/rate-1))){
   signal.throwIfAborted();const base=Math.round((timestamp-first)*rate),stop=Math.round((timestamp-first+buffer.duration)*rate);
   const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
   for(;pos<stop;pos++){const t=(pos-base)*buffer.sampleRate/rate;let v=0;if(t>=0){const i=Math.min(buffer.length-1,Math.floor(t)),k=Math.min(i+1,buffer.length-1);for(const ch of channels)v+=(ch[i]+(ch[k]-ch[i])*(t-Math.floor(t)))/channels.length}window[used++]=v;
    if(used===window.length){yield window;window=new Float32Array(16*rate);used=0}
   }
  }
  if(used)yield window.slice(0,used);
 }};
 }catch(e){input.dispose();throw e}
}

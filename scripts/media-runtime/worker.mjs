import { env, pipeline } from './transformers.mjs';
import * as ort from './ort.webgpu.mjs';
import {createPinnedModelFetch} from './pinned-model-fetch.mjs';
import modelParts from './model-parts.mjs';
import {buildTranscriptHighlights} from './transcript-highlights.mjs';
import {createPinnedAssetsFetch} from './pinned-assets-fetch.mjs';
import compressedAssets from './compressed-assets.mjs';
env.allowRemoteModels=false;env.allowLocalModels=true;env.localModelPath='/__shipsite/media/models/';
env.useBrowserCache=false;env.useWasmCache=false;
let total=0, model, language;
const received=new Map();
let bytes=0, reported=0;

env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths={mjs:'/__shipsite/media/ort-wasm-simd-threaded.asyncify.mjs',wasm:'/__shipsite/media/ort-wasm-simd-threaded.asyncify.wasm'};
let transcriber, vad;
// Tensor interface from the pinned Silero MIT-licensed wrapper; LICENSE is
// retained in the prepared assets. No filename/expected text enters detection.
async function speechEvidence(audio) {
 let state=new ort.Tensor('float32',new Float32Array(256),[2,1,128]);let context=new Float32Array(64);
 let voiced=0,longest=0,consecutive=0,peakProbability=0;
 try {
  for(let offset=0;offset<audio.length;offset+=512) {
   const samples=new Float32Array(576);samples.set(context);samples.set(audio.subarray(offset,offset+512),64);
   const input=new ort.Tensor('float32',samples,[1,576]);const sr=new ort.Tensor('int64',new BigInt64Array([16000n]),[]);
   const result=await vad.run({input,sr,state});state.dispose();input.dispose();sr.dispose();state=result.stateN;
   const probability=Number(result.output.data[0]);result.output.dispose();peakProbability=Math.max(peakProbability,probability);
   if(probability>=0.5){voiced++;consecutive++;longest=Math.max(longest,consecutive);}else consecutive=0;
   context=samples.slice(-64);
  }
 }finally{state.dispose();}
 return {detected:longest>=3&&voiced>=6,voicedMs:voiced*32,peakProbability};
}
self.onmessage=async ({data})=>{
 const start=performance.now();
 let partialTranscript;
 try {
  if(data.type==='load') {
   if(model || !['tiny','small'].includes(data.model))throw Error('Invalid model');
   model=data.model;language=data.language;
   const prefix=`/models/whisper-${model}/`;
   const weights=modelParts.filter(item=>item.path.includes(prefix));
   const parts=new Set(weights.flatMap(item=>item.parts.map(part=>part.path)));
   const selected=compressedAssets.filter(({path})=>path.includes('/models/parts/')?parts.has(path):!path.includes('/models/whisper-')||path.includes(prefix));
   total=selected.reduce((n,e)=>n+e.compressed.bytes,0);
   const assetFetch=createPinnedAssetsFetch(selected,{origin:self.location.origin,fetchImpl:fetch,onAssetRead:(_n,path,offset)=>{const previous=received.get(path)||0;if(offset<=previous)return;received.set(path,offset);bytes+=offset-previous;if(!reported||bytes===total||bytes-reported>=65536){reported=bytes;self.postMessage({bytes,total})}}});
   env.fetch=weights.reduce((fetchImpl,item)=>createPinnedModelFetch(item,{origin:self.location.origin,fetchImpl}),assetFetch);
   env.backends.onnx.wasm.wasmBinary=new Uint8Array(await (await assetFetch('/__shipsite/media/ort-wasm-simd-threaded.asyncify.wasm')).arrayBuffer());
   transcriber=await pipeline('automatic-speech-recognition',`whisper-${model}`,{device:'wasm',dtype:'q8',local_files_only:true,session_options:{graphOptimizationLevel:'disabled'}});
   const vadBytes=new Uint8Array(await (await assetFetch('/__shipsite/media/models/vad/silero_vad.onnx')).arrayBuffer());
   vad=await ort.InferenceSession.create(vadBytes,{executionProviders:['wasm'],graphOptimizationLevel:'disabled'});
   self.postMessage({bytes,total});self.postMessage({id:data.id,ok:true,type:'loaded',durationMs:performance.now()-start});return;
  }
  if(!transcriber||model!==data.model||language!==data.language)throw Error('Model is not loaded');
  // The caller transfers a single bounded interval, not the whole recording.
  if(!(data.audio instanceof Float32Array)||!data.audio.length||data.audio.length>16000*20||data.audio.some(x=>!Number.isFinite(x)))throw Error('Invalid audio interval');
  const duration=data.audio.length/16000;
  const speech=await speechEvidence(data.audio);
  if(!speech.detected){self.postMessage({id:data.id,ok:true,segments:[]});return;}
  if(!['en','zh','es','fr'].includes(data.language))throw Error('Unsupported recording language');
  const result=await transcriber(data.audio,{language:data.language,task:'transcribe',return_timestamps:true,max_new_tokens:256});
  const chunks=Array.isArray(result.chunks)?result.chunks:[];
  const segments=chunks.flatMap((c,i)=>{
   const text=String(c.text||'').trim();const a=c.timestamp?.[0],b=c.timestamp?.[1]??chunks[i+1]?.timestamp?.[0]??duration;
   return text&&Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&a<duration&&b>a?[{text,start:a,end:Math.min(duration,b)}]:[];
  });
  // If the decoder emitted words without usable sub-intervals, the source
  // interval is still known exactly: only that PCM was submitted to Whisper.
  const text=String(result.text||'').trim();
  if(text&&segments.map(c=>c.text).join('').replace(/\s/g,'')!==text.replace(/\s/g,''))segments.splice(0,segments.length,{text,start:0,end:duration});
  self.postMessage({id:data.id,ok:true,segments});
 }catch(error){self.postMessage({id:data.id,ok:false,error:String(error?.message??error)});}
};

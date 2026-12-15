import {useEffect,useRef,useState} from 'react';
import {uiStringsFor} from './ui-strings';

const ui=uiStringsFor('en');
type Phase='idle'|'requesting'|'recording'|'finishing';
type Session={
 stream?:MediaStream;recorder?:MediaRecorder;chunks:Blob[];
 timer?:ReturnType<typeof setTimeout>;ticker?:ReturnType<typeof setInterval>;
 startedAt?:number;stoppedAt?:number;finalizing?:boolean;
};
function stopTimers(session:Session){
 clearTimeout(session.timer);clearInterval(session.ticker);
 session.timer=undefined;session.ticker=undefined;
}
function release(session:Session){
 stopTimers(session);
 const recorder=session.recorder;session.recorder=undefined;
 if(recorder){
  recorder.onstop=recorder.onerror=recorder.ondataavailable=null;
  try{if(recorder.state!=='inactive')recorder.stop()}catch{/* The device may already have disconnected. */}
 }
 const stream=session.stream;session.stream=undefined;
 stream?.getTracks().forEach(track=>track.stop());
}
function captureError(error:unknown){
 const name=error&&typeof error==='object'&&'name' in error?String(error.name):'';
 if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(name))return ui.microphoneDenied;
 if(['NotFoundError','DevicesNotFoundError'].includes(name))return ui.microphoneMissing;
 return ui.microphoneUnavailable;
}

export function useMicrophone(onFile:(file:File)=>Promise<boolean>,maxSeconds:number){
 const [phase,setPhase]=useState<Phase>('idle');
 const [elapsed,setElapsed]=useState(0),[error,setError]=useState('');
 const live=useRef<Session|null>(null);
 useEffect(()=>()=>{
  const session=live.current;live.current=null;
  if(session){release(session);session.chunks.length=0}
 },[]);
 function end(session:Session,message:string){
  if(live.current!==session)return;
  live.current=null;release(session);session.chunks.length=0;
  setPhase('idle');setError(message);
 }
 function stop(session=live.current){
  if(!session||live.current!==session||session.finalizing)return;
  const recorder=session.recorder;
  if(!recorder){end(session,'');return}
  if(recorder.state==='inactive'||session.stoppedAt!==undefined)return;
  session.stoppedAt=performance.now();stopTimers(session);
  setElapsed(Math.max(0,session.stoppedAt-(session.startedAt??session.stoppedAt))/1000);
  setPhase('finishing');
  // stop() queues the final dataavailable before stop. Do not detach these
  // listeners or construct the File until the recorder's stop event arrives.
  try{recorder.stop()}catch{end(session,ui.microphoneUnavailable)}
 }
 async function start(){
  if(live.current)return;
  setError('');
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
   setError(ui.microphoneUnavailable);return;
  }
  const session:Session={chunks:[]};live.current=session;setPhase('requesting');
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(live.current!==session){stream.getTracks().forEach(track=>track.stop());return}
   session.stream=stream;
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported?.(type));
   const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:64000});
   session.recorder=recorder;
   recorder.ondataavailable=({data})=>{
    if(live.current===session&&session.recorder===recorder&&!session.finalizing&&data.size)session.chunks.push(data);
   };
   recorder.onerror=()=>{if(session.recorder===recorder)end(session,ui.microphoneUnavailable)};
   recorder.onstop=async()=>{
    if(live.current!==session||session.recorder!==recorder||session.finalizing)return;
    session.finalizing=true;
    const stopped=session.stoppedAt??performance.now();
    const elapsedMs=Math.max(0,stopped-(session.startedAt??stopped));
    const chunks=session.chunks.splice(0);
    const type=chunks.find(chunk=>chunk.type)?.type||recorder.mimeType||mimeType||'';
    release(session);
    setElapsed(elapsedMs/1000);setPhase('finishing');
    if(!chunks.length){end(session,ui.microphoneEmpty);return}
    try{
     const container=type.split(';')[0].toLowerCase();
     const ext=container.includes('mp4')?'m4a':container.includes('ogg')?'ogg':container.includes('wav')?'wav':container.includes('webm')?'webm':'audio';
     let blob=new Blob(chunks,{type});
     if(ext==='webm'&&elapsedMs>0){
      // Some recorders omit the WebM duration. Preserve the original bytes
      // if metadata repair is unavailable; validation still decodes the file.
      try{
       const {fixWebmDuration}=await import('@fix-webm-duration/fix');
       if(live.current!==session)return;
       const fixed=await fixWebmDuration(blob,elapsedMs,{logger:false});
       if(fixed.size)blob=fixed;
      }catch{/* Decoded duration is also available to the player. */}
     }
     if(live.current!==session)return;
     const file=new File([blob],`${ui.microphoneFile}.${ext}`,{type:type||blob.type});
     const accepted=await onFile(file);
     end(session,accepted?'':ui.invalidRecording);
    }catch{end(session,ui.invalidRecording)}
   };
   recorder.start(1000);
   if(live.current!==session||session.recorder!==recorder)return;
   session.startedAt=performance.now();setElapsed(0);setPhase('recording');
   session.ticker=setInterval(()=>{
    if(live.current===session&&session.startedAt!==undefined&&session.stoppedAt===undefined&&!session.finalizing){
     setElapsed(Math.max(0,performance.now()-session.startedAt)/1000);
    }
   },250);
   session.timer=setTimeout(()=>stop(session),Math.max(1,maxSeconds-1)*1000);
  }catch(reason){end(session,captureError(reason))}
 }
 return {phase,elapsed,error,clearError:()=>setError(''),start,stop};
}

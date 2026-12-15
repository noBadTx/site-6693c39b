import {useEffect,useRef,useState} from 'react';
import {uiStringsFor} from './ui-strings';

const ui=uiStringsFor('en');
type Phase='idle'|'requesting'|'recording'|'finishing';
type Session={
 stream?:MediaStream;
 recorder?:MediaRecorder;
 timer?:ReturnType<typeof setTimeout>;
 stopping?:boolean;
};

function closeStream(session:Session){
 const stream=session.stream;
 session.stream=undefined;
 stream?.getTracks().forEach(track=>{
  try{track.stop()}catch{/* Still release the other tracks. */}
 });
}
function clearTimer(session:Session){
 clearTimeout(session.timer);
 session.timer=undefined;
}
function release(session:Session){
 clearTimer(session);
 const recorder=session.recorder;
 session.recorder=undefined;
 if(recorder){
  recorder.onstop=recorder.onerror=recorder.ondataavailable=null;
  try{
   if(!session.stopping&&recorder.state!=='inactive')recorder.stop();
  }catch{/* A recorder failure must not prevent track cleanup. */}
 }
 closeStream(session);
}

export function useMicrophone(onFile:(file:File)=>Promise<void|boolean>,onStatus:(message:string)=>void,maxSeconds:number){
 const [phase,setPhase]=useState<Phase>('idle');
 const live=useRef<Session|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{
  mounted.current=true;
  return()=>{
   mounted.current=false;
   const session=live.current;
   live.current=null;
   if(session)release(session);
  };
 },[]);
 function end(session:Session,message:string){
  if(live.current!==session)return;
  live.current=null;
  release(session);
  setPhase('idle');onStatus(message);
 }
 function cancel(){
  const session=live.current;
  if(session)end(session,'');
 }
 function finishing(session:Session){
  session.stopping=true;
  clearTimer(session);
  setPhase('finishing');onStatus(ui.microphoneFinishing);
 }
 function stop(){
  const session=live.current;
  if(!session||session.stopping)return;
  const recorder=session.recorder;
  // The existing Desk uses stop to withdraw a pending permission request.
  if(!recorder){cancel();return}
  finishing(session);
  try{
   // Recover even if the browser never dispatches the final stop event.
   session.timer=setTimeout(()=>{
    if(session.recorder===recorder)end(session,ui.microphoneUnavailable);
   },10000);
   if(recorder.state!=='inactive')recorder.stop();
   // Keep the handlers for the final data chunk, not the live microphone.
   closeStream(session);
  }catch{end(session,ui.microphoneUnavailable)}
 }
 async function start(){
  if(!mounted.current||live.current)return;
  if(typeof navigator==='undefined'||!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
   onStatus(ui.microphoneUnavailable);return;
  }
  const session:Session={};
  live.current=session;
  setPhase('requesting');onStatus(ui.microphoneRequesting);
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   session.stream=stream;
   if(live.current!==session){closeStream(session);return}
   const tracks=stream.getAudioTracks?.()??stream.getTracks();
   if(!tracks.some(track=>track.readyState!=='ended')){end(session,ui.microphoneUnavailable);return}
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported?.(type));
   const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:64000});
   session.recorder=recorder;
   const ownsRecorder=()=>live.current===session&&session.recorder===recorder;
   const chunks:Blob[]=[];
   recorder.ondataavailable=({data})=>{if(ownsRecorder()&&data?.size)chunks.push(data)};
   recorder.onerror=()=>{if(ownsRecorder())end(session,ui.microphoneUnavailable)};
   const started=performance.now();
   recorder.onstop=async()=>{
    if(!ownsRecorder())return;
    if(!session.stopping)finishing(session);
    // Retire this recorder before any await so duplicate events cannot commit twice.
    release(session);
    try{
     const elapsed=performance.now()-started;
     if(!chunks.length){end(session,ui.microphoneEmpty);return}
     const type=recorder.mimeType||chunks[0].type;
     const ext=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm';
     let blob=new Blob(chunks,{type});
     if(ext==='webm'){
      const {fixWebmDuration}=await import('@fix-webm-duration/fix');
      if(live.current!==session)return;
      blob=await fixWebmDuration(blob,elapsed,{logger:false});
     }
     if(live.current!==session)return;
     if(!blob.size){end(session,ui.microphoneEmpty);return}
     const accepted=await onFile(new File([blob],`${ui.microphoneFile}.${ext}`,{type}));
     end(session,accepted===false?'':ui.microphoneReady);
    }catch{end(session,ui.microphoneUnavailable)}
   };
   recorder.start(1000);
   if(!ownsRecorder()||session.stopping)return;
   session.timer=setTimeout(()=>{if(ownsRecorder())stop()},Math.max(1,maxSeconds-1)*1000);
   setPhase('recording');onStatus(ui.microphoneRecording);
  }catch(error){
   const name=error&&typeof error==='object'&&'name' in error?String(error.name):'';
   end(session,['NotAllowedError','PermissionDeniedError','SecurityError'].includes(name)?ui.microphoneDenied:ui.microphoneUnavailable);
  }
 }
 return {phase,start,stop,cancel};
}

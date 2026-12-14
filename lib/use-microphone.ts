import {useEffect,useRef,useState} from 'react';
import {uiStringsFor} from './ui-strings';

const ui=uiStringsFor('en');
type Phase='idle'|'requesting'|'recording'|'finishing';
type Session={stream?:MediaStream;recorder?:MediaRecorder;timer?:ReturnType<typeof setTimeout>;stopping?:boolean};
function release(session:Session){
 clearTimeout(session.timer);
 if(session.recorder){
  const recorder=session.recorder;
  recorder.onstop=recorder.onerror=recorder.ondataavailable=null;
  try{if(recorder.state!=='inactive')recorder.stop()}catch{/* Always release the tracks below. */}
 }
 session.stream?.getTracks().forEach(track=>{track.onended=null;track.stop()});
}

export function useMicrophone(onFile:(file:File)=>Promise<boolean|void>,onStatus:(message:string)=>void,maxSeconds:number){
 const [phase,setPhase]=useState<Phase>('idle');
 const live=useRef<Session|null>(null);
 useEffect(()=>()=>{const session=live.current;live.current=null;if(session)release(session)},[]);
 function end(session:Session,message?:string){
  if(live.current!==session)return;
  live.current=null;release(session);setPhase('idle');if(message!==undefined)onStatus(message);
 }
 function cancel(){const session=live.current;if(session&&!session.stopping)end(session,'')}
 function stop(session=live.current){
  if(!session||session!==live.current||session.stopping)return;
  if(!session.recorder){cancel();return}
  if(session.recorder.state==='inactive'){end(session,ui.microphoneUnavailable);return}
  session.stopping=true;clearTimeout(session.timer);
  setPhase('finishing');onStatus(ui.microphoneFinishing);
  try{
   session.recorder.stop();
   session.timer=setTimeout(()=>end(session,ui.microphoneUnavailable),15000);
  }catch{end(session,ui.microphoneUnavailable)}
 }
 async function start(){
  if(live.current)return;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){onStatus(ui.microphoneUnavailable);return}
  const session:Session={};live.current=session;setPhase('requesting');onStatus(ui.microphoneRequesting);
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(live.current!==session){stream.getTracks().forEach(track=>track.stop());return}
   session.stream=stream;
   if(!stream.getAudioTracks().some(track=>track.readyState==='live')){end(session,ui.microphoneUnavailable);return}
   for(const track of stream.getAudioTracks())track.onended=()=>{if(!session.stopping)end(session,ui.microphoneUnavailable)};
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
   const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),audioBitsPerSecond:64000});session.recorder=recorder;
   const chunks:Blob[]=[];
   recorder.ondataavailable=({data})=>{if(data.size)chunks.push(data)};
   recorder.onerror=()=>end(session,ui.microphoneUnavailable);
   const started=performance.now();
   recorder.onstop=async()=>{
    if(live.current!==session)return;
    if(!session.stopping){end(session,ui.microphoneUnavailable);return}
    const elapsed=performance.now()-started;
    release(session);
    setPhase('finishing');onStatus(ui.microphoneFinishing);
    try{
     if(!chunks.length){end(session,ui.microphoneEmpty);return}
     const type=recorder.mimeType||chunks[0].type;
     const ext=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm';
     let blob=new Blob(chunks,{type});
     if(ext==='webm'){
      const {fixWebmDuration}=await import('@fix-webm-duration/fix');
      blob=await fixWebmDuration(blob,elapsed,{logger:false});
     }
     if(live.current!==session)return;
     const accepted=await onFile(new File([blob],`${ui.microphoneFile}.${ext}`,{type}));
     end(session,accepted===false?undefined:ui.microphoneReady);
    }catch{end(session,ui.microphoneUnavailable)}
   };
   recorder.start(1000);setPhase('recording');onStatus(ui.microphoneRecording);
   session.timer=setTimeout(()=>stop(session),Math.max(1,maxSeconds-1)*1000);
  }catch(error){
   end(session,error instanceof DOMException&&['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error.name)?ui.microphoneDenied:ui.microphoneUnavailable);
  }
 }
 return {phase,start,stop,cancel};
}

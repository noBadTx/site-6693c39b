'use client';
import {useState,useRef,useEffect,useLayoutEffect,useReducer,type KeyboardEvent} from 'react';
import {speechLanguages,transcribe,type SpeechLanguage} from '../../lib/media-transcription';
import {authorize,settle,bundle,clock,save,transcript,subtitles,editTranscript,editSubtitles,validateRecording,type Entry,type Batch} from '../../lib/desk-batch';
import {plans,readAccount,type AccountState} from '../../lib/allowances';
import {uiStringsFor} from '../../lib/ui-strings';
import {useMicrophone} from '../../lib/use-microphone';
import {reportSiteEvent} from '../../lib/site-events';
const ui=uiStringsFor('en');
const sources=['file','microphone'] as const;
type Source=typeof sources[number];
type Format='txt'|'srt';
type PlaybackLease={player:HTMLAudioElement;url:string;generation:number;attempt:number;disposed:boolean;mime:string};
const marks = {
 sound: 'M3 9v6m4-10v14m5-17v20m5-17v14m4-10v6',
 copy: 'M8 8h12v13H8zM5 16H3V3h12v2',
 download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 play: 'M7 4l12 8-12 8z',
 pause: 'M8 5v14m8-14v14',
 file: 'M6 3h8l5 5v13H6zM14 3v6h5M9 14h7M9 17h5',
 mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8',
};
function Mark({name}:{name:keyof typeof marks}) {
 return <svg className="desk-mark" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={marks[name]}/></svg>;
}
// Display precision must not change playback positions or subtitle intervals.
function mediaTime(seconds:number,total=seconds){
 if(!Number.isFinite(seconds)||seconds<0)return clock(0);
 if(total<=0||total>=1)return clock(seconds);
 if(seconds>0&&seconds<0.001)return `<${clock(0)}.001`;
 return `${clock(0)}.${String(Math.floor(seconds*1000)).padStart(3,'0')}`;
}
export default function Desk(){
 const selection=useRef(0);
 const [source,setSource]=useState<Source>('file'),[switching,setSwitching]=useState(false);
 const [format,setFormat]=useState<Format>('txt');
 const tabs=useRef<Partial<Record<Source,HTMLSpanElement|null>>>({});
 const items=useRef<Entry[]>([]),batch=useRef<Batch>({id:''});const [,draw]=useReducer(n=>n+1,0);
 const [account,setAccount]=useState<AccountState|null>(null),[index,setIndex]=useState(0),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[duration,setDuration]=useState(0),[playing,setPlaying]=useState(false),[now,setNow]=useState(0),[bytes,setBytes]=useState(0),[modelSize,setModelSize]=useState(0);
 const [model,setModel]=useState<'tiny'|'small'>('tiny');
 const [language,setLanguage]=useState<SpeechLanguage>('en');
 const audio=useRef<HTMLAudioElement>(null),picker=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null);
 const binding=useRef<PlaybackLease|null>(null),generation=useRef(0);
 const [playbackError,setPlaybackError]=useState(false),[metadataReady,setMetadataReady]=useState(false),[runError,setRunError]=useState(false);
 const limits=plans[account?.plan??'free'];
 const microphone=useMicrophone(recording=>select([recording],true),limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle',locked=switching||busy||capturing;
 // A pending permission request is not a replacement. After start succeeds,
 // unmount the old player and editor. Retain the previous batch only for
 // settlement and rollback if the new recording is empty or cannot decode.
 const replacing=microphone.phase==='recording'||microphone.phase==='finishing';
 const entries=items.current,current=replacing?undefined:entries[index],file=current?.file,rows=current?.edited??current?.rows??[],seconds=(current?.frame??0)/16000,complete=current?.complete;
 const previewKey=current?.previewKey,decodedDuration=current?.duration??0;
 useEffect(()=>{
  const player=audio.current;
  if(!playing||locked||duration>=1||!player)return;
  let frame:number;
  const refresh=()=>{
   if(!owns(player))return;
   setNow(player.currentTime);
   if(!player.paused&&!player.ended)frame=requestAnimationFrame(refresh);
  };
  frame=requestAnimationFrame(refresh);
  return()=>cancelAnimationFrame(frame);
 },[playing,locked,duration,previewKey]);
 useEffect(()=>{let mounted=true;void readAccount().then(a=>{if(mounted)setAccount(a)}).catch(()=>{});return()=>{mounted=false;selection.current++;active.current?.abort()}},[]);
 useLayoutEffect(()=>{
  const player=audio.current;
  setDuration(decodedDuration);setNow(0);setPlaying(false);setPlaybackError(false);setMetadataReady(false);
  if(!file||!player)return;
  const url=URL.createObjectURL(file);
  const owner:PlaybackLease={player,url,generation:++generation.current,attempt:0,disposed:false,mime:file.type};
  binding.current=owner;
  // Assigning src already starts resource selection. A second load() here
  // can abort a play request made as soon as the new control is visible.
  player.src=url;
  return()=>{
   if(owner.disposed)return;
   owner.disposed=true;owner.attempt++;
   if(binding.current===owner)binding.current=null;
   // Detach only this lease, before revoking its URL. Never consult a new
   // element through audio.current while disposing an older recording.
   if(player.src===url){player.pause();player.removeAttribute('src');player.load()}
   URL.revokeObjectURL(url);
  };
 },[file,previewKey,decodedDuration]);
 function owns(player:HTMLAudioElement,owner=binding.current):owner is PlaybackLease{
  return !!owner&&!owner.disposed&&binding.current===owner&&owner.player===player&&audio.current===player&&player.src===owner.url&&(!player.currentSrc||player.currentSrc===owner.url);
 }
 function pausePreview(){
  const owner=binding.current;
  if(!owner||!owns(owner.player,owner))return;
  owner.attempt++;
  const player=owner.player;
  player.pause();setPlaying(false);setNow(player.currentTime);
 }
 function readDuration(player:HTMLAudioElement){
  if(!owns(player))return;
  // A streaming WebM can report Infinity even though the complete captured
  // file has already been decoded and its real duration is known.
  setDuration(Number.isFinite(player.duration)&&player.duration>0?player.duration:decodedDuration);
  if(player.readyState>=1)setMetadataReady(true);
 }
 function playbackFailure(player:HTMLAudioElement,operation:'play'|'media'|'seek',reason?:unknown,activation?:{trusted:boolean;active?:boolean}){
  const owner=binding.current;
  if(!owner||!owns(player,owner))return;
  const mediaError=player.error;
  const exception=reason&&typeof reason==='object'?reason as {name?:unknown;message?:unknown}:null;
  // Deliberately exclude the Blob URL, file name, media bytes and transcript.
  console.error('[desk:playback] '+JSON.stringify({operation,generation:owner.generation,attempt:owner.attempt,mime:owner.mime,activation,
   name:exception?.name?String(exception.name):undefined,message:exception?.message?String(exception.message):typeof reason==='string'?reason:undefined,
   mediaCode:mediaError?.code,mediaMessage:mediaError?.message,readyState:player.readyState,networkState:player.networkState,paused:player.paused,ended:player.ended,currentTime:player.currentTime}));
  if(!player.paused)player.pause();
  setPlaying(false);setPlaybackError(true);
 }
 function playingNow(player:HTMLAudioElement){
  if(!owns(player)||player.paused||player.ended||player.error)return;
  if(locked||active.current){pausePreview();return}
  readDuration(player);setPlaying(true);setPlaybackError(false);setNow(player.currentTime);
 }
 function resetProgress(){setBytes(0);setModelSize(0);setStatus('');setRunError(false)}
 async function select(files:File[],recorded=false){
  if(!files.length||active.current||switching||(!recorded&&capturing))return false;
  if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return false}
  const request=++selection.current,c=new AbortController();active.current=c;setSwitching(true);
  pausePreview();setStatus(ui.checkingRecording);
  let validated=false;
  const durations:number[]=[];
  try{
   // Keep the current batch, its edits and its playback URL until the entire replacement is usable.
   for(const candidate of files){
    durations.push(await validateRecording(candidate,account?.file_limit_seconds??limits.recording_minutes*60,!!account&&account.plan!=='free',c.signal));
    c.signal.throwIfAborted();
   }
   if(request!==selection.current)return false;
   if(!recorded&&entries.some(e=>e.rows.length||e.frame)&&!window.confirm(ui.microphoneReplace)){setStatus('');return false}
   validated=true;
   const nextBatch={id:crypto.randomUUID()};
   await settle(batch.current,entries);
   if(request!==selection.current||c.signal.aborted)return false;
   batch.current=nextBatch;
   items.current=files.map((file,i)=>({file,rows:[],frame:0,complete:false,recorded,duration:durations[i],previewKey:`${nextBatch.id}-${i}`}));
   setIndex(0);setFormat('txt');resetProgress();draw();return true;
  }catch(error){
   if(request===selection.current&&!c.signal.aborted){
    if(recorded&&!validated)console.error('[desk:recording] '+JSON.stringify({operation:'validate',name:error instanceof Error?error.name:'UnknownError',message:error instanceof Error?error.message:undefined,mime:files[0]?.type}));
    setStatus(validated?ui.closeBatchFailed:error instanceof RangeError?ui.recordingTooLong:recorded?'':ui.invalidRecording);
   }
   return false;
  }finally{
   if(active.current===c)active.current=null;
   if(request===selection.current)setSwitching(false);
  }
 }
 async function changeLanguage(next:SpeechLanguage,nextModel=model){
  if((next===language&&nextModel===model)||locked||active.current)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length);
  if(hasDraft){
   if(!window.confirm(nextModel!==model?ui.changeModel:ui.changeLanguage))return;
   const request=++selection.current;setSwitching(true);pausePreview();
   try{await settle(batch.current,entries)}catch{setStatus(ui.closeBatchFailed);return}finally{if(request===selection.current)setSwitching(false)}
   if(request!==selection.current)return;
   batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
   for(const entry of entries){entry.rows=[];delete entry.edited;delete entry.invalidSrt;delete entry.unaligned;entry.frame=0;entry.complete=false}
  }
  setModel(nextModel);setLanguage(next);setFormat('txt');resetProgress();
 }
 function toggleMicrophone(){
  if(switching||busy||active.current)return;
  if(capturing){microphone.stop();return}
  if(entries.some(v=>v.rows.length||v.frame)&&!window.confirm(ui.microphoneReplace))return;
  selection.current++;pausePreview();resetProgress();void microphone.start();
 }
 async function changeSource(next:Source){
  if(locked||active.current)return;
  if(next===source){tabs.current[next]?.focus();return}
  const request=++selection.current;
  pausePreview();
  if(batch.current.grant&&!batch.current.settled){
   setSwitching(true);
   try{await settle(batch.current,entries)}catch{if(request===selection.current)setStatus(ui.closeBatchFailed);return}
   finally{if(request===selection.current)setSwitching(false)}
   if(request!==selection.current)return;
  }
  items.current=[];batch.current={id:''};setIndex(0);setFormat('txt');
  microphone.clearError();resetProgress();setSource(next);tabs.current[next]?.focus();
 }
 function tabKey(e:KeyboardEvent<HTMLSpanElement>,option:Source){
  if(locked)return;
  let next:Source;
  switch(e.key){
   case 'Home':next='file';break;
   case 'End':next='microphone';break;
   case 'ArrowRight':case 'ArrowLeft':next=option==='file'?'microphone':'file';break;
   case 'Enter':case ' ':next=option;break;
   default:return;
  }
  e.preventDefault();changeSource(next);
 }
 function showEntry(i:number){
  if(locked||active.current||i===index)return;
  selection.current++;pausePreview();setIndex(i);setFormat(entries[i].invalidSrt===undefined?'txt':'srt');resetProgress();
 }
 async function run(){
  if(locked||active.current||entries.some(v=>v.invalidSrt!==undefined))return;
  if(!file)return;
  const restart=entries.every(v=>v.complete);
  if(restart&&entries.some(v=>v.rows.length)&&!window.confirm(ui.microphoneReplace))return;
  pausePreview();selection.current++;setFormat('txt');microphone.clearError();
  reportSiteEvent('task_start',{tool:'transcribe'});const c=new AbortController();active.current=c;setBusy(true);resetProgress();
  try{
   const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});c.signal.throwIfAborted();setAccount(a);
   if(restart){
    await settle(batch.current,entries);c.signal.throwIfAborted();
    batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
    for(const entry of entries){entry.rows=[];delete entry.edited;delete entry.invalidSrt;delete entry.unaligned;entry.frame=0;entry.complete=false}
    draw();
   }
   for(const [i,v] of entries.entries()){
    if(v.complete)continue;
    c.signal.throwIfAborted();setIndex(i);
    const currentJob=()=>!c.signal.aborted&&active.current===c&&items.current===entries;
    await transcribe(v.file,{model,language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,beforeRecognize:n=>authorize(batch.current,entries,i,n,a),
     onStage:message=>{if(currentJob())setStatus(message)},
     onBytes:(n,total)=>{if(currentJob()){setBytes(n);setModelSize(total)}},
     onChunk:(next,end)=>{
      if(!currentJob()||end<=v.frame)return;
      // Textareas expose LF line endings. Normalize once, before deriving
      // either editor, so the copied and downloaded bytes match its value.
      const received=next.filter(row=>row.text.trim()).map(row=>({...row,text:row.text.replace(/\r\n?/g,'\n')}));
      if(v.unaligned!==undefined&&received.length)v.unaligned+=(v.unaligned?' ':'')+transcript(received);
      v.rows.push(...received);v.edited?.push(...received);v.frame=end;draw();
     }
    });
    c.signal.throwIfAborted();v.complete=true;draw();
   }
   if(entries.some(e=>e.rows.length))reportSiteEvent('task_complete',{tool:'transcribe'});
   await settle(batch.current,entries);setStatus(entries.some(e=>e.rows.length)?'':ui.noSpeech);
  }catch(e){
   setRunError(!c.signal.aborted);
   setStatus(c.signal.aborted?'Stopped. Completed passages are kept.':`${ui.transcriptionFailed}${e instanceof Error&&e.message?' '+e.message:''}`);
  }finally{if(active.current===c)active.current=null;setBusy(false)}
 }
 async function play(trusted:boolean){
  const a=audio.current,owner=binding.current;
  if(!a||!owner||!owns(a,owner)||locked||active.current)return;
  if(!a.paused){pausePreview();return}
  const request=++owner.attempt;
  const activation={trusted,active:navigator.userActivation?.isActive};
  try{
   // Only an explicit retry of a failed media resource needs a reload.
   // Policy/gesture rejections do not invalidate a perfectly good source.
   if(a.error){setMetadataReady(false);a.load()}
   else if(a.ended||(duration>0&&a.currentTime>=duration))a.currentTime=0;
   // Call play directly in the click stack, even if buffering is pending.
   // The native promise, not a timer or canplay callback, owns that wait.
   await a.play();
   if(owns(a,owner)&&request===owner.attempt)playingNow(a);
  }catch(reason){
   if(owns(a,owner)&&request===owner.attempt)playbackFailure(a,'play',reason,activation);
  }
 }
 const unaligned=current?.unaligned!==undefined;
 const plain=current?.unaligned??transcript(rows);
 const hasText=!!plain.trim();
 const timed=!unaligned&&hasText?subtitles(rows):null;
 const invalid=current?.invalidSrt!==undefined;
 const text=format==='txt'?plain:current?.invalidSrt??timed??'';
 const canExport=hasText&&!invalid&&(format==='txt'||timed!==null);
 function edit(value:string){
  if(locked||!current)return;
  selection.current++;
  if(format==='txt'){
   const next=editTranscript(current,value);
   if(next){current.edited=next;delete current.unaligned}else current.unaligned=value;
  }else{
   const next=editSubtitles(rows,value);
   if(next){current.edited=next;delete current.invalidSrt}else current.invalidSrt=value;
  }
  setStatus('');draw();
 }
 function changeFormat(next:Format){
  if(locked||active.current||invalid||next===format||(next!=='txt'&&next!=='srt')||(next==='srt'&&timed===null))return;
  selection.current++;setFormat(next);setStatus('');
 }
 async function copyText(){
  if(locked||active.current||!canExport)return;
  const request=selection.current;
  try{
   await navigator.clipboard.writeText(text);
   if(request===selection.current)setStatus(ui.copied);
   reportSiteEvent('export',{tool:'transcribe',format:'clipboard'});
  }catch{if(request===selection.current)setStatus(ui.copyFailed)}
 }
 function download(){
  if(locked||active.current||!canExport)return;
  save(new Blob([text],{type:format==='srt'?'application/x-subrip;charset=utf-8':'text/plain;charset=utf-8'}),(file?.name.replace(/\.[^.]*$/,'')||'transcript')+'.'+format);
  reportSiteEvent('export',{tool:'transcribe',format});
 }
 async function exportBatch(){
  if(locked||active.current||entries.some(v=>v.invalidSrt!==undefined))return;
  setSwitching(true);
  try{await bundle(batch.current,entries);reportSiteEvent('export',{tool:'transcribe',format:'zip'})}
  catch(e){setStatus(`Grouped download unavailable: ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{setSwitching(false)}
 }
 return <form id="transcribe" data-capability="transcribe" data-operation="transcribe" data-tool-id="transcribe" className="desk" data-tool="transcribe" data-decoded={duration>0} onSubmit={e=>{e.preventDefault();void run()}}>
  <div className="desk-source">
   <div className="source-choice" role="tablist" aria-label={ui.audioSource}>
    {sources.map(option=><label key={option}>
     <input hidden type="radio" name="audio-source" value={option} checked={source===option} disabled={locked} onChange={()=>changeSource(option)}/>
     <span ref={node=>{tabs.current[option]=node}} id={`source-${option}`} role="tab" aria-controls="recording-input" aria-selected={source===option} aria-disabled={locked} tabIndex={!locked&&source===option?0:-1} onKeyDown={e=>tabKey(e,option)} onClick={e=>{e.preventDefault();changeSource(option)}}><Mark name={option==='file'?'file':'mic'}/>{option==='file'?ui.audioFile:ui.microphone}</span>
    </label>)}
   </div>
   <div className="desk-input" id="recording-input" role="tabpanel" aria-labelledby={`source-${source}`} data-source={source} onClick={e=>{
    const target=e.target as HTMLElement;
    if(source==='file'&&!locked&&(target===e.currentTarget||target.closest?.('.desk-upload')&&!target.closest?.('button,input')))picker.current?.click();
   }}>
    {source==='file'?<div className="desk-upload">
     <input ref={picker} hidden aria-label={ui.chooseRecording} disabled={locked} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void select(files)}}/>
     <button className="desk-upload-target" disabled={locked} type="button" onClick={()=>picker.current?.click()}>
      <Mark name="file"/>
      {file?<><strong>{file.name}</strong><span>{(file.size/1000000).toFixed(2)} MB · {mediaTime(duration||decodedDuration)}</span><span>{busy?ui.transcribingAudio:ui.replaceFile}</span></>:<><strong>{ui.uploadFile}</strong><span>{ui.uploadFormats}</span></>}
     </button>
    </div>:<div className="desk-mic">
     {microphone.phase==='requesting'?<strong aria-live="polite">{ui.microphoneRequesting}</strong>:microphone.phase==='recording'?<><strong className="desk-live">{ui.microphoneRecording}</strong><span className="desk-clock" role="timer">{clock(microphone.elapsed)}</span></>:microphone.phase==='finishing'?null:<><Mark name="mic"/><strong>{current?.recorded?<>{ui.microphoneReady} · {mediaTime(duration||decodedDuration)}</>:ui.microphoneTitle}</strong></>}
     {microphone.error&&<p role="alert">{microphone.error}</p>}
     <button type="button" className={microphone.phase==='recording'?'desk-stop':!current?.recorded?'primary':undefined} data-record-microphone disabled={switching||busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:microphone.error?ui.tryAgain:current?.recorded?ui.microphoneAgain:ui.microphoneStart}</button>
    </div>}
    {entries.length>1&&<ol className="desk-queue">{entries.map((v,i)=><li key={i}><button type="button" disabled={locked} aria-pressed={index===i} onClick={()=>showEntry(i)}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
    {file&&<div className="desk-player" key={previewKey} role="group" aria-label={ui.audioPreview}>
     <audio key={previewKey} ref={audio} preload={current?.recorded?'auto':'metadata'}
      onLoadedMetadata={e=>readDuration(e.currentTarget)} onDurationChange={e=>readDuration(e.currentTarget)} onCanPlay={e=>readDuration(e.currentTarget)}
      onTimeUpdate={e=>{const a=e.currentTarget;if(owns(a))setNow(a.currentTime)}}
      onSeeked={e=>{const a=e.currentTarget;if(owns(a))setNow(a.currentTime)}}
      onPlay={e=>{const a=e.currentTarget;if(owns(a)&&!a.paused&&(locked||active.current))pausePreview()}}
      onPlaying={e=>playingNow(e.currentTarget)}
      onPause={e=>{const a=e.currentTarget;if(owns(a)&&a.paused){setPlaying(false);setNow(a.currentTime)}}}
      onEnded={e=>{const a=e.currentTarget;if(owns(a)&&a.ended){setPlaying(false);setNow(a.currentTime);readDuration(a)}}}
      onError={e=>{const a=e.currentTarget;if(owns(a)&&a.error)playbackFailure(a,'media')}}/>
     <button type="button" disabled={locked} onClick={e=>void play(e.isTrusted)}><Mark name={playing?'pause':'play'}/>{playbackError?ui.tryAgain:playing?ui.pause:ui.play}</button>
     <input aria-label={ui.playbackPosition} type="range" min={0} max={duration||1} step="any" value={Math.min(now,duration||1)} aria-valuetext={`${mediaTime(now,duration)} / ${mediaTime(duration)}`} disabled={locked||!duration||!metadataReady} onChange={e=>{const a=audio.current;if(a&&owns(a)&&!locked&&metadataReady&&duration>0){const target=e.currentTarget.valueAsNumber;if(target>=duration)pausePreview();try{a.currentTime=target;setNow(a.currentTime)}catch(reason){playbackFailure(a,'seek',reason)}}}}/>
     <span className="desk-playtime">{mediaTime(now,duration)} / {mediaTime(duration)}</span>
     {playbackError&&<p role="alert">{ui.playbackFailed}</p>}
    </div>}
   </div>
   <div className="desk-settings">
    <div className="desk-language"><label htmlFor="speech-model">Model</label><select id="speech-model" value={model} disabled={locked} aria-describedby="speech-model-help" onChange={e=>void changeLanguage(language,e.target.value as typeof model)}><option value="tiny">Fast</option><option value="small">Accurate</option></select></div>
    <div className="desk-language"><label htmlFor="recording-language">{ui.recordingLanguage}</label><select id="recording-language" value={language} disabled={locked} onChange={e=>void changeLanguage(e.target.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select></div>
    <div className="desk-controls"><button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={locked||!file||entries.some(v=>v.invalidSrt!==undefined)}><Mark name="sound"/>{busy?ui.transcribing:runError?ui.tryAgain:current?.frame&&!complete?'Continue':'Transcribe'}</button>{busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}</div>
   </div>
   <small id="speech-model-help">{ui.modelHint}</small>
   <p role="status">{status}</p>
   {busy&&status.includes(ui.loadingSpeech)&&<div className="model-meter"><strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong><div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div><progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/></div>}
   {busy&&status.includes('Recognizing')&&<progress aria-label="Recognized time" value={seconds} max={Math.max(duration,seconds,1)}/>}
  </div>
  {!!current?.rows.length&&<div className="desk-output">
   <div className="desk-result-heading"><h2>{ui.transcriptTitle}</h2>{complete&&<span>{ui.transcriptionComplete}</span>}</div>
   <textarea className="desk-editor" data-format={format} aria-label={format==='srt'?ui.subtitleEditor:ui.transcriptEditor} readOnly={locked} aria-invalid={invalid} aria-describedby={invalid||unaligned||timed===null?'subtitle-error':undefined} value={text} onFocus={e=>{e.currentTarget.dataset.initialText=text}} onBlur={e=>{if(e.currentTarget.dataset.initialText!==e.currentTarget.value)reportSiteEvent('edit',{tool:'transcribe'});delete e.currentTarget.dataset.initialText}} onChange={e=>edit(e.currentTarget.value)}/>
   {(invalid||unaligned||timed===null)&&<div className="desk-subtitle-error">
    <p id="subtitle-error" role="alert">{invalid?ui.subtitleError:unaligned?ui.alignmentError:ui.timingError}</p>
    {(invalid||unaligned)&&<button type="button" disabled={locked} onClick={()=>{
     if(locked||active.current||!window.confirm(ui.discardDraft))return;
     selection.current++;delete current.invalidSrt;delete current.unaligned;setStatus('');draw();
    }}>{invalid?ui.restoreSubtitles:ui.restoreAlignment}</button>}
   </div>}
   <div className="desk-controls desk-export">
    <div className="desk-formats">
     <label htmlFor="output-format">{ui.outputFormat}</label>
     <select id="output-format" disabled={locked||invalid} value={format} onChange={e=>changeFormat(e.target.value as Format)}>
      <option value="txt">{ui.plainText}</option><option value="srt" disabled={timed===null}>{ui.timedSubtitles}</option>
     </select>
    </div>
    <button type="button" disabled={locked||!canExport} onClick={()=>void copyText()}><Mark name="copy"/>{format==='txt'?ui.copyText:ui.copySrt}</button>
    <button type="button" className="primary" disabled={locked||!canExport} onClick={download}><Mark name="download"/>{format==='txt'?'Download TXT':'Download SRT'}</button>
    {limits.grouped_export&&hasText&&entries.every(v=>v.complete)&&<button type="button" disabled={locked||entries.some(v=>v.invalidSrt!==undefined)} onClick={()=>void exportBatch()}>Download edited files together</button>}
   </div>
  </div>}
 </form>
}

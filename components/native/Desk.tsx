'use client';
import {useState,useRef,useEffect,useReducer,type KeyboardEvent} from 'react';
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
const marks = {
 sound: 'M3 9v6m4-10v14m5-17v20m5-17v14m4-10v6',
 copy: 'M8 8h12v13H8zM5 16H3V3h12v2',
 download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 play: 'M7 4l12 8-12 8z',
};
function Mark({name}:{name:keyof typeof marks}) {
 return <svg className="desk-mark" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={marks[name]}/></svg>;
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
 const entries=items.current,current=entries[index],file=current?.file,rows=current?.edited??current?.rows??[],seconds=(current?.frame??0)/16000,complete=current?.complete,limits=plans[account?.plan??'free'];
 useEffect(()=>{let mounted=true;void readAccount().then(a=>{if(mounted)setAccount(a)}).catch(()=>{});return()=>{mounted=false;selection.current++;active.current?.abort()}},[]);
 useEffect(()=>{
  const player=audio.current;
  setDuration(0);setNow(0);setPlaying(false);
  if(!file||!player)return;
  const url=URL.createObjectURL(file);
  player.src=url;
  return()=>{player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url)};
 },[file]);
 function resetProgress(){setBytes(0);setModelSize(0);setStatus('')}
 async function select(files:File[],recorded=false){
  if(!files.length||active.current||switching||(!recorded&&capturing))return false;
  if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return false}
  const request=++selection.current,c=new AbortController();active.current=c;setSwitching(true);
  audio.current?.pause();setStatus(ui.checkingRecording);
  let validated=false;
  try{
   // Keep the current batch, its edits and its playback URL until the entire replacement is usable.
   for(const candidate of files){
    await validateRecording(candidate,account?.file_limit_seconds??limits.recording_minutes*60,!!account&&account.plan!=='free',c.signal);
    c.signal.throwIfAborted();
   }
   if(request!==selection.current)return false;
   if(!recorded&&entries.some(e=>e.rows.length||e.frame)&&!window.confirm(ui.microphoneReplace)){setStatus('');return false}
   validated=true;
   const nextBatch={id:crypto.randomUUID()};
   await settle(batch.current,entries);
   if(request!==selection.current||c.signal.aborted)return false;
   batch.current=nextBatch;
   items.current=files.map(file=>({file,rows:[],frame:0,complete:false,recorded}));
   setIndex(0);setFormat('txt');resetProgress();draw();return true;
  }catch(error){
   if(request===selection.current&&!c.signal.aborted)setStatus(validated?ui.closeBatchFailed:error instanceof RangeError?ui.recordingTooLong:ui.invalidRecording);
   return false;
  }finally{
   if(active.current===c)active.current=null;
   if(request===selection.current)setSwitching(false);
  }
 }
 const microphone=useMicrophone(async recording=>{
  if(!await select([recording],true))throw Error(ui.invalidRecording);
  if(picker.current)picker.current.value='';
 },setStatus,limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle',locked=switching||busy||capturing;
 async function changeLanguage(next:SpeechLanguage,nextModel=model){
  if((next===language&&nextModel===model)||locked||active.current)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length);
  if(hasDraft){
   if(!window.confirm(nextModel!==model?ui.changeModel:ui.changeLanguage))return;
   const request=++selection.current;setSwitching(true);audio.current?.pause();
   try{await settle(batch.current,entries)}catch{setStatus(ui.closeBatchFailed);return}finally{if(request===selection.current)setSwitching(false)}
   if(request!==selection.current)return;
   batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
   for(const entry of entries){entry.rows=[];delete entry.edited;delete entry.invalidSrt;entry.frame=0;entry.complete=false}
  }
  setModel(nextModel);setLanguage(next);setFormat('txt');resetProgress();
 }
 function toggleMicrophone(){
  if(switching||busy||active.current)return;
  if(capturing){microphone.stop();return}
  if(entries.some(v=>v.rows.length||v.frame)&&!window.confirm(ui.microphoneReplace))return;
  selection.current++;audio.current?.pause();void microphone.start();
 }
 function changeSource(next:Source){
  if(locked||active.current)return;
  // A tab chooses the next input method. It is not itself a replacement.
  if(next!==source){selection.current++;setSource(next);setStatus('')}
  tabs.current[next]?.focus();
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
  selection.current++;audio.current?.pause();setIndex(i);setFormat(entries[i].invalidSrt===undefined?'txt':'srt');setStatus('');
 }
 async function run(){
  if(locked||active.current||entries.some(v=>v.invalidSrt!==undefined))return;
  if(!file||entries.every(v=>v.complete))return;
  audio.current?.pause();selection.current++;setFormat('txt');
  reportSiteEvent('task_start',{tool:'transcribe'});const c=new AbortController();active.current=c;setBusy(true);resetProgress();
  try{
   const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});c.signal.throwIfAborted();setAccount(a);
   for(const [i,v] of entries.entries()){
    if(v.complete)continue;
    c.signal.throwIfAborted();setIndex(i);
    await transcribe(v.file,{model,language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,beforeRecognize:n=>authorize(batch.current,entries,i,n,a),onStage:setStatus,onBytes:(n,total)=>{setBytes(n);setModelSize(total)},onChunk:(next,end)=>{
     v.rows.push(...next);v.edited?.push(...next);v.frame=end;draw();
    }});
    c.signal.throwIfAborted();v.complete=true;draw();
   }
   if(entries.some(e=>e.rows.length))reportSiteEvent('task_complete',{tool:'transcribe'});
   await settle(batch.current,entries);setStatus(entries.some(e=>e.rows.length)?'Transcript ready.':ui.noSpeech);
  }catch(e){setStatus(c.signal.aborted?'Stopped. Completed passages are kept.':`Recognition stopped. ${e instanceof Error?e.message:'Please retry.'}`)}finally{if(active.current===c)active.current=null;setBusy(false)}
 }
 async function play(){
  const a=audio.current;if(!a||locked||active.current)return;
  if(!a.paused){a.pause();return}
  try{if(a.ended)a.currentTime=0;await a.play()}catch{if(a===audio.current&&a.paused&&!active.current)setStatus(ui.playbackFailed)}
 }
 const hasText=rows.some(r=>r.text.trim());
 const timed=hasText?subtitles(rows):null;
 const invalid=current?.invalidSrt!==undefined;
 const text=format==='txt'?transcript(rows):current?.invalidSrt??timed??'';
 const canExport=hasText&&!invalid&&(format==='txt'||timed!==null);
 function edit(value:string){
  if(locked||!current)return;
  if(format==='txt')current.edited=editTranscript(current,value);
  else{
   const next=editSubtitles(rows,value);
   if(next){current.edited=next;delete current.invalidSrt}else current.invalidSrt=value;
  }
  setStatus('');draw();
 }
 async function copyText(){
  if(locked||!canExport)return;
  const request=selection.current;
  try{
   await navigator.clipboard.writeText(text);
   if(request===selection.current)setStatus('Copied.');
   reportSiteEvent('export',{tool:'transcribe',format:'clipboard'});
  }catch{if(request===selection.current)setStatus(ui.copyFailed)}
 }
 function download(){
  if(locked||!canExport)return;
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
     <span ref={node=>{tabs.current[option]=node}} id={`source-${option}`} role="tab" aria-controls="recording-input" aria-selected={source===option} aria-disabled={locked} tabIndex={!locked&&source===option?0:-1} onKeyDown={e=>tabKey(e,option)} onClick={e=>{e.preventDefault();changeSource(option)}}>{option==='file'?ui.audioFile:ui.microphone}</span>
    </label>)}
   </div>
   <div className="desk-input" id="recording-input" role="tabpanel" aria-labelledby={`source-${source}`}>
    {source==='file'?<div className="desk-upload">
     <input ref={picker} hidden={!!file} aria-label={ui.chooseRecording} disabled={locked} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void select(files)}}/>
     {file&&<button disabled={locked} type="button" onClick={()=>picker.current?.click()}>{ui.replaceFile}</button>}
    </div>:<div className="desk-mic">
     <button type="button" data-record-microphone disabled={switching||busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:current?.recorded?ui.microphoneAgain:ui.microphoneStart}</button>
    </div>}
    {entries.length>1&&<ol className="desk-queue">{entries.map((v,i)=><li key={i}><button type="button" disabled={locked} aria-pressed={index===i} onClick={()=>showEntry(i)}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
    {file&&<div className="desk-file-summary"><span>{file.name} · {(file.size/1000000).toFixed(2)} MB</span></div>}
    {file&&<div className="desk-player">
     <audio key={`${batch.current.id}-${index}`} ref={audio} preload="metadata" onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onTimeUpdate={e=>setNow(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={e=>{setPlaying(false);setNow(e.currentTarget.currentTime)}} onError={e=>{if(e.currentTarget.hasAttribute('src')&&!locked)setStatus(ui.playbackFailed)}}/>
     <button type="button" disabled={locked} onClick={()=>void play()}>{!playing&&<Mark name="play"/>}{playing?ui.pause:ui.play}</button>
     <input aria-label={ui.playbackPosition} type="range" min={0} max={duration||1} step="any" value={Math.min(now,duration||1)} aria-valuetext={clock(now)} disabled={locked||!duration} onChange={e=>{const a=audio.current;if(a&&!locked&&duration>0){a.currentTime=e.currentTarget.valueAsNumber;setNow(a.currentTime)}}}/>
    </div>}
   </div>
   <div className="desk-settings">
    <div className="desk-language"><label htmlFor="speech-model">Model</label><select id="speech-model" value={model} disabled={locked} aria-describedby="speech-model-help" onChange={e=>void changeLanguage(language,e.target.value as typeof model)}><option value="tiny">Fast</option><option value="small">Accurate</option></select></div>
    <div className="desk-language"><label htmlFor="recording-language">{ui.recordingLanguage}</label><select id="recording-language" value={language} disabled={locked} onChange={e=>void changeLanguage(e.target.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select></div>
   </div>
   <small id="speech-model-help">{ui.modelHint}</small>
   <div className="desk-controls"><button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={locked||!file||entries.every(v=>v.complete)||entries.some(v=>v.invalidSrt!==undefined)}><Mark name="sound"/>{current?.frame&&!complete?'Continue':'Transcribe'}</button>{busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}</div>
   <p role="status">{status}</p>
   {busy&&status.includes(ui.loadingSpeech)&&<div className="model-meter"><strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong><div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div><progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/></div>}
   {busy&&status.includes('Recognizing')&&<progress aria-label="Recognized time" value={seconds} max={Math.max(duration,seconds,1)}/>}
  </div>
  {!!current?.rows.length&&<div className="desk-output">
   <textarea className="desk-editor" aria-label={format==='srt'?ui.subtitleEditor:ui.transcriptEditor} readOnly={locked} aria-invalid={invalid} aria-describedby={invalid?'subtitle-error':undefined} value={text} onFocus={e=>{e.currentTarget.dataset.initialText=text}} onBlur={e=>{if(e.currentTarget.dataset.initialText!==e.currentTarget.value)reportSiteEvent('edit',{tool:'transcribe'});delete e.currentTarget.dataset.initialText}} onChange={e=>edit(e.currentTarget.value)}/>
   {invalid&&<div className="desk-subtitle-error"><p id="subtitle-error" role="alert">{ui.subtitleError}</p><button type="button" disabled={locked} onClick={()=>{delete current.invalidSrt;draw()}}>{ui.restoreSubtitles}</button></div>}
   <div className="desk-controls desk-export">
    <div role="group" aria-label={ui.outputFormat} className="desk-formats">
     <button type="button" aria-pressed={format==='txt'} disabled={locked||invalid} onClick={()=>{setFormat('txt');setStatus('')}}>TXT</button>
     <button type="button" aria-pressed={format==='srt'} disabled={locked||timed===null} onClick={()=>{setFormat('srt');setStatus('')}}>SRT</button>
    </div>
    {hasText&&<><button type="button" disabled={locked||!canExport} onClick={()=>void copyText()}><Mark name="copy"/>Copy</button><button type="button" disabled={locked||!canExport} onClick={download}><Mark name="download"/>{format==='txt'?'Download TXT':'Download SRT'}</button></>}
    {limits.grouped_export&&hasText&&entries.every(v=>v.complete)&&<button type="button" disabled={locked||entries.some(v=>v.invalidSrt!==undefined)} onClick={()=>void exportBatch()}>Download edited files together</button>}
   </div>
  </div>}
 </form>
}

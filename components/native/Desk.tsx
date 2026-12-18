'use client';
import {useState,useRef,useEffect,useReducer,type KeyboardEvent} from 'react';
import {speechLanguages,transcribe,type SpeechLanguage} from '../../lib/media-transcription';
import {authorize,settle,bundle,clock,save,transcript,appendRows,canSubtitle,type TranscriptFormat,type Entry,type Batch} from '../../lib/desk-batch';
import {plans,readAccount,type AccountState} from '../../lib/allowances';
import {uiStringsFor} from '../../lib/ui-strings';
import {useMicrophone} from '../../lib/use-microphone';
import {reportSiteEvent} from '../../lib/site-events';

const ui=uiStringsFor('en');
const marks={
 sound:'M3 9v6m4-10v14m5-17v20m5-17v14m4-10v6',
 copy:'M8 8h12v13H8zM5 16H3V3h12v2',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 play:'M7 4l12 8-12 8z',
 pause:'M8 5v14m8-14v14'
};
function Mark({name}:{name:keyof typeof marks}){
 return <svg className="desk-mark" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={marks[name]}/></svg>;
}

type Source='file'|'microphone';
type Recording=Entry&{url:string;duration:number;recorded:boolean};
function releaseRecordings(entries:Recording[]){
 for(const entry of entries)URL.revokeObjectURL(entry.url);
}

// Validate with the same decoding path as recognition, without starting a
// recognition job or charging the account. Long paid recordings stay windowed.
async function prepareRecording(file:File,streaming:boolean,maxSeconds:number,recorded:boolean):Promise<Recording>{
 if(!file.size)throw Error('The recording is empty.');
 let duration:number;
 if(streaming){
  const {openRecording}=await import('../../lib/recording-source');
  const input=await openRecording(file);
  try{
   duration=input.seconds;
   if(duration>maxSeconds)throw Error(`This file exceeds the ${maxSeconds/60}-minute limit.`);
   let decoded=false;
   for await(const window of input.windows(0,new AbortController().signal)){
    decoded=window.length>0;break;
   }
   if(!decoded)throw Error('No audio could be decoded.');
  }finally{input.dispose()}
 }else{
  const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer());
  duration=buffer.duration;
  if(!buffer.length)throw Error('No audio could be decoded.');
 }
 if(!Number.isFinite(duration)||duration<=0)throw Error('No audio could be decoded.');
 if(duration>maxSeconds)throw Error(`This file exceeds the ${maxSeconds/60}-minute limit.`);
 return {file,recorded,duration,url:URL.createObjectURL(file),rows:[],frame:0,complete:false};
}

// Display precision only. Never round the duration or position used by the slider.
function mediaTime(seconds:number,total=seconds){
 if(!Number.isFinite(seconds)||seconds<0)return clock(0);
 if(total<=0||total>=1)return clock(seconds);
 if(seconds>0&&seconds<0.001)return `<${clock(0)}.001`;
 return `${clock(0)}.${String(Math.floor(seconds*1000)).padStart(3,'0')}`;
}

function Player({entry,locked,onError}:{entry:Recording;locked:boolean;onError:(message:string)=>void}){
 const audio=useRef<HTMLAudioElement>(null);
 const [now,setNow]=useState(0),[playing,setPlaying]=useState(false);
 useEffect(()=>{
  const element=audio.current;
  return()=>element?.pause();
 },[]);
 useEffect(()=>{if(locked)audio.current?.pause()},[locked]);
 // A subsecond clip may finish between native timeupdate events. Read the
 // media clock while it plays, without synthesizing time or seeking.
 useEffect(()=>{
  const element=audio.current;
  if(!playing||locked||entry.duration>=1||!element)return;
  let frame:number;
  const refresh=()=>{
   setNow(element.currentTime);
   if(!element.paused&&!element.ended)frame=requestAnimationFrame(refresh);
  };
  frame=requestAnimationFrame(refresh);
  return()=>cancelAnimationFrame(frame);
 },[playing,locked,entry.duration]);
 const position=Math.min(now,entry.duration);
 const elapsed=mediaTime(position,entry.duration),total=mediaTime(entry.duration);
 async function toggle(){
  const element=audio.current;
  if(!element||locked)return;
  if(!element.paused){element.pause();return}
  try{await element.play()}
  catch(error){
   if(element===audio.current&&!(error instanceof DOMException&&error.name==='AbortError'))onError('Playback unavailable. Check that this recording plays on your device.');
  }
 }
 return <div className="desk-player">
  <audio ref={audio} src={entry.url} preload="metadata" onTimeUpdate={e=>setNow(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={e=>{setNow(e.currentTarget.currentTime);setPlaying(false)}} onEnded={e=>{setNow(e.currentTarget.currentTime);setPlaying(false)}}/>
  <button type="button" disabled={locked} onClick={()=>void toggle()}><Mark name={playing?'pause':'play'}/>{playing?'Pause':'Play'}</button>
  <input type="range" aria-label="Recording position" aria-valuetext={`${elapsed} of ${total}`} min={0} max={entry.duration} step="any" value={position} disabled={locked} onChange={e=>{
   const element=audio.current;
   if(element&&!locked){element.currentTime=Number(e.currentTarget.value);setNow(element.currentTime)}
  }}/>
  <span>{elapsed} / {total}</span>
 </div>;
}

export default function Desk(){
 const selection=useRef(0),pending=useRef(false),active=useRef<AbortController|null>(null);
 const items=useRef<Recording[]>([]),batch=useRef<Batch>({id:''});
 const [,draw]=useReducer(n=>n+1,0);
 const [source,setSource]=useState<Source>('file'),[switching,setSwitching]=useState(false);
 const [account,setAccount]=useState<AccountState|null>(null),[index,setIndex]=useState(0);
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const [bytes,setBytes]=useState(0),[modelSize,setModelSize]=useState(0);
 const [model,setModel]=useState<'tiny'|'small'>('tiny');
 const [language,setLanguage]=useState<SpeechLanguage>('en');
 const [format,setFormat]=useState<TranscriptFormat>('txt');
 const entries=items.current,current=entries[index],file=current?.file,rows=current?.rows??[];
 const seconds=(current?.frame??0)/16000,duration=current?.duration??0;
 const limits=plans[account?.plan??'free'];
 useEffect(()=>{
  let mounted=true;
  void readAccount().then(a=>{if(mounted)setAccount(a)}).catch(()=>{});
  return()=>{
   mounted=false;selection.current++;active.current?.abort();
   releaseRecordings(items.current);items.current=[];
  };
 },[]);
 function lockSelection(){pending.current=true;setSwitching(true);return ++selection.current}
 function unlockSelection(){pending.current=false;setSwitching(false)}
 function resetProgress(){setBytes(0);setModelSize(0);setStatus('')}

 // Source tabs only select a replacement method. Commit an entire validated
 // batch at once, retaining the previous player, draft and checkpoint on error.
 async function select(files:File[],recorded=false){
  if(!files.length||active.current||pending.current)return false;
  if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return false}
  const request=lockSelection(),staged:Recording[]=[];
  let committed=false;
  setStatus('Checking audio…');
  try{
   for(const candidate of files){
    staged.push(await prepareRecording(candidate,!!account&&account.plan!=='free',account?.file_limit_seconds??limits.recording_minutes*60,recorded));
    if(request!==selection.current)return false;
   }
   if(entries.some(v=>v.frame||v.rows.length||v.complete||v.draft!==undefined)&&!window.confirm(ui.microphoneReplace)){
    setStatus('');return false;
   }
   const nextBatch={id:crypto.randomUUID()};
   try{await settle(batch.current,entries)}
   catch{throw Error('Could not close the previous batch. Please try again.')}
   if(request!==selection.current)return false;
   const previous=items.current;
   items.current=staged;batch.current=nextBatch;committed=true;
   setIndex(0);setFormat('txt');resetProgress();draw();
   releaseRecordings(previous);
   return true;
  }catch(error){
   if(request===selection.current)setStatus(error instanceof Error&&error.name==='Error'?error.message:'Choose a valid audio recording that can be decoded on this device.');
   if(recorded)throw error;
   return false;
  }finally{
   if(!committed)releaseRecordings(staged);
   if(request===selection.current)unlockSelection();
  }
 }
 const microphone=useMicrophone(recording=>select([recording],true),setStatus,limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle';
 const locked=switching||busy||capturing;
 function toggleMicrophone(){
  if(pending.current||active.current||microphone.phase==='finishing')return;
  if(capturing){microphone.stop();return}
  selection.current++;void microphone.start();
 }
 function changeSource(next:Source){
  if(locked||pending.current||active.current||next===source)return;
  selection.current++;setSource(next);setStatus('');
 }
 function navigateTabs(event:KeyboardEvent<HTMLButtonElement>,option:Source){
  if(locked||pending.current||active.current)return;
  let next:Source;
  if(event.key==='Home')next='file';
  else if(event.key==='End')next='microphone';
  else if(event.key==='ArrowLeft'||event.key==='ArrowRight')next=option==='file'?'microphone':'file';
  else return;
  event.preventDefault();changeSource(next);document.getElementById(`source-${next}`)?.focus();
 }
 async function changeLanguage(next:SpeechLanguage,nextModel=model){
  if((next===language&&nextModel===model)||locked||pending.current||active.current)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length||v.draft!==undefined);
  if(hasDraft||batch.current.grant){
   if(!window.confirm(nextModel!==model?ui.changeModel:ui.changeLanguage))return;
   const request=lockSelection();
   try{
    await settle(batch.current,entries);
    if(request!==selection.current)return;
    batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
    for(const entry of entries){entry.rows=[];delete entry.draft;entry.frame=0;entry.complete=false}
    setFormat('txt');
   }catch{setStatus('Could not close the previous batch. Please try again.');return}
   finally{if(request===selection.current)unlockSelection()}
  }
  setModel(nextModel);setLanguage(next);resetProgress();
 }
 async function run(){
  if(locked||pending.current||active.current||!file||entries.every(v=>v.complete))return;
  selection.current++;reportSiteEvent('task_start',{tool:'transcribe'});
  const c=new AbortController();active.current=c;setBusy(true);resetProgress();
  try{
   const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});
   c.signal.throwIfAborted();setAccount(a);
   for(const [i,v] of entries.entries()){
    if(v.complete)continue;
    c.signal.throwIfAborted();setIndex(i);
    await transcribe(v.file,{
     model,language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,
     streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,
     beforeRecognize:n=>authorize(batch.current,entries,i,n,a),onStage:setStatus,
     onBytes:(n,total)=>{setBytes(n);setModelSize(total)},
     onChunk:(next,end)=>{appendRows(v,next);v.frame=end;draw()}
    });
    v.complete=true;draw();
   }
   const recognized=entries.some(e=>e.rows.some(r=>r.text.trim()));
   if(recognized)reportSiteEvent('task_complete',{tool:'transcribe'});
   await settle(batch.current,entries);setStatus(recognized?'Transcript ready.':ui.noSpeech);
  }catch(e){setStatus(c.signal.aborted?'Stopped. Your transcript and edits are kept.':`Recognition stopped. ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{active.current=null;setBusy(false)}
 }
 const draft=current?transcript(rows,'txt',current.draft):'';
 const hasResult=!!current&&rows.some(r=>r.text.trim());
 const hasText=hasResult&&!!draft.trim(),timed=canSubtitle(rows);
 const selectedFormat:TranscriptFormat=timed?format:'txt';
 const text=selectedFormat==='srt'?transcript(rows,selectedFormat,current.draft):draft;
 const exportable=hasText&&!locked;
 async function copyText(){
  if(!exportable)return;
  const request=selection.current;
  try{
   await navigator.clipboard.writeText(text);
   if(request===selection.current)setStatus('Copied.');
   reportSiteEvent('export',{tool:'transcribe',format:'clipboard'});
  }catch{if(request===selection.current)setStatus('Copy unavailable. Download the selected format instead.')}
 }
 function download(){
  if(!exportable)return;
  const type=selectedFormat==='srt'?'application/x-subrip;charset=utf-8':'text/plain;charset=utf-8';
  save(new Blob([text],{type}),(file?.name.replace(/\.[^.]*$/,'')||'transcript')+'.'+selectedFormat);
  reportSiteEvent('export',{tool:'transcribe',format:selectedFormat});
 }
 async function exportBatch(){
  if(!exportable||pending.current||active.current)return;
  const request=lockSelection();
  try{await bundle(batch.current,entries,selectedFormat);reportSiteEvent('export',{tool:'transcribe',format:'zip'})}
  catch(e){setStatus(`Grouped download unavailable: ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{if(request===selection.current)unlockSelection()}
 }
 const summary=current&&<span className="desk-file-summary">{current.file.name} · {(current.file.size/1000000).toFixed(2)} MB · {mediaTime(duration)}</span>;
 return <form id="transcribe" aria-label="Transcription desk" data-capability="transcribe" data-operation="transcribe" data-tool-id="transcribe" className="desk" data-tool="transcribe" data-decoded={duration>0} onSubmit={e=>{e.preventDefault();void run()}}>
  <div className="desk-source">
   <div className="source-choice" role="tablist" aria-label="Audio source">
    {(['file','microphone'] as const).map(option=><button key={option} type="button" role="tab" id={`source-${option}`} aria-controls="source-panel" aria-selected={source===option} tabIndex={source===option?0:-1} disabled={locked} onClick={()=>changeSource(option)} onKeyDown={event=>navigateTabs(event,option)}>{option==='file'?'Audio file':'Microphone'}</button>)}
   </div>
   <div id="source-panel" role="tabpanel" aria-labelledby={`source-${source}`} className="desk-panel" data-source={source}>
    {/* Only the native picker and its label select files. The player and
        queue are siblings, so even a drag ending off the player cannot
        activate a shared panel click handler. */}
    {source==='file'?<label className="desk-picker" htmlFor="recording-file">
     <span>{file?'Choose another recording':limits.batch_limit>1?'Choose recordings':'Choose a recording'}</span>
     {file?summary:<small>MP3, WAV, M4A or FLAC · Processed on this device</small>}
     <input disabled={locked} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>{
      const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';if(!locked)void select(files);
     }}/>
    </label>:<div className="desk-mic">
     <button type="button" data-record-microphone disabled={switching||busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:current?.recorded?'Record again':ui.microphoneStart}</button>
     {microphone.phase==='recording'&&<button type="button" onClick={microphone.cancel}>Discard recording</button>}
    </div>}
    {entries.length>1&&<ol className="desk-queue">{entries.map((v,i)=><li key={v.url}><button type="button" disabled={locked} aria-pressed={index===i} onClick={()=>{selection.current++;setIndex(i);setStatus('')}}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
    {source==='microphone'&&summary}
    {current&&<Player key={current.url} entry={current} locked={locked} onError={setStatus}/>}
   </div>
  </div>
  <div className="desk-settings">
   <div><label htmlFor="speech-model">Model</label>
    <select id="speech-model" value={model} disabled={locked} onChange={e=>void changeLanguage(language,e.currentTarget.value as typeof model)}><option value="tiny">Fast</option><option value="small">Accurate</option></select>
   </div>
   <div><label htmlFor="recording-language">{ui.recordingLanguage}</label>
    <select id="recording-language" value={language} disabled={locked} onChange={e=>void changeLanguage(e.currentTarget.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select>
   </div>
  </div>
  <div className="desk-controls">
   <button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={locked||!file||entries.every(v=>v.complete)}><Mark name="sound"/>{entries.some(v=>v.frame&&!v.complete)?'Continue':'Transcribe'}</button>
   {busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}
  </div>
  <p role="status">{status}</p>
  {busy&&status.includes(ui.loadingSpeech)&&<div className="model-meter">
   <strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong>
   <div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div>
   <progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/>
  </div>}
  {(seconds>0||(busy&&status.includes('Recognizing')))&&<div>Recognized {clock(seconds)}{duration>0&&` / ${clock(duration)}`}<progress aria-label="Recognized time" value={seconds} max={duration||1}/></div>}
  {hasResult&&<div className="desk-output">
   <label htmlFor="transcript-editor">Transcript</label>
   <textarea id="transcript-editor" key={current.url} rows={10} readOnly={locked} value={draft} onFocus={e=>{e.currentTarget.dataset.initialText=draft}} onBlur={e=>{
    if(e.currentTarget.dataset.initialText!==e.currentTarget.value)reportSiteEvent('edit',{tool:'transcribe'});
    delete e.currentTarget.dataset.initialText;
   }} onChange={e=>{current.draft=e.currentTarget.value;draw()}}/>
   <div className="desk-format">
    <label htmlFor="transcript-format">Export format</label>
    <select id="transcript-format" value={selectedFormat} disabled={locked} onChange={e=>{selection.current++;setFormat(e.currentTarget.value as TranscriptFormat);setStatus('')}}>
     <option value="txt">Plain text (TXT)</option><option value="srt" disabled={!timed}>SRT subtitles</option>
    </select>
   </div>
   {hasText&&<>
    <div className="desk-preview">
     <strong id="transcript-preview-label">{selectedFormat==='srt'?'SRT subtitle preview':'Plain text preview'}</strong>
     <pre id="transcript-preview" aria-labelledby="transcript-preview-label" tabIndex={0}>{text}</pre>
    </div>
    <div className="desk-exports">
     <button type="button" disabled={!exportable} onClick={()=>void copyText()}><Mark name="copy"/>Copy</button>
     <button type="button" disabled={!exportable} onClick={download}><Mark name="download"/>Download {selectedFormat.toUpperCase()}</button>
     {limits.grouped_export&&entries.every(v=>v.complete)&&<button type="button" className="desk-bundle" disabled={!exportable} onClick={()=>void exportBatch()}>Download edited files together</button>}
    </div>
   </>}
  </div>}
 </form>;
}

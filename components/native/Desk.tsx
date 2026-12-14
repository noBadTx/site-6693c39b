'use client';
import {useState,useRef,useEffect,useReducer,type KeyboardEvent} from 'react';
import {speechLanguages,transcribe,type SpeechLanguage} from '../../lib/media-transcription';
import {authorize,settle,bundle,clock,save,transcript,appendRows,canSubtitle,type Entry,type Batch,type ExportFormat} from '../../lib/desk-batch';
import {plans,readAccount,type AccountState} from '../../lib/allowances';
import {uiStringsFor} from '../../lib/ui-strings';
import {useMicrophone} from '../../lib/use-microphone';
import {reportSiteEvent} from '../../lib/site-events';
const ui=uiStringsFor('en');
const sources=['file','microphone'] as const;
type Source=typeof sources[number];
type Recording=Entry&{url:string;duration:number;recorded:boolean};
const marks={
 sound:'M3 9v6m4-10v14m5-17v20m5-17v14m4-10v6',
 copy:'M8 8h12v13H8zM5 16H3V3h12v2',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 play:'M7 4l12 8-12 8z',
 pause:'M8 5v14m8-14v14',
};
function Mark({name}:{name:keyof typeof marks}){
 return <svg className="desk-mark" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={marks[name]}/></svg>;
}
function releaseRecordings(entries:Recording[]){for(const entry of entries)URL.revokeObjectURL(entry.url)}

// Probe the prospective source without touching the committed player or batch.
// Use the same decoding path as recognition, without authorizing usage or loading a model.
async function prepareRecording(file:File,recorded:boolean,streaming:boolean,limit:number):Promise<Recording>{
 if(!file.size||file.type&&!/^(audio\/|application\/(ogg|octet-stream))/i.test(file.type))throw Error('Choose a non-empty audio file.');
 const probe=new Audio();
 const url=URL.createObjectURL(file);
 try{
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Audio validation timed out. Try another recording.')),20000);
   probe.onloadedmetadata=()=>{clearTimeout(timer);resolve()};
   probe.onerror=()=>{clearTimeout(timer);reject(Error('This recording cannot be played on your device.'))};
   probe.preload='metadata';probe.src=url;probe.load();
  });
  if(Number.isFinite(probe.duration)&&probe.duration>limit)throw Error('Recording exceeds the current plan limits.');
  let duration=0;
  try{
   if(streaming){
    const input=await (await import('../../lib/recording-source')).openRecording(file);
    try{
     duration=input.seconds;
     if(duration<=limit){
      let decoded=false;
      for await(const samples of input.windows(0,new AbortController().signal)){decoded=samples.length>0;break}
      if(!decoded)throw Error();
     }
    }finally{input.dispose()}
   }else{
    const buffer=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer());
    if(!buffer.length||!buffer.numberOfChannels)throw Error();
    duration=buffer.duration;
   }
   if(probe.error||!Number.isFinite(duration)||duration<=0)throw Error();
  }catch{throw Error('No playable audio could be decoded. Try another recording.')}
  if(duration>limit)throw Error('Recording exceeds the current plan limits.');
  return {file,url,duration,recorded,rows:[],frame:0,complete:false};
 }catch(error){URL.revokeObjectURL(url);throw error}
 finally{probe.onloadedmetadata=probe.onerror=null;probe.removeAttribute('src');probe.load()}
}

function Player({entry,locked,onStatus}:{entry:Recording;locked:boolean;onStatus:(message:string)=>void}){
 const audio=useRef<HTMLAudioElement>(null);
 const [playing,setPlaying]=useState(false),[now,setNow]=useState(0),[duration,setDuration]=useState(entry.duration);
 useEffect(()=>{if(locked)audio.current?.pause()},[locked]);
 useEffect(()=>{const element=audio.current;return()=>{element?.pause()}},[]);
 async function toggle(){
  const element=audio.current;if(!element||locked)return;
  if(!element.paused){element.pause();return}
  try{if(element.ended)element.currentTime=0;await element.play()}
  catch(error){if(element===audio.current&&!(error instanceof DOMException&&error.name==='AbortError'))onStatus('Playback unavailable. Check that this recording plays on your device.')}
 }
 return <div className="desk-player">
  <audio ref={audio} src={entry.url} preload="metadata" hidden
   onDurationChange={e=>{const n=e.currentTarget.duration;if(Number.isFinite(n)&&n>0)setDuration(n)}}
   onTimeUpdate={e=>setNow(e.currentTarget.currentTime)} onSeeked={e=>setNow(e.currentTarget.currentTime)}
   onPlay={e=>{if(locked)e.currentTarget.pause();else setPlaying(true)}} onPause={()=>setPlaying(false)}
   onEnded={e=>{setPlaying(false);setNow(e.currentTarget.currentTime)}}
   onError={()=>{setPlaying(false);onStatus('This recording could not be played.')}}/>
  <button type="button" disabled={locked} onClick={()=>void toggle()}><Mark name={playing?'pause':'play'}/>{playing?'Pause':'Play'}</button>
  <input type="range" aria-label="Playback position" aria-valuetext={`${clock(now)} of ${clock(duration)}`} min={0} max={duration} step="0.01" value={Math.min(now,duration)} disabled={locked}
   onChange={e=>{const element=audio.current;if(element&&!locked){element.currentTime=Number(e.currentTarget.value);setNow(element.currentTime)}}}/>
  <span className="desk-time">{clock(now)} / {clock(duration)}</span>
 </div>;
}

export default function Desk(){
 const selection=useRef(0),pending=useRef(false);
 const [source,setSource]=useState<Source>('file'),[switching,setSwitching]=useState(false);
 const items=useRef<Recording[]>([]),batch=useRef<Batch>({id:''});const [,draw]=useReducer(n=>n+1,0);
 const [account,setAccount]=useState<AccountState|null>(null),[index,setIndex]=useState(0),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[bytes,setBytes]=useState(0),[modelSize,setModelSize]=useState(0);
 const [model,setModel]=useState<'tiny'|'small'>('tiny');
 const [language,setLanguage]=useState<SpeechLanguage>('en');
 const [format,setFormat]=useState<ExportFormat>('txt');
 const active=useRef<AbortController|null>(null);
 const entries=items.current,current=entries[index],file=current?.file,rows=current?.rows??[],seconds=(current?.frame??0)/16000,complete=current?.complete,limits=plans[account?.plan??'free'];
 useEffect(()=>{
  let mounted=true;
  void readAccount().then(value=>{if(mounted)setAccount(value)}).catch(()=>{});
  return()=>{mounted=false;selection.current++;active.current?.abort();releaseRecordings(items.current)};
 },[]);
 function lockSelection(){pending.current=true;setSwitching(true)}
 function unlockSelection(){pending.current=false;setSwitching(false)}
 async function select(files:File[],recorded=false):Promise<boolean>{
  if(!files.length||active.current||pending.current)return false;
  if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return false}
  const request=++selection.current;
  const staged:Recording[]=[];
  let committed=false;
  lockSelection();setStatus('Checking audio…');
  try{
   for(const candidate of files){
    staged.push(await prepareRecording(candidate,recorded,!!account&&account.plan!=='free',account?.file_limit_seconds??limits.recording_minutes*60));
    if(request!==selection.current)return false;
   }
   if(entries.some(e=>e.rows.length||e.frame)&&!window.confirm(ui.microphoneReplace)){setStatus('');return false}
   const nextBatch:Batch={id:crypto.randomUUID()};
   try{await settle(batch.current,entries)}catch{throw Error('Could not close the previous batch. Please try again.')}
   if(request!==selection.current)return false;
   const previous=items.current;
   items.current=staged;batch.current=nextBatch;committed=true;
   setIndex(0);setFormat('txt');setBytes(0);setModelSize(0);setStatus('');draw();
   releaseRecordings(previous);
   return true;
  }catch(error){
   if(request===selection.current)setStatus(error instanceof Error?error.message:'Could not open this recording. Please try again.');
   return false;
  }finally{
   if(!committed)releaseRecordings(staged);
   if(request===selection.current)unlockSelection();
  }
 }
 const microphone=useMicrophone(recording=>select([recording],true),setStatus,limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle';
 const locked=switching||busy||capturing;
 function changeSource(next:Source){
  if(locked||pending.current||active.current||next===source)return;
  // A tab is a choice of replacement method, not a replacement itself.
  selection.current++;setSource(next);setStatus('');
 }
 function navigateTabs(event:KeyboardEvent<HTMLButtonElement>,option:Source){
  if(locked)return;
  let next:Source;
  switch(event.key){
   case 'ArrowLeft':case 'ArrowRight':next=option==='file'?'microphone':'file';break;
   case 'Home':next='file';break;
   case 'End':next='microphone';break;
   default:return;
  }
  event.preventDefault();changeSource(next);document.getElementById(`source-${next}`)?.focus();
 }
 async function changeLanguage(next:SpeechLanguage,nextModel=model){
  if((next===language&&nextModel===model)||locked||pending.current||active.current)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length);
  if(hasDraft){
   if(!window.confirm(nextModel!==model?ui.changeModel:ui.changeLanguage))return;
   const request=++selection.current;lockSelection();
   try{await settle(batch.current,entries)}catch{setStatus('Could not close the previous batch. Please try again.');return}finally{if(request===selection.current)unlockSelection()}
   if(request!==selection.current)return;
   batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
   for(const entry of entries){entry.rows=[];delete entry.draft;entry.frame=0;entry.complete=false}
  }
  setFormat('txt');setModel(nextModel);setLanguage(next);setStatus('');setBytes(0);setModelSize(0);
 }
 function toggleMicrophone(){
  if(pending.current||active.current||microphone.phase==='finishing')return;
  if(capturing){microphone.stop();return}
  selection.current++;void microphone.start();
 }
 async function run(){
  if(locked||pending.current||active.current||!file||entries.every(v=>v.complete))return;
  selection.current++;reportSiteEvent('task_start',{tool:'transcribe'});
  const c=new AbortController();active.current=c;setBusy(true);setBytes(0);setModelSize(0);
  try{
   const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});
   c.signal.throwIfAborted();setAccount(a);
   for(const [i,v] of entries.entries()){
    if(v.complete)continue;c.signal.throwIfAborted();setIndex(i);
    await transcribe(v.file,{model,language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,
     beforeRecognize:n=>authorize(batch.current,entries,i,n,a),onStage:setStatus,onBytes:(n,total)=>{setBytes(n);setModelSize(total)},
     onChunk:(next,end)=>{appendRows(v,next);v.frame=end;draw()}});
    v.complete=true;draw();
   }
   if(entries.some(e=>e.rows.length))reportSiteEvent('task_complete',{tool:'transcribe'});
   await settle(batch.current,entries);setStatus(entries.some(e=>e.rows.length)?'Transcript ready.':ui.noSpeech);
  }catch(e){setStatus(c.signal.aborted?'Stopped. Completed passages are kept.':`Recognition stopped. ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{active.current=null;setBusy(false)}
 }
 const draft=current?transcript(rows,'txt',current.draft):'';
 const hasText=!!draft.trim();
 const hasResult=!!current&&(current.draft!==undefined||rows.some(r=>r.text.trim()));
 const timed=canSubtitle(rows);
 const exportable=hasText&&!locked&&(format==='txt'||timed);
 const text=exportable?transcript(rows,format,current.draft):'';
 async function copyText(){
  if(!exportable)return;
  const request=++selection.current;
  try{
   await navigator.clipboard.writeText(text);
   if(request===selection.current)setStatus('Copied.');
   reportSiteEvent('export',{tool:'transcribe',format:'clipboard'});
  }catch{if(request===selection.current)setStatus(`Copy unavailable. Download your ${format.toUpperCase()} instead.`)}
 }
 function download(){
  if(!exportable)return;
  const name=(file?.name.replace(/\.[^.]*$/,'')||'transcript')+'.'+format;
  save(new Blob([text],{type:format==='srt'?'application/x-subrip;charset=utf-8':'text/plain;charset=utf-8'}),name);
  reportSiteEvent('export',{tool:'transcribe',format});
 }
 async function exportBatch(){
  if(!exportable||pending.current||!entries.every(v=>v.complete))return;
  const request=++selection.current;lockSelection();
  try{await bundle(batch.current,entries,format);reportSiteEvent('export',{tool:'transcribe',format:'zip'})}
  catch(e){if(request===selection.current)setStatus(`Grouped download unavailable: ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{if(request===selection.current)unlockSelection()}
 }
 return <form id="transcribe" data-capability="transcribe" data-operation="transcribe" data-tool-id="transcribe" className="desk" data-tool="transcribe" data-decoded={!!current} onSubmit={e=>{e.preventDefault();void run()}}>
  <h2>Transcription desk</h2>
  <div className="source-choice" role="tablist" aria-label="Audio source">
   {sources.map(option=><button key={option} type="button" role="tab" id={`source-${option}`} aria-controls="source-panel" aria-selected={source===option} tabIndex={source===option?0:-1} disabled={locked} onClick={()=>changeSource(option)} onKeyDown={event=>navigateTabs(event,option)}>{option==='file'?'Audio file':'Microphone'}</button>)}
  </div>
  <div className="desk-input" id="source-panel" role="tabpanel" aria-labelledby={`source-${source}`}>
   {source==='file'?<label className="desk-picker" htmlFor="recording-file">
    <span>{file?'Replace recording':limits.batch_limit>1?'Choose recordings':'Choose a recording'}</span>
    <small>MP3, WAV, M4A or FLAC</small>
    <input disabled={locked} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';if(!locked)void select(files)}}/>
   </label>:<div className="desk-mic">
    <button type="button" data-record-microphone disabled={switching||busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:current?.recorded?'Record again':ui.microphoneStart}</button>
    {microphone.phase==='recording'&&<button type="button" onClick={microphone.cancel}>Discard recording</button>}
   </div>}
  </div>
  {entries.length>1&&<ol className="desk-queue">{entries.map((v,i)=><li key={v.url}><button type="button" disabled={locked} aria-pressed={index===i} onClick={()=>{selection.current++;setIndex(i);setStatus('')}}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
  {current&&<div className="desk-media">
   <div className="desk-file-summary"><span>{current.file.name} · {(current.file.size/1000000).toFixed(2)} MB</span></div>
   <Player key={current.url} entry={current} locked={locked} onStatus={setStatus}/>
  </div>}
  <div className="desk-settings">
   <div className="desk-language"><label htmlFor="speech-model">Model</label><select id="speech-model" value={model} disabled={locked} onChange={e=>void changeLanguage(language,e.target.value as typeof model)}><option value="tiny">Fast</option><option value="small">Accurate</option></select></div>
   <div className="desk-language"><label htmlFor="recording-language">{ui.recordingLanguage}</label><select id="recording-language" value={language} disabled={locked} onChange={e=>void changeLanguage(e.target.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select></div>
  </div>
  <div className="desk-controls">
   <button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={locked||!file||entries.every(v=>v.complete)}><Mark name="sound"/>{current?.frame&&!complete?'Continue':'Transcribe'}</button>
   {busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}
  </div>
  <p role="status">{status}</p>
  {busy&&status.includes(ui.loadingSpeech)&&<div className="model-meter"><strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong><div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div><progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/></div>}
  {current&&!complete&&(seconds>0||busy&&status.includes('Recognizing'))&&<div>Recognized {clock(seconds)}<progress aria-label="Recognized time" value={seconds} max={current.duration}/></div>}
  {hasResult&&<div className="desk-output">
   <label htmlFor="transcript-editor">Transcript</label>
   <textarea id="transcript-editor" rows={12} readOnly={locked} value={draft}
    onFocus={e=>{e.currentTarget.dataset.initialText=draft}}
    onBlur={e=>{if(e.currentTarget.dataset.initialText!==e.currentTarget.value)reportSiteEvent('edit',{tool:'transcribe'});delete e.currentTarget.dataset.initialText}}
    onChange={e=>{if(locked)return;selection.current++;current.draft=e.currentTarget.value;setStatus('');draw()}}/>
   <div className="desk-controls desk-exports">
    <label htmlFor="transcript-format">Format</label>
    <select id="transcript-format" disabled={locked} value={format} onChange={e=>{selection.current++;setFormat(e.target.value as ExportFormat);setStatus('')}}>
     <option value="txt">TXT</option><option value="srt" disabled={!timed}>SRT</option>
    </select>
    <button type="button" disabled={!exportable} onClick={()=>void copyText()}><Mark name="copy"/>Copy</button>
    <button type="button" disabled={!exportable} onClick={download}><Mark name="download"/>Download {format.toUpperCase()}</button>
    {limits.grouped_export&&hasText&&entries.every(v=>v.complete)&&<button type="button" disabled={!exportable} onClick={()=>void exportBatch()}>Download edited files together</button>}
   </div>
   {!timed&&<p>Subtitle timing is unavailable for this recording. You can still export TXT.</p>}
  </div>}
 </form>;
}

'use client';
import {useState,useRef,useEffect,useReducer} from 'react';
import {speechLanguages,transcribe,type SpeechLanguage} from '../../lib/media-transcription';
import {authorize,settle,bundle,clock,save,transcript,type Entry,type Batch} from '../../lib/desk-batch';
import {plans,readAccount,type AccountState} from '../../lib/allowances';
import {uiStringsFor} from '../../lib/ui-strings';
import {useMicrophone} from '../../lib/use-microphone';
import {reportSiteEvent} from '../../lib/site-events';
const ui=uiStringsFor('en');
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
 const [source,setSource]=useState<'file'|'microphone'>('file'),[switching,setSwitching]=useState(false);
 const items=useRef<Entry[]>([]),batch=useRef<Batch>({id:''});const [,draw]=useReducer(n=>n+1,0);
 const [account,setAccount]=useState<AccountState|null>(null),[index,setIndex]=useState(0),[src,setSrc]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[duration,setDuration]=useState(0),[playing,setPlaying]=useState(false),[now,setNow]=useState(0),[bytes,setBytes]=useState(0),[modelSize,setModelSize]=useState(0);
 const [model,setModel]=useState<'tiny'|'small'>('tiny');
 const [language,setLanguage]=useState<SpeechLanguage>('en');
 const audio=useRef<HTMLAudioElement>(null),picker=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null);
 const entries=items.current,current=entries[index],file=current?.file,rows=current?.rows??[],seconds=(current?.frame??0)/16000,complete=current?.complete,limits=plans[account?.plan??'free'];
 useEffect(()=>{void readAccount().then(setAccount).catch(()=>{});return()=>{selection.current++;active.current?.abort()}},[]);
 useEffect(()=>{if(!file)return;const u=URL.createObjectURL(file);setSrc(u);setDuration(0);setNow(0);setPlaying(false);return()=>URL.revokeObjectURL(u)},[file]);
 function resetMedia(){
  audio.current?.pause();setSrc('');setDuration(0);setNow(0);setPlaying(false);
  setIndex(0);setBytes(0);setModelSize(0);setStatus('');
 }
 async function select(files:File[],recorded=false){
  if(!files.length||active.current||switching)return;
  if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return}
  if(!recorded&&entries.some(e=>e.rows.length||e.frame)&&!window.confirm(ui.microphoneReplace))return;
  const request=++selection.current;setSwitching(true);
  try{
   await settle(batch.current,entries);if(request!==selection.current)return;
   resetMedia();batch.current={id:crypto.randomUUID()};
   items.current=files.map(file=>({file,rows:[],frame:0,complete:false}));draw();return true;
  }catch{setStatus('Could not close the previous batch. Please try again.')}
  finally{setSwitching(false)}
 }
 const microphone=useMicrophone(async recording=>{
  if(!await select([recording],true))throw Error();
  if(picker.current)picker.current.value='';
 },setStatus,limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle';
 async function changeLanguage(next:SpeechLanguage,nextModel=model){
  if((next===language&&nextModel===model)||switching||busy||capturing)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length);
  if(hasDraft){
   if(!window.confirm(nextModel!==model?ui.changeModel:ui.changeLanguage))return;
   selection.current++;setSwitching(true);
   try{await settle(batch.current,entries)}catch{setStatus('Could not close the previous batch. Please try again.');return}finally{setSwitching(false)}
   batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
   for(const entry of entries){entry.rows=[];entry.frame=0;entry.complete=false}
  }
  setModel(nextModel);setLanguage(next);setStatus('');setBytes(0);setModelSize(0);
 }
 function toggleMicrophone(){
  if(capturing){microphone.stop();return}
  if(entries.some(v=>v.rows.length||v.frame)&&!window.confirm(ui.microphoneReplace))return;
  selection.current++;audio.current?.pause();void microphone.start();
 }
 async function changeSource(next:typeof source){
  if(next===source||busy||capturing||switching)return;
  if(entries.some(e=>e.rows.length||e.frame)&&!window.confirm(ui.microphoneReplace))return;
  selection.current++;setSwitching(true);
  try{await settle(batch.current,entries);resetMedia();if(picker.current)picker.current.value='';items.current=[];batch.current={id:''};setSource(next)}catch{setStatus('Could not close the previous batch. Please try again.')}finally{setSwitching(false)}
 }
 async function run(){if(capturing||switching)return;if(!file){setStatus(source==='file'?'Choose an audio file first.':'Record a microphone take first.');return}if(active.current||entries.every(v=>v.complete))return;reportSiteEvent('task_start',{tool:'transcribe'});const c=new AbortController();active.current=c;setBusy(true);setBytes(0);setModelSize(0);
 try{const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});setAccount(a);
 for(const [i,v] of entries.entries()){if(v.complete)continue;c.signal.throwIfAborted();setIndex(i);await transcribe(v.file,{model,language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,beforeRecognize:n=>authorize(batch.current,entries,i,n,a),onStage:setStatus,onBytes:(n,total)=>{setBytes(n);setModelSize(total)},onChunk:(next,end)=>{v.rows.push(...next);v.frame=end;draw()}});v.complete=true;draw()}
 if(entries.some(e=>e.rows.length))reportSiteEvent('task_complete',{tool:'transcribe'});
 await settle(batch.current,entries);setStatus(entries.some(e=>e.rows.length)?'Transcript ready.':ui.noSpeech);
 }catch(e){setStatus(c.signal.aborted?'Stopped. Completed passages are kept.':`Recognition stopped. ${e instanceof Error?e.message:'Please retry.'}`)}finally{active.current=null;setBusy(false)}}
 async function play(start?:number){const a=audio.current;if(!a)return;if(start!==undefined)a.currentTime=start;else if(!a.paused){a.pause();return}try{await a.play()}catch{if(a===audio.current)setStatus('Playback unavailable. Check that this recording plays on your device.')}}
 const hasText=rows.some(r=>r.text.trim());
 async function copyText(){
  const request=selection.current;
  try{
   await navigator.clipboard.writeText(text);
   if(request===selection.current)setStatus('Copied.');
   reportSiteEvent('export',{tool:'transcribe',format:'clipboard'});
  }catch{if(request===selection.current)setStatus('Copy unavailable. Download your TXT instead.')}
 }
 async function exportBatch(){
  setSwitching(true);
  try{await bundle(batch.current,entries);reportSiteEvent('export',{tool:'transcribe',format:'zip'})}
  catch(e){setStatus(`Grouped download unavailable: ${e instanceof Error?e.message:'Please retry.'}`)}
  finally{setSwitching(false)}
 }
 const text=transcript(rows);
 return <form id="transcribe" data-capability="transcribe" data-operation="transcribe" data-tool-id="transcribe" className="desk" data-tool="transcribe" data-decoded={duration>0} onSubmit={e=>{e.preventDefault();void run()}}><h2>Transcription desk</h2><div className="desk-columns"><div className="desk-source"><fieldset className="source-choice" disabled={switching||busy||capturing}><legend>Audio source</legend>{(['file','microphone'] as const).map(option=><label key={option}><input type="radio" name="audio-source" value={option} checked={source===option} onChange={()=>void changeSource(option)}/>{option==='file'?'Audio file':'Microphone'}</label>)}</fieldset><div className="desk-upload">{source==='file'&&<><label htmlFor="recording-file">Choose {limits.batch_limit>1?'recordings':'a recording'}</label><small>MP3, WAV, M4A or FLAC · up to {limits.recording_minutes} minutes · processed on this device</small><input ref={picker} disabled={switching||busy||capturing} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void select(files)}}/>
 </>}
 {entries.length>1&&<ol>{entries.map((v,i)=><li key={i}><button type="button" aria-pressed={index===i} onClick={()=>setIndex(i)}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
 {file&&<div className="desk-file-summary"><span>{file.name} · {(file.size/1000000).toFixed(2)} MB · {duration?clock(duration):'Reading duration…'}</span>{source==='file'&&<button disabled={busy||switching} type="button" onClick={()=>picker.current?.click()}>Replace</button>}</div>}
 {source==='microphone'&&<div className="desk-mic"><button type="button" data-record-microphone disabled={switching||busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:ui.microphoneStart}</button></div>}
 <div className="desk-settings"><div className="desk-language"><label htmlFor="speech-model">Model</label><select id="speech-model" value={model} disabled={switching||busy||capturing} aria-describedby="speech-model-help" onChange={e=>void changeLanguage(language,e.target.value as typeof model)}><option value="tiny">Fast</option><option value="small">Accurate</option></select></div>
 <div className="desk-language"><label htmlFor="recording-language">{ui.recordingLanguage}</label><select id="recording-language" value={language} disabled={switching||busy||capturing} aria-describedby="recording-language-help" onChange={e=>void changeLanguage(e.target.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select></div></div><div className="desk-hints"><small id="speech-model-help">{ui.modelHint}</small> <small id="recording-language-help">{ui.speechScope}</small></div>
 </div>
 {src&&<div className="desk-player"><audio key={src} controls ref={audio} src={src} preload="metadata" onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onTimeUpdate={e=>setNow(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}/><button type="button" onClick={()=>void play()}>{playing?'Pause':'Play'}</button></div>}
 <div className="desk-controls"><button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={switching||busy||capturing||(!!file&&entries.every(v=>v.complete))}><Mark name="sound"/>{current?.frame&&!complete?'Continue':'Transcribe'}</button>{busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}</div><p role="status">{status}</p>{busy&&status.startsWith('Loading')&&<div className="model-meter"><strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong><div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div><progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/></div>}
 {(seconds>0||(busy&&status.includes('Recognizing')))&&<div>Recognized {clock(seconds)}{duration>0&&` / ${clock(duration)}`}<progress aria-label="Recognized time" value={seconds} max={duration||1}/></div>}</div>
 <div className="desk-output"><h3>Transcript</h3>{!rows.length&&<p>Your editable passages will appear here.</p>}<div className="draft">{rows.map((r,i)=><div key={i} aria-current={now>=r.start&&now<r.end?'true':undefined}><button type="button" aria-label={`Replay passage ${i+1} at ${clock(r.start)}`} onClick={()=>void play(r.start)}><Mark name="play"/>{clock(r.start)}</button><textarea readOnly={switching||capturing} aria-label={`Passage ${i+1}`} value={r.text} onFocus={e=>{e.currentTarget.dataset.initialText=r.text}} onBlur={e=>{if(e.currentTarget.dataset.initialText!==r.text)reportSiteEvent('edit',{tool:'transcribe'});delete e.currentTarget.dataset.initialText}} onChange={e=>{r.text=e.target.value;draw()}}/></div>)}</div><div className="desk-controls">{hasText&&<><button type="button" disabled={switching} onClick={()=>void copyText()}><Mark name="copy"/>Copy</button><button type="button" onClick={()=>{save(new Blob([text],{type:'text/plain;charset=utf-8'}),(file?.name.replace(/\.[^.]*$/,'')||'transcript')+'.txt');reportSiteEvent('export',{tool:'transcribe',format:'txt'})}}><Mark name="download"/>Download TXT</button></>}
 {limits.grouped_export&&hasText&&entries.every(v=>v.complete)&&<button type="button" disabled={switching||busy||capturing} onClick={()=>void exportBatch()}>Download edited files together</button>}
 </div></div></div></form>
}

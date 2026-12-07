'use client';
import {useState,useRef,useEffect,useReducer} from 'react';
import {speechLanguages,transcribe,type SpeechLanguage} from '../../lib/media-transcription';
import {authorize,settle,bundle,clock,save,transcript,type Entry,type Batch} from '../../lib/desk-batch';
import {plans,readAccount,type AccountState} from '../../lib/allowances';
import {exampleRecording} from '../../lib/northanger-example';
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
 const selection=useRef(0), exampleFile=useRef<File|null>(null);
 const items=useRef<Entry[]>([]),batch=useRef<Batch>({id:''});const [,draw]=useReducer(n=>n+1,0);
 const [account,setAccount]=useState<AccountState|null>(null),[index,setIndex]=useState(0),[src,setSrc]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[duration,setDuration]=useState(0),[playing,setPlaying]=useState(false),[now,setNow]=useState(0),[bytes,setBytes]=useState(0),[modelSize,setModelSize]=useState(0);
 const [language,setLanguage]=useState<SpeechLanguage>('en');
 const audio=useRef<HTMLAudioElement>(null),picker=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null);
 const entries=items.current,current=entries[index],file=current?.file,rows=current?.rows??[],seconds=(current?.frame??0)/16000,complete=current?.complete,limits=plans[account?.plan??'free'];
 useEffect(()=>{void readAccount().then(setAccount).catch(()=>{});return()=>{selection.current++;active.current?.abort()}},[]);
 useEffect(()=>{if(!file)return;const u=URL.createObjectURL(file);setSrc(u);setDuration(0);setNow(0);setPlaying(false);return()=>URL.revokeObjectURL(u)},[file]);
 async function select(files:File[],request=++selection.current,isExample=false){if(!files.length||active.current)return;if(files.length>limits.batch_limit){setStatus(`Choose at most ${limits.batch_limit} recordings at once.`);return}
 try{await settle(batch.current,entries);if(request!==selection.current)return;exampleFile.current=isExample?files[0]:null;if(isExample)setLanguage('en');batch.current={id:crypto.randomUUID()};items.current=files.map(file=>({file,rows:[],frame:0,complete:false}));setIndex(0);setBytes(0);setStatus('');draw();return true}catch{setStatus('Could not close the previous batch. Please try again.')}}
 const microphone=useMicrophone(async recording=>{
  if(!await select([recording],selection.current))throw Error();
  if(picker.current)picker.current.value='';
 },setStatus,limits.recording_minutes*60);
 const capturing=microphone.phase!=='idle';
 async function changeLanguage(next:SpeechLanguage){
  if(next===language||busy||capturing)return;
  const hasDraft=entries.some(v=>v.frame||v.complete||v.rows.length);
  if(hasDraft){
   if(!window.confirm(ui.changeLanguage))return;
   try{await settle(batch.current,entries)}catch{setStatus('Could not close the previous batch. Please try again.');return}
   batch.current={id:crypto.randomUUID(),guestCharged:batch.current.guestCharged};
   for(const entry of entries){entry.rows=[];entry.frame=0;entry.complete=false}
  }
  setLanguage(next);setStatus('');setBytes(0);setModelSize(0);
 }
 function toggleMicrophone(){
  if(capturing){microphone.stop();return}
  if(entries.some(v=>v.rows.length||v.frame)&&!window.confirm(ui.microphoneReplace))return;
  selection.current++;audio.current?.pause();void microphone.start();
 }
 async function loadExample(){
  const request=++selection.current;
  try{
   const response=await fetch(exampleRecording.path);if(!response.ok)throw Error();
   const wav=await response.arrayBuffer();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',wav)),b=>b.toString(16).padStart(2,'0')).join('');
   if(digest!==exampleRecording.sha256)throw Error();
   if(request===selection.current)await select([new File([wav],'Northanger Abbey.wav',{type:'audio/wav'})],request,true);
  }catch{if(request===selection.current)setStatus('Example unavailable. Choose your own recording.')}
 }
 const isExample=language==='en'&&!!file&&file===exampleFile.current;
 async function run(){if(capturing)return;if(!file){setStatus('Choose an audio file first.');return}if(active.current||entries.every(v=>v.complete))return;reportSiteEvent('task_start',{tool:'transcribe'});if(isExample){current.rows=exampleRecording.cues.map(cue=>({...cue}));current.complete=true;setStatus('Prepared from the recording, not live recognition.');draw();reportSiteEvent('task_complete',{tool:'transcribe'});return}const c=new AbortController();active.current=c;setBusy(true);setBytes(0);setModelSize(0);
 try{const a=await readAccount().catch(()=>{if(account?.authenticated)throw Error('Account details unavailable. Retry to continue.');return null});setAccount(a);
 for(const [i,v] of entries.entries()){if(v.complete)continue;c.signal.throwIfAborted();setIndex(i);await transcribe(v.file,{language,signal:c.signal,maxSeconds:a?.file_limit_seconds??plans.free.recording_minutes*60,streaming:!!a&&a.plan!=='free',resumeFrame:v.frame,beforeRecognize:n=>authorize(batch.current,entries,i,n,a),onStage:setStatus,onBytes:(n,total)=>{setBytes(n);setModelSize(total)},onChunk:(next,end)=>{v.rows.push(...next);v.frame=end;draw()}});v.complete=true;draw()}
 if(entries.some(e=>e.rows.length))reportSiteEvent('task_complete',{tool:'transcribe'});
 await settle(batch.current,entries);setStatus(entries.some(e=>e.rows.length)?'Transcript ready.':ui.noSpeech);
 }catch(e){setStatus(c.signal.aborted?'Stopped. Completed passages are kept.':`Recognition stopped. ${e instanceof Error?e.message:'Please retry.'}`)}finally{active.current=null;setBusy(false)}}
 async function play(start?:number){const a=audio.current;if(!a)return;if(start!==undefined)a.currentTime=start;else if(!a.paused){a.pause();return}try{await a.play()}catch{setStatus('Playback unavailable. Check that this recording plays on your device.')}}
 const text=transcript(rows);
 return <form id="transcribe" data-capability="transcribe" data-operation="transcribe" data-tool-id="transcribe" className="desk" data-tool="transcribe" data-decoded={duration>0} onSubmit={e=>{e.preventDefault();void run()}}><h2>Transcription desk</h2><div className="desk-columns"><div className="desk-source"><div className="desk-upload"><label htmlFor="recording-file">Choose {limits.batch_limit>1?'recordings':'a recording'}</label><small>MP3, WAV, M4A or FLAC · up to {limits.recording_minutes} minutes · processed on this device</small><input ref={picker} disabled={busy||capturing} multiple={limits.batch_limit>1} data-input="recording" data-tool-input="recording" id="recording-file" type="file" accept="audio/*,.m4a,.flac" onChange={e=>void select(Array.from(e.target.files??[]))}/>
 {!file&&!capturing&&<button type="button" data-shipsite-example="true" onClick={()=>void loadExample()}>Try an example recording</button>}
 {entries.length>1&&<ol>{entries.map((v,i)=><li key={i}><button type="button" aria-pressed={index===i} onClick={()=>setIndex(i)}>{v.file.name} · {v.complete?'Ready':v.frame?'In progress':'Queued'}</button></li>)}</ol>}
 {file&&<div className="desk-file-summary"><span>{file.name} · {(file.size/1000000).toFixed(2)} MB · {duration?clock(duration):'Reading duration…'}</span><button disabled={busy||capturing} type="button" onClick={()=>picker.current?.click()}>Replace</button></div>}
 <div className="desk-mic"><button type="button" data-record-microphone disabled={busy||microphone.phase==='finishing'} onClick={toggleMicrophone}>{microphone.phase==='requesting'?ui.microphoneCancel:microphone.phase==='recording'?ui.microphoneStop:microphone.phase==='finishing'?ui.microphoneFinishing:ui.microphoneStart}</button></div>
 <div className="desk-language"><label htmlFor="recording-language">{ui.recordingLanguage}</label><select id="recording-language" value={language} disabled={busy||capturing} aria-describedby="recording-language-help" onChange={e=>void changeLanguage(e.target.value as SpeechLanguage)}>{Object.entries(speechLanguages).map(([code,key])=><option key={code} value={code}>{ui[key]}</option>)}</select><small id="recording-language-help">{ui.speechScope}</small></div>
 </div>
 {src&&<div className="desk-player"><audio controls ref={audio} src={src} preload="metadata" onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onTimeUpdate={e=>setNow(e.currentTarget.currentTime)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}/><button type="button" onClick={()=>void play()}>{playing?'Pause':'Play'}</button></div>}
 <div className="desk-controls"><button type="submit" className="primary" data-tool-primary="true" data-jtbd-action="transcribe" disabled={busy||capturing||(!!file&&entries.every(v=>v.complete))}><Mark name="sound"/>{isExample?'Open corrected transcript':current?.frame&&!complete?'Continue':'Transcribe'}</button>{busy&&<button type="button" onClick={()=>active.current?.abort()}>Stop</button>}</div><p role="status">{status}</p>{busy&&status.startsWith('Loading')&&<div className="model-meter"><strong>{modelSize>0&&bytes===modelSize?'Preparing model':'Downloading speech model'}</strong><div>{bytes<1000000?`${(bytes/1000).toFixed(0)} KB`:`${(bytes/1000000).toFixed(1)} MB`} received{modelSize>0&&` of ${(modelSize/1000000).toFixed(1)} MB (${Math.floor(bytes*100/modelSize)}%)`}</div><progress aria-label="Model download" max={modelSize||1} value={modelSize?bytes:undefined}/></div>}
 {(seconds>0||(busy&&status.includes('Recognizing')))&&<div>Recognized {clock(seconds)}{duration>0&&` / ${clock(duration)}`}<progress aria-label="Recognized time" value={seconds} max={duration||1}/></div>}</div>
 <div className="desk-output"><h3>{isExample?'Corrected example transcript':'Transcript'}</h3><div className="draft">{rows.map((r,i)=><div key={i} aria-current={now>=r.start&&now<r.end?'true':undefined}><button type="button" aria-label={`Replay passage ${i+1} at ${clock(r.start)}`} onClick={()=>void play(r.start)}><Mark name="play"/>{clock(r.start)}</button><textarea aria-label={`Passage ${i+1}`} value={r.text} onFocus={e=>{e.currentTarget.dataset.initialText=r.text}} onBlur={e=>{if(e.currentTarget.dataset.initialText!==r.text)reportSiteEvent('edit',{tool:'transcribe'});delete e.currentTarget.dataset.initialText}} onChange={e=>{r.text=e.target.value;draw()}}/></div>)}</div><div className="desk-controls"><button disabled={!rows.length} type="button" onClick={()=>navigator.clipboard.writeText(text).then(()=>{setStatus('Copied.');reportSiteEvent('export',{tool:'transcribe',format:'clipboard'})}).catch(()=>setStatus('Copy unavailable. Download your TXT instead.'))}><Mark name="copy"/>Copy</button><button disabled={!rows.length} type="button" onClick={()=>{save(new Blob([text],{type:'text/plain;charset=utf-8'}),(file?.name.replace(/\.[^.]*$/,'')||'transcript')+'.txt');reportSiteEvent('export',{tool:'transcribe',format:'txt'})}}><Mark name="download"/>Download TXT</button>
 {limits.grouped_export&&entries.length>0&&<button type="button" disabled={busy||!entries.every(v=>v.complete)} onClick={()=>void bundle(batch.current,entries).then(()=>reportSiteEvent('export',{tool:'transcribe',format:'zip'})).catch(e=>setStatus(`Grouped download unavailable: ${e.message}`))}>Download edited files together</button>}
 </div></div></div></form>
}

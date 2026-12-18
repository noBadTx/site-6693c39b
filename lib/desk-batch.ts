import {plans,deviceUsage,chargeDevice,post,type AccountState} from './allowances';
import type {Segment} from './media-transcription';
export type Entry={file:File;rows:Segment[];frame:number;complete:boolean;recorded?:boolean;duration?:number;previewKey?:string;edited?:Segment[];invalidSrt?:string;unaligned?:string};

// Validate through the same local decoder used by recognition, without loading
// a model, reserving usage or committing the replacement to the desk.
export async function validateRecording(file:File,limit:number,streaming:boolean,signal:AbortSignal){
 signal.throwIfAborted();
 if(!file.size||(!file.type.startsWith('audio/')&&!/\.(mp3|wav|m4a|flac|ogg|oga|opus|webm|aac|mp4|aif|aiff)$/i.test(file.name)))throw Error('Invalid recording');
 if(streaming){
  const {openRecording}=await import('./recording-source');
  signal.throwIfAborted();
  const source=await openRecording(file);
  try{
   signal.throwIfAborted();
   if(source.seconds>limit)throw new RangeError('Recording too long');
   for await(const pcm of source.windows(0,signal)){if(pcm.length)return source.seconds}
   throw Error('Empty recording');
  }finally{source.dispose()}
 }
 const data=await file.arrayBuffer();signal.throwIfAborted();
 const decoded=await new OfflineAudioContext(1,1,16000).decodeAudioData(data);
 signal.throwIfAborted();
 if(!decoded.length||!Number.isFinite(decoded.duration)||decoded.duration<=0)throw Error('Empty recording');
 if(decoded.duration>limit)throw new RangeError('Recording too long');
 return decoded.duration;
}
export type Batch={id:string;seconds?:number[];grant?:{authorization:string;file_limit_seconds:number};guestCharged?:boolean;settled?:boolean};
export async function authorize(batch:Batch,entries:Entry[],index:number,seconds:number,account:AccountState|null){
 const n=Math.ceil(seconds),limits=plans[account?.plan??'free'];
 if(entries.length>limits.batch_limit||n>limits.recording_minutes*60)throw Error('Recording exceeds the current plan limits.');
 if(!account||account.plan==='free'){
  if(batch.grant)throw Error('Paid access has ended. Your existing passages are still available.');
  if(!batch.guestCharged){if(n>limits.monthly_minutes*60-deviceUsage())throw Error('Monthly recording time is used up.');chargeDevice(n);batch.guestCharged=true}return;
 }
 if(!batch.seconds){const {openRecording}=await import('./recording-source');const lengths:number[]=[];for(let i=0;i<entries.length;i++){if(i===index){lengths.push(n);continue}const s=await openRecording(entries[i].file);try{lengths.push(Math.ceil(s.seconds))}finally{s.dispose()}}batch.seconds=lengths}
 if(batch.seconds[index]!==n)throw Error('The recording duration has changed. Select the batch again.');
 const g=await post<{authorization:string;scope:string;job_id:string;file_limit_seconds:number}>('/api/usage/reserve',{job_id:batch.id,file_seconds:batch.seconds});if(g.scope!=='transcribe'||g.job_id!==batch.id||!g.authorization||n>g.file_limit_seconds)throw Error('Recording is not authorized.');batch.grant=g;
}
export async function settle(batch:Batch,items:Entry[]){if(!batch.grant||batch.settled)return;const processed=items.reduce((sum,v,i)=>sum+(v.complete?batch.seconds![i]:Math.min(batch.seconds![i],Math.ceil(v.frame/16000))),0);await post('/api/usage/settle',{job_id:batch.id,authorization:batch.grant.authorization,processed_seconds:processed});batch.settled=true}
export const clock=(n:number)=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(Math.floor(n%60)).padStart(2,'0')}`;
// Cue boundaries are timing metadata, not paragraph breaks. Explicit line
// breaks inside an edited cue remain part of both export formats.
export const transcript=(rows:Segment[])=>rows.map(r=>r.text).join(' ');

function sharedEdges(before:string,after:string){
 const limit=Math.min(before.length,after.length);
 let prefix=0,suffix=0;
 while(prefix<limit&&before[prefix]===after[prefix])prefix++;
 while(suffix<limit&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
 return {prefix,suffix};
}

// A continuous TXT edit is safe only when every possible location of the
// changed span belongs to one existing cue. In repeated text, the longest
// prefix and suffix can overlap; include that ambiguity rather than guessing
// which side of a cue boundary the user meant. Never redistribute words by
// line count, merge intervals, or interpolate new timestamps.
export function editTranscript(entry:Entry,value:string):Segment[]|undefined{
 const rows=entry.edited??entry.rows;
 if(!rows.length||rows.length!==entry.rows.length||value.includes('-->')||value.includes('\r'))return;
 const before=transcript(rows);
 if(before===value)return rows.slice();
 const {prefix,suffix}=sharedEdges(before,value);
 const first=Math.min(prefix,before.length-suffix);
 const last=Math.max(prefix,before.length-suffix);
 let start=0;
 for(const [i,row] of rows.entries()){
  const end=start+row.text.length;
  if(first>=start&&last<=end){
   const text=value.slice(start,value.length-(before.length-end));
   if(text.split('\n').some(line=>!line.trim()))return;
   // A wholesale rewrite is not a correction just because the recognizer
   // returned one long cue. Compare against the original, not just the
   // preceding keystroke, so incremental changes cannot bypass this guard.
   const original=entry.rows[i].text;
   const edges=sharedEdges(original,text);
   const retained=Math.min(original.length,text.length,edges.prefix+edges.suffix);
   const size=Math.max(original.length,text.length);
   if(size>32&&retained*2<size)return;
   const next=rows.slice();
   next[i]={...row,text};
   return transcript(next)===value?next:undefined;
  }
  start=end+1;
 }
}
function timecode(seconds:number){
 const ms=Math.round(seconds*1000);
 const pad=(n:number,width=2)=>String(n).padStart(width,'0');
 return `${pad(Math.floor(ms/3600000))}:${pad(Math.floor(ms/60000)%60)}:${pad(Math.floor(ms/1000)%60)},${pad(ms%1000,3)}`;
}
export function subtitles(rows:Segment[]):string|null{
 const blocks:string[]=[];let previousStart=-1;
 for(const row of rows){
  const body=row.text;
  if(body.includes('-->')||body.includes('\r')||body.split('\n').some(line=>!line.trim()))return null;
  if(!Number.isFinite(row.start)||!Number.isFinite(row.end)||row.start<0||row.start<previousStart||Math.round(row.end*1000)<=Math.round(row.start*1000))return null;
  previousStart=row.start;
  blocks.push(`${blocks.length+1}\n${timecode(row.start)} --> ${timecode(row.end)}\n${body}`);
 }
 return blocks.length?blocks.join('\n\n'):null;
}
// Accept only edits whose visible SRT is exactly reproducible from the real
// cue boundaries. The editor retains incomplete input separately until fixed.
export function editSubtitles(rows:Segment[],value:string):Segment[]|undefined{
 const blocks=value.split('\n\n');let i=0;
 const next=rows.map(row=>{
  if(!row.text.trim())return row;
  const block=blocks[i++];
  return {...row,text:block?.split('\n').slice(2).join('\n')??''};
 });
 return i===blocks.length&&subtitles(next)===value?next:undefined;
}
export function save(blob:Blob,name:string){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
export async function bundle(batch:Batch,items:Entry[]){await settle(batch,items);const {authorized}=await post<{authorized:boolean}>('/api/usage/bundle',{jobs:[batch.id]});if(!authorized)throw Error('Studio access is required.');const {zipSync,strToU8}=await import('fflate');const files:Record<string,Uint8Array>={};items.forEach((v,i)=>{files[`${i+1}-${v.file.name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_')}.txt`]=strToU8(v.unaligned??transcript(v.edited??v.rows))});save(new Blob([new Uint8Array(zipSync(files))],{type:'application/zip'}),'edited-transcripts.zip')}

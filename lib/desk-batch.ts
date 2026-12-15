import {plans,deviceUsage,chargeDevice,post,type AccountState} from './allowances';
import type {Segment} from './media-transcription';
export type Entry={file:File;rows:Segment[];draft?:string;frame:number;complete:boolean};
export type ExportFormat='txt'|'srt';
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
export const clock=(n:number)=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const plain=(rows:Segment[])=>rows.map(r=>r.text).join('\n');
// Keep the original recognition intervals immutable, even after replacing all text.
export function appendRows(entry:Entry,next:Segment[]){
 const incoming=next.filter(r=>r.text.trim()).map(r=>({...r,text:r.text.replace(/\r\n?/g,'\n')}));
 if(!incoming.length)return;
 if(entry.draft!==undefined)entry.draft+=(entry.draft?'\n':'')+plain(incoming);
 entry.rows.push(...incoming);
}
export const canSubtitle=(rows:Segment[])=>rows.length>0&&rows.every(r=>Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.start>=0&&Math.round(r.end*1000)>Math.round(r.start*1000));
function timestamp(seconds:number){
 const ms=Math.round(seconds*1000);
 const pad=(n:number,width=2)=>String(n).padStart(width,'0');
 return `${pad(Math.floor(ms/3600000))}:${pad(Math.floor(ms/60000)%60)}:${pad(Math.floor(ms/1000)%60)},${pad(ms%1000,3)}`;
}
function editedCues(rows:Segment[],draft:string):Segment[]{
 if(draft===plain(rows))return rows;
 const lines=draft.split('\n');
 // A recognition interval can itself contain line breaks. Keep its lines
 // together when words elsewhere in the full-width editor are corrected.
 const widths=rows.map(row=>row.text.split('\n').length);
 if(lines.length===rows.length&&widths.every(n=>n===1))return rows.map((row,i)=>({...row,text:lines[i]}));
 const matches=(i:number,from:number)=>lines.slice(from,from+widths[i]).join('\n')===rows[i].text;
 // Anchor unchanged whole cues at both ends before distributing edited lines.
 let first=0,last=rows.length,from=0,to=lines.length;
 while(first<last&&from+widths[first]<=to&&matches(first,from)){
  from+=widths[first];first++;
 }
 while(last>first&&to-widths[last-1]>=from&&matches(last-1,to-widths[last-1])){
  last--;to-=widths[last];
 }
 if(first===last&&from<to){
  if(first>0){first--;from-=widths[first]}
  else {to+=widths[last];last++}
 }
 const cues=rows.slice(0,first);
 const count=Math.min(last-first,to-from);
 for(let i=0;i<count;i++){
  const at=first+i,final=i===count-1;
  // Reserve a line for each remaining cue. Insertions share a real interval;
  // merges span existing boundaries rather than estimating new timestamps.
  const stop=final?to:Math.min(from+widths[at],to-(count-i-1));
  cues.push({start:rows[at].start,end:rows[final?last-1:at].end,text:lines.slice(from,stop).join('\n')});
  from=stop;
 }
 return cues.concat(rows.slice(last));
}
export function transcript(rows:Segment[],format:ExportFormat='txt',draft=plain(rows)){
 if(format==='txt')return draft;
 if(!draft.trim())return '';
 if(!canSubtitle(rows))throw Error('Real subtitle timing is unavailable. Choose TXT instead.');
 const cues=editedCues(rows,draft).filter(r=>r.text.trim());
 return cues.map((r,i)=>`${i+1}\n${timestamp(r.start)} --> ${timestamp(r.end)}\n${r.text.split('\n').filter(line=>line.trim()).join('\n')}\n`).join('\n');
}
export function save(blob:Blob,name:string){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
export async function bundle(batch:Batch,items:Entry[],format:ExportFormat='txt'){
 const outputs=items.map(v=>transcript(v.rows,format,v.draft));
 await settle(batch,items);
 const {authorized}=await post<{authorized:boolean}>('/api/usage/bundle',{jobs:[batch.id]});
 if(!authorized)throw Error('Studio access is required.');
 const {zipSync,strToU8}=await import('fflate');const files:Record<string,Uint8Array>={};
 items.forEach((v,i)=>{files[`${i+1}-${v.file.name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_')}.${format}`]=strToU8(outputs[i])});
 save(new Blob([new Uint8Array(zipSync(files))],{type:'application/zip'}),'edited-transcripts.zip');
}

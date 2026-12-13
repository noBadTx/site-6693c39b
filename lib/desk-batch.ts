import {plans,deviceUsage,chargeDevice,post,type AccountState} from './allowances';
import type {Segment} from './media-transcription';
export type Entry={file:File;rows:Segment[];frame:number;complete:boolean};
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
export const transcript=(rows:Segment[])=>rows.map(r=>r.text).join('');
// Anchor edits to the affected character range, not a mutable line number.
export function revise(rows:Segment[],value:string){
 const old=transcript(rows);
 let start=0,end=old.length,tail=value.length;
 while(start<Math.min(end,tail)&&old[start]===value[start])start++;
 while(end>start&&tail>start&&old[end-1]===value[tail-1]){end--;tail--}
 let offset=0,inserted=false;
 for(const [i,row] of rows.entries()){
  const next=offset+row.text.length;
  if(next>start||i===rows.length-1){
   row.text=row.text.slice(0,Math.max(0,start-offset))+(inserted?'':value.slice(start,tail))+row.text.slice(Math.max(0,end-offset));
   inserted=true;
  }
  offset=next;
 }
}
function stamp(seconds:number){return new Date(Math.round(seconds*1000)).toISOString().slice(11,23).replace('.',',')}
export function subtitles(rows:Segment[]){
 return rows.filter(r=>r.text.trim()).map((r,i)=>`${i+1}\n${stamp(r.start)} --> ${stamp(r.end)}\n${r.text.trim().replace(/\n\s*\n/g,'\n')}\n`).join('\n');
}
export function save(blob:Blob,name:string){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
export async function bundle(batch:Batch,items:Entry[]){await settle(batch,items);const {authorized}=await post<{authorized:boolean}>('/api/usage/bundle',{jobs:[batch.id]});if(!authorized)throw Error('Studio access is required.');const {zipSync,strToU8}=await import('fflate');const files:Record<string,Uint8Array>={};items.forEach((v,i)=>{files[`${i+1}-${v.file.name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_')}.txt`]=strToU8(transcript(v.rows))});save(new Blob([new Uint8Array(zipSync(files))],{type:'application/zip'}),'edited-transcripts.zip')}

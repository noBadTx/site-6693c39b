import {plans,deviceUsage,chargeDevice,post,type AccountState} from './allowances';
import type {Segment} from './media-transcription';
export type TranscriptFormat='txt'|'srt';
export type Entry={file:File;rows:Segment[];draft?:string;frame:number;complete:boolean};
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
const normalize=(text:string)=>text.replace(/\r\n?/g,'\n');
const hasText=(row:Segment)=>!!row.text.trim();

export function plain(rows:readonly Segment[]){
 return rows.filter(hasText).map(row=>normalize(row.text)).join('\n');
}

// Recognition already supplies absolute seconds, including the window offset.
// Keep those rows separate from the editable text, even for an empty draft.
export function appendRows(entry:Pick<Entry,'rows'|'draft'>,next:readonly Segment[]){
 if(!next.length)return;
 const key=(row:Segment)=>`${row.start}:${row.end}:${normalize(row.text)}`;
 const seen=new Set<string>();
 const last=entry.rows[entry.rows.length-1];
 // A replayed checkpoint may include previously delivered intervals. Identical
 // words at a different time are still a distinct recognition result.
 if(last&&next.some(row=>row.start<=last.start)){
  for(const row of entry.rows)seen.add(key(row));
 }
 const added:Segment[]=[];
 for(const row of next){
  if(!hasText(row))continue;
  const id=key(row);
  if(seen.has(id))continue;
  seen.add(id);
  added.push({...row});
 }
 if(!added.length)return;
 if(entry.draft!==undefined){
  const draft=normalize(entry.draft);
  entry.draft=draft+(draft&&!draft.endsWith('\n')?'\n':'')+plain(added);
 }
 entry.rows.push(...added);
}

export function canSubtitle(rows:readonly Segment[]){
 let previous=-1;
 for(const row of rows){
  if(!hasText(row))continue;
  const start=Math.round(row.start*1000),end=Math.round(row.end*1000);
  if(row.start<0||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<previous||end<=start)return false;
  previous=start;
 }
 return previous>=0;
}

function timestamp(seconds:number){
 const ms=Math.round(seconds*1000);
 const pad=(n:number,width=2)=>String(n).padStart(width,'0');
 return `${pad(Math.floor(ms/3600000))}:${pad(Math.floor(ms/60000)%60)}:${pad(Math.floor(ms/1000)%60)},${pad(ms%1000,3)}`;
}

// Match complete recognition cues, not individual physical lines. Protect the
// unchanged suffix first so newly appended windows keep their own timestamps.
function cueAnchors(groups:string[][],lines:string[]){
 const anchors:(number|undefined)[]=[];
 const matches=(i:number,at:number)=>groups[i].every((line,j)=>lines[at+j]===line);
 let last=groups.length,to=lines.length;
 anchors[last]=to; // Sentinel for any trailing edits.
 while(last>0){
  const at=to-groups[last-1].length;
  if(at<0||!matches(last-1,at))break;
  last--;to=at;anchors[last]=at;
 }
 // Also preserve unchanged interior cues between independent edits, even
 // when an insertion and a deletion leave the total line count unchanged.
 const positions=new Map<string,number[]>();
 for(let i=0;i<to;i++){
  const list=positions.get(lines[i]);
  if(list)list.push(i);else positions.set(lines[i],[i]);
 }
 let from=0;
 for(let i=0;i<last&&from<to;i++){
  const group=groups[i];
  const at=positions.get(group[0])?.find(p=>p>=from&&p+group.length<=to&&matches(i,p));
  if(at===undefined)continue;
  anchors[i]=at;from=at+group.length;
 }
 return anchors;
}

function editedCues(rows:Segment[],draft:string):Segment[]{
 if(draft===plain(rows))return rows;
 const lines=draft.split('\n'),groups=rows.map(row=>row.text.split('\n'));
 const anchors=cueAnchors(groups,lines);
 const cues:Segment[]=[];
 let first=0,from=0;
 for(let i=0;i<=rows.length;i++){
  const at=anchors[i];
  if(at===undefined)continue;
  // Distribute only the gap between unchanged cues. Preserve original line
  // widths where possible and reserve a line for each remaining interval.
  const count=Math.min(i-first,at-from);
  for(let j=0;j<count;j++){
   const index=first+j,final=j===count-1;
   const stop=final?at:Math.min(from+groups[index].length,at-(count-j-1));
   // Merged text spans actual source boundaries; never subdivide by length.
   cues.push({start:rows[index].start,end:rows[final?i-1:index].end,text:lines.slice(from,stop).join('\n')});
   from=stop;
  }
  if(from<at&&cues.length){
   // Pure insertion: share the preceding interval. Leading insertions are
   // included with the first anchor below. Only copied cues are modified.
   cues[cues.length-1].text+='\n'+lines.slice(from,at).join('\n');
   from=at;
  }
  if(i<rows.length){
   const stop=at+groups[i].length;
   cues.push({...rows[i],text:lines.slice(from,stop).join('\n')});
   first=i+1;from=stop;
  }
 }
 return cues;
}

// Preview, clipboard, individual downloads and ZIP entries share this result.
export function transcript(rows:readonly Segment[],format:TranscriptFormat='txt',draft?:string){
 const text=draft===undefined?plain(rows):normalize(draft);
 if(format==='txt')return text;
 if(!text.trim())return '';
 if(!canSubtitle(rows))throw Error('Real subtitle timing is unavailable.');
 const source=rows.filter(hasText).map(row=>({...row,text:normalize(row.text)}));
 const cues=draft===undefined?source:editedCues(source,text);
 const blocks:string[]=[];
 for(const cue of cues){
  // Blank lines delimit SRT blocks, but are preserved verbatim in TXT.
  const body=cue.text.split('\n').filter(line=>line.trim()).join('\n');
  if(!body)continue;
  blocks.push(`${blocks.length+1}\n${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${body}\n`);
 }
 return blocks.join('\n');
}
export function save(blob:Blob,name:string){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
export async function bundle(batch:Batch,items:Entry[],format:TranscriptFormat='txt'){
 await settle(batch,items);
 const {authorized}=await post<{authorized:boolean}>('/api/usage/bundle',{jobs:[batch.id]});
 if(!authorized)throw Error('Studio access is required.');
 const texts=items.map(v=>transcript(v.rows,format,v.draft));
 const {zipSync,strToU8}=await import('fflate');
 const files:Record<string,Uint8Array>={};
 items.forEach((v,i)=>{
  const name=v.file.name.replace(/\.[^.]*$/,'').replace(/[^\p{L}\p{N} _-]/gu,'_');
  files[`${i+1}-${name}.${format}`]=strToU8(texts[i]);
 });
 save(new Blob([new Uint8Array(zipSync(files))],{type:'application/zip'}),'edited-transcripts.zip');
}

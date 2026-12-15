// Check the actual candidate tree, including configuration-only builds.
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
const read=path=>readFileSync(path,'utf8');
const desk=read('components/native/Desk.tsx');
const css=read('components/native/site.css');
const batch=read('lib/desk-batch.ts');
const mic=read('lib/use-microphone.ts');
const config=JSON.parse(read('lib/site-config.json'));
for(const token of [
 'source-choice','role="tablist"','role="tab"','role="tabpanel"',"useState<Source>('file')",
 'aria-selected={source===option}','tabIndex={source===option?0:-1}','aria-controls="source-panel"',
 'ArrowLeft','ArrowRight',"case 'Home'","case 'End'",'.focus()','changeSource','useMicrophone',
 'prepareRecording','decodeAudioData','releaseRecordings(staged)','items.current=staged','Record again',
 'onTimeUpdate','onPlay','onPause','onEnded','Playback position','element.play()','element.pause()',
 'disabled={locked}','readOnly={locked}','type="submit"','hasResult&&','transcript-editor',
 "useState<ExportFormat>('txt')",'transcript-format','value="srt"','navigator.clipboard.writeText(text)',
 'new Blob([text]','appendRows(v,next)','resumeFrame:v.frame',"'task_start'","'task_complete'","'edit'","'export'",
 'id="speech-model"','value="tiny">Fast','value="small">Accurate','id="recording-language"'
])assert.ok(desk.includes(token),`Check Desk inheritance: missing ${token}`);
// Check the wiring, not just the presence of control labels. A source tab
// chooses a replacement method; only a validated selection may replace data.
const region=(start,end)=>{
 const a=desk.indexOf(start),b=desk.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,`Missing Desk path: ${start} … ${end}`);
 return desk.slice(a,b);
};
const selection=region('async function select(','const microphone=useMicrophone(');
assert.match(selection,/if\(!files\.length\|\|active\.current\|\|pending\.current\)return false/);
assert.match(selection,/lockSelection\(\)[\s\S]*staged\.push\(await prepareRecording\(/);
assert.match(selection,/await prepareRecording\([\s\S]*!window\.confirm\(ui\.microphoneReplace\)[\s\S]*await settle\(batch\.current,entries\)[\s\S]*items\.current=staged/);
assert.match(selection,/items\.current=staged[\s\S]*setIndex\(0\);setFormat\('txt'\)[\s\S]*releaseRecordings\(previous\)/);
assert.match(selection,/finally\s*\{\s*if\(!committed\)releaseRecordings\(staged\);\s*if\(request===selection\.current\)unlockSelection\(\)/);
const tabsSource=region('function changeSource(','async function changeLanguage(');
assert.match(tabsSource,/if\(locked\|\|pending\.current\|\|active\.current\|\|next===source\)return/);
assert.match(tabsSource,/event\.preventDefault\(\);changeSource\(next\);document\.getElementById\(`source-\$\{next\}`\)\?\.focus\(\)/);
assert.doesNotMatch(tabsSource,/releaseRecordings|items\.current\s*=|\.rows\s*=|delete .*\.draft|setFormat\(/);
assert.match(desk,/onKeyDown=\{event=>navigateTabs\(event,option\)\}/);
assert.match(desk,/source==='file'\?<label className="desk-picker"[\s\S]*<\/label>:<div className="desk-mic">/);
assert.match(desk,/e\.currentTarget\.value='';if\(!locked\)void select\(files\)/);
assert.match(desk,/useMicrophone\(recording=>select\(\[recording\],true\)/);
assert.match(desk,/if\(capturing\)\{microphone\.stop\(\);return\}[\s\S]*void microphone\.start\(\)/);
assert.match(desk,/onClick=\{microphone\.cancel\}>Discard recording/);
assert.match(desk,/const locked=switching\|\|busy\|\|capturing/);
for(const id of ['recording-file','speech-model','recording-language','transcript-format']){
 const control=desk.split('\n').find(line=>line.includes(`id="${id}"`));
 assert.ok(control?.includes('disabled={locked}'),`${id} must be locked during a task`);
}
assert.match(desk,/role="tab"[^\n]*disabled=\{locked\}/);
assert.match(desk,/data-record-microphone disabled=\{switching\|\|busy\|\|microphone\.phase==='finishing'\}/);
assert.match(desk,/onSubmit=\{e=>\{e\.preventDefault\(\);void run\(\)\}\}/);
assert.equal((desk.match(/\brun\(\)/g)||[]).length,2,'Only the submit handler starts recognition');
const recognition=region('async function run()','const draft=current?');
assert.match(recognition,/if\(locked\|\|pending\.current\|\|active\.current\|\|!file/);
assert.match(recognition,/active\.current=c;setBusy\(true\)[\s\S]*signal:c\.signal/);
assert.match(recognition,/appendRows\(v,next\);v\.frame=end;draw\(\)/);
assert.match(recognition,/finally\{active\.current=null;setBusy\(false\)\}/);
assert.match(desk,/busy&&<button type="button" onClick=\{\(\)=>active\.current\?\.abort\(\)\}>Stop/);
const player=region('function Player(','export default function Desk()');
assert.match(player,/<audio ref=\{audio\} src=\{entry\.url\}/);
assert.match(player,/onTimeUpdate=\{e=>setNow\(e\.currentTarget\.currentTime\)\}/);
assert.match(player,/onPause=\{\(\)=>setPlaying\(false\)\}/);
assert.match(player,/element\.currentTime=Number\(e\.currentTarget\.value\);setNow\(element\.currentTime\)/);
assert.match(player,/if\(locked\)audio\.current\?\.pause\(\)/);
assert.match(desk,/<Player key=\{current\.url\} entry=\{current\} locked=\{locked\}/);
assert.match(desk,/const hasResult=!!current&&\(current\.draft!==undefined\|\|rows\.some\(r=>r\.text\.trim\(\)\)\)/);
assert.match(desk,/const exportable=hasText&&!locked&&\(format==='txt'\|\|timed\)/);
assert.match(desk,/const text=exportable\?transcript\(rows,format,current\.draft\):''/);
assert.match(desk,/current\.draft=e\.currentTarget\.value/);
assert.match(desk,/value="srt" disabled=\{!timed\}>SRT/);
assert.match(desk,/save\(new Blob\(\[text\],[\s\S]*application\/x-subrip;charset=utf-8[\s\S]*text\/plain;charset=utf-8/);
assert.match(batch,/items\.map\(v=>transcript\(v\.rows,format,v\.draft\)\)/);
const retiredControls=/segment-card|passage-card|desk-segments|data-example|loadExample|exampleRecording|speechScope|modelHint|modelSizeHint|recording-language-help|speech-model-help|your transcript will appear|editable passages will appear|reading duration|try (?:an? )?(?:example|sample)|replay passage/i;
assert.doesNotMatch(desk,retiredControls);
assert.doesNotMatch(desk,/<textarea\b[^>]*placeholder=|\brows\.map\s*\([^\n]*=>\s*<|contentEditable=/i);
assert.equal((desk.match(/<textarea\b/g)||[]).length,1,'One full-width transcript editor');
assert.equal((desk.match(/role="tabpanel"/g)||[]).length,1,'One shared input panel');
assert.equal((desk.match(/await transcribe\(/g)||[]).length,1,'Keep recognition in the manual run path');
assert.ok(desk.indexOf('async function run()')<desk.indexOf('await transcribe('));
assert.ok(desk.indexOf('await prepareRecording(')<desk.indexOf('await settle(batch.current,entries)'));
assert.ok(desk.indexOf('await settle(batch.current,entries)')<desk.indexOf('items.current=staged'));
assert.ok(desk.indexOf('id="transcript-editor"')<desk.indexOf('id="transcript-format"'));
assert.ok(desk.indexOf('id="speech-model"')<desk.indexOf('id="recording-language"'));
assert.doesNotMatch(desk,/type="radio"|name="audio-source"|speechScope|recording-language-help|desk-columns|className="draft"|Replay passage|editable passages will appear|Reading duration|up to \{limits\.recording_minutes\}/i);
assert.doesNotMatch(desk+read('content/home.json'),/exampleRecording|exampleFile|loadExample|northanger|try an example recording/i);
for(const path of ['lib/northanger-example.ts','public/examples/northanger-abbey.wav'])assert.ok(!existsSync(path),path);
for(const token of ['getUserMedia','new MediaRecorder','track.stop()','recorder.onstop','release(session)','live.current!==session'])assert.ok(mic.includes(token),token);
assert.match(css,/\.source-choice/);
assert.match(css,/\.folio\.home\s*>\s*form\.desk\s*\{[^}]*width:100%/);
assert.match(css,/\.desk-output textarea\s*\{[^}]*width:100%/);
assert.match(css,/\.folio\.home\s*>\s*:is\(header,p,section,details\)\{--paragraph-measure:none\}/);
assert.match(css,/\.folio\.home\s*>\s*form\.desk\s*\{[^}]*max-width:none[^}]*grid-template-columns:minmax\(0,1fr\)/);
assert.match(css,/\.desk \.desk-output\s*\{[^}]*width:100%/);
assert.match(css,/\.desk \.desk-output textarea\s*\{[^}]*box-sizing:border-box/);
assert.match(css,/@media\(max-width:520px\)\s*\{[\s\S]*?\.desk \.desk-player\{grid-template-columns:auto minmax\(0,1fr\)/);
assert.match(css,/\.desk \.desk-exports\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
assert.match(read('components/native/Home.tsx'),/<Desk\s*\/><Intro/);
assert.match(read('components/PageRenderer.tsx'),/<AnalyticsTags/);
assert.match(read('components/native/registry.tsx'),/"\/":Home/);
assert.match(read('components/native/Parts.tsx'),/mailto:\$\{siteConfig\.contactEmail\}/);
assert.match(read('lib/site-config.ts'),/process\.env\.NEXT_PUBLIC_SITE_URL\?\.trim\(\)[\s\S]*return new URL\(configured\)\.origin/);
assert.match(read('components/AnalyticsTags.tsx'),/NEXT_PUBLIC_BUILD_ENV !== 'production'/);
for(const event of ['task_start','task_complete','edit','export'])assert.ok(desk.includes(`reportSiteEvent('${event}',`),`Missing ${event} event dispatch`);
assert.equal(config.contactEmail,'hello@audio2text.co');
assert.deepEqual(config.analyticsTags,{ga4:'G-QVCNERXR5G',cloudflare:'bab3f26d20534e908674ccaa22cf8248',plausible:{src:'https://plausible.shipsolo.io/js/script.js',domain:'audio2text.co'}});
assert.match(read('wrangler.toml').split('[env.production.vars]')[1]||'',/NEXT_PUBLIC_SITE_URL\s*=\s*"https:\/\/audio2text\.co"/);

// Exercise the real serializer and checkpoint append logic without a browser,
// network, account reads or a second copy of the formatting implementation.
const js=ts.transpileModule(batch,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const helpers={};
runInNewContext(js,{exports:helpers,require:name=>{assert.equal(name,'./allowances');return {}}},{filename:'lib/desk-batch.ts',timeout:2000});
const {transcript,appendRows,canSubtitle}=helpers;
const rows=[{start:1.234,end:3.567,text:'First'},{start:65.009,end:67.8,text:'第二句'},{start:3601.125,end:3605.5,text:'Last'}];
assert.equal(transcript(rows),'First\n第二句\nLast');
assert.equal(transcript(rows,'txt','Edited\n中文\nLast'),'Edited\n中文\nLast');
assert.equal(transcript(rows,'srt','Edited\n中文\nLast'),'1\n00:00:01,234 --> 00:00:03,567\nEdited\n\n2\n00:01:05,009 --> 00:01:07,800\n中文\n\n3\n01:00:01,125 --> 01:00:05,500\nLast\n');
assert.equal(transcript(rows,'txt',''),'');
assert.equal(transcript(rows,'srt',''),'');
assert.equal(transcript(rows,'srt','First\nLast'),'1\n00:00:01,234 --> 00:00:03,567\nFirst\n\n2\n01:00:01,125 --> 01:00:05,500\nLast\n');
const inserted=transcript(rows,'srt','First\nMore\n第二句\nLast');
assert.match(inserted,/First\nMore/);
assert.match(inserted,/00:01:05,009 --> 00:01:07,800\n第二句/);
// A single timed recognition result can contain several physical lines.
// Correcting a later word must not move those lines into the next interval.
const multiline=[{...rows[0],text:'First\ncontinued'},rows[1],rows[2]];
const original=JSON.stringify(multiline);
assert.equal(transcript(multiline,'srt','First\ncontinued\n修订\nLast'),
 '1\n00:00:01,234 --> 00:00:03,567\nFirst\ncontinued\n\n2\n00:01:05,009 --> 00:01:07,800\n修订\n\n3\n01:00:01,125 --> 01:00:05,500\nLast\n');
assert.equal(transcript(multiline,'srt','Edited\ncontinued\n中文\nFinal'),
 '1\n00:00:01,234 --> 00:00:03,567\nEdited\ncontinued\n\n2\n00:01:05,009 --> 00:01:07,800\n中文\n\n3\n01:00:01,125 --> 01:00:05,500\nFinal\n');
assert.equal(transcript(multiline,'srt','First\ncontinued\nLast'),
 '1\n00:00:01,234 --> 00:00:03,567\nFirst\ncontinued\n\n2\n01:00:01,125 --> 01:00:05,500\nLast\n');
assert.equal(transcript(multiline,'txt','Edited\ncontinued\n\n中文\nFinal'),'Edited\ncontinued\n\n中文\nFinal');
assert.equal(JSON.stringify(multiline),original,'Editing must not mutate recognition intervals');
assert.equal(transcript(rows,'srt','Merged transcript'),'1\n00:00:01,234 --> 01:00:05,500\nMerged transcript\n');
assert.equal(transcript(rows,'srt','  \n  '),'');
assert.equal(canSubtitle([]),false);
assert.equal(canSubtitle([{start:-1,end:2,text:'Negative'}]),false);
assert.equal(canSubtitle([{start:1,end:1.0001,text:'Collapsed milliseconds'}]),false);
assert.throws(()=>transcript([{start:1,end:1,text:'Untimed'}],'srt'),/Real subtitle timing is unavailable/);
assert.equal(canSubtitle([{start:0,end:0,text:'No interval'}]),false);
assert.equal(canSubtitle([{start:NaN,end:2,text:'Bad interval'}]),false);
const entry={rows:[rows[0]],draft:'Corrected'};
appendRows(entry,[rows[1],rows[2]]);
assert.equal(transcript(entry.rows,'txt',entry.draft),'Corrected\n第二句\nLast');
assert.match(transcript(entry.rows,'srt',entry.draft),/01:00:01,125 --> 01:00:05,500\nLast/);

const resumed={rows:[rows[0]],draft:'Corrected\ncontinuation'};
appendRows(resumed,[{...rows[1],text:'第二句\r\n后文'},rows[2]]);
assert.equal(transcript(resumed.rows,'txt',resumed.draft),'Corrected\ncontinuation\n第二句\n后文\nLast');
assert.equal(transcript(resumed.rows,'srt',resumed.draft),
 '1\n00:00:01,234 --> 00:00:03,567\nCorrected\ncontinuation\n\n2\n00:01:05,009 --> 00:01:07,800\n第二句\n后文\n\n3\n01:00:01,125 --> 01:00:05,500\nLast\n');

// Exercise the actual microphone hook with controlled media boundaries. No
// microphone permission, recording bytes, wall-clock timer or browser needed.
{
 let phase,cleanup,track,recorder,status;
 const received=[];
 const react={
  useRef:current=>({current}),
  useState:initial=>{phase=initial;return [initial,next=>{phase=next}]},
  useEffect:effect=>{cleanup=effect()}
 };
 class Recorder{
  static isTypeSupported(type){return type==='audio/mp4'}
  constructor(_stream,options){this.mimeType=options.mimeType;this.state='inactive';recorder=this}
  start(){this.state='recording'}
  stop(){this.state='inactive'}
 }
 const mediaDevices={getUserMedia:async()=>{
  const current={readyState:'live',stop(){this.readyState='ended'}};
  track=current;
  return {getTracks:()=>[current],getAudioTracks:()=>[current]};
 }};
 const labels={microphoneFile:'Mic',microphoneReady:'ready',microphoneEmpty:'empty',microphoneUnavailable:'unavailable'};
 const exports={};
 const code=ts.transpileModule(mic,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
 runInNewContext(code,{
  exports,require:name=>{if(name==='react')return react;assert.equal(name,'./ui-strings');return {uiStringsFor:()=>labels}},
  navigator:{mediaDevices},MediaRecorder:Recorder,Blob,File,DOMException,performance,
  setTimeout:()=>1,clearTimeout:()=>{}
 },{filename:'lib/use-microphone.ts',timeout:2000});
 const control=exports.useMicrophone(async file=>{
  received.push({file,trackState:track.readyState});
  return true;
 },message=>{status=message},60);
 const pending=control.start();
 assert.equal(phase,'requesting');
 control.cancel();await pending;
 assert.equal(phase,'idle');
 assert.equal(track.readyState,'ended','Late permission grants must release their tracks');
 assert.equal(received.length,0);
 await control.start();
 assert.equal(phase,'recording');
 const discarded=recorder;
 control.cancel();
 assert.equal(phase,'idle');
 assert.equal(discarded.state,'inactive');
 assert.equal(discarded.onstop,null);
 assert.equal(track.readyState,'ended');
 await control.start();
 recorder.onerror();
 assert.equal(phase,'idle');
 assert.equal(track.readyState,'ended');
 assert.equal(status,'unavailable');
 await control.start();control.stop();
 assert.equal(phase,'finishing');
 await recorder.onstop();
 assert.equal(status,'empty');
 assert.equal(received.length,0,'Failed or empty recordings cannot replace the selected file');
 for(let i=1;i<=2;i++){
  await control.start();
  recorder.ondataavailable({data:new Blob(['chunk'],{type:'audio/mp4'})});
  control.stop();await recorder.onstop();
  assert.equal(phase,'idle');
  assert.equal(received.length,i,'Stop and re-record must each commit once');
  assert.equal(received[i-1].trackState,'ended');
  assert.equal(received[i-1].file.type,'audio/mp4');
  assert.equal(status,'ready');
 }
 await control.start();cleanup();
 assert.equal(track.readyState,'ended','Unmount must release capture');
 assert.equal(recorder.ondataavailable,null);
 assert.equal(received.length,2);
}

// A source-only check misses a stale route mapping or an older exported page.
if(process.argv.includes('--export')){
 const html=read('dist/index.html');
 const form=html.match(/<form\b[^>]*id="transcribe"[^>]*>[\s\S]*?<\/form>/)?.[0];
 assert.ok(form,'Exported homepage must include the transcription desk');
 assert.equal((html.match(/<form\b[^>]*id="transcribe"/g)||[]).length,1,'Export exactly one desk');
 assert.equal((form.match(/role="tablist"/g)||[]).length,1);
 assert.match(form,/data-decoded="false"/);
 assert.match(form,/role="tablist"/);
 const tabs=[...form.matchAll(/<button\b[^>]*role="tab"[^>]*>/g)].map(m=>m[0]);
 assert.equal(tabs.length,2);
 for(const [id,selected,tabIndex] of [['file','true','0'],['microphone','false','-1']]){
  const tab=tabs.find(tag=>tag.includes(`id="source-${id}"`))||'';
  assert.ok(tab.includes(`aria-selected="${selected}"`),id);
  assert.ok(tab.toLowerCase().includes(`tabindex="${tabIndex}"`),id);
  assert.ok(tab.includes('aria-controls="source-panel"'),id);
 }
 const panels=[...form.matchAll(/<div\b[^>]*role="tabpanel"[^>]*>/g)];
 assert.equal(panels.length,1);
 assert.match(panels[0][0],/id="source-panel"/);
 assert.match(panels[0][0],/aria-labelledby="source-file"/);
 assert.equal((form.match(/type="file"/g)||[]).length,1);
 assert.match(form,/id="recording-file"/);
 const panel=form.match(/<div\b[^>]*role="tabpanel"[^>]*>[\s\S]*?<\/div>/)?.[0]||'';
 assert.match(panel,/<label\b[^>]*for="recording-file"/);
 const picker=panel.match(/<input\b[^>]*type="file"[^>]*>/)?.[0]||'';
 assert.match(picker,/id="recording-file"/);
 assert.match(picker,/accept="audio\/\*,\.m4a,\.flac"/);
 assert.doesNotMatch(picker,/\bdisabled\b/);
 assert.equal((form.match(/<button\b[^>]*type="submit"/g)||[]).length,1);
 assert.equal((form.match(/<button\b/g)||[]).length,3,'Initial form has two tabs and one manual action');
 assert.match(form,/<button\b[^>]*id="source-file"[^>]*>Audio file<\/button>/);
 assert.match(form,/<button\b[^>]*id="source-microphone"[^>]*>Microphone<\/button>/);
 assert.doesNotMatch(form,retiredControls);
 assert.doesNotMatch(form,/<progress\b|desk-player|desk-file-summary|desk-exports|transcript-editor|data-record-microphone|discard recording|record again|choose the language spoken|transcription does not translate/i);
 for(const id of ['speech-model','recording-language']){
  const select=form.match(new RegExp(`<select\\b[^>]*id="${id}"[^>]*>`))?.[0];
  assert.ok(select,`Missing initial ${id}`);
  assert.doesNotMatch(select,/\bdisabled\b/);
 }
 assert.match(form,/id="speech-model"[\s\S]*id="recording-language"/);
 assert.match(form,/<option\b(?=[^>]*value="tiny")(?=[^>]*\bselected\b)[^>]*>Fast<\/option>/);
 assert.match(form,/<button\b(?=[^>]*type="submit")(?=[^>]*\bdisabled\b)[^>]*>/);
 assert.doesNotMatch(form,/data-record-microphone|type="radio"|<textarea|<audio|desk-output|transcript-format|try an example|editable passages|download txt|>copy<|recording-language-help|speech-model-help|up to [\d\s]+minutes/i);
 assert.match(form,/<option\b[^>]*value="small"[^>]*>Accurate<\/option>/);
 assert.match(html,/mailto:hello@audio2text\.co/);
 // A preview may use its own origin. A production export must never inherit
 // the preview fallback from the JSON configuration.
 if(process.env.NEXT_PUBLIC_BUILD_ENV==='production'){
  assert.match(html,/<link\b(?=[^>]*rel="canonical")(?=[^>]*href="https:\/\/audio2text\.co\/")[^>]*>/);
  assert.match(html,/<meta\b(?=[^>]*property="og:url")(?=[^>]*content="https:\/\/audio2text\.co\/")[^>]*>/);
 }
}

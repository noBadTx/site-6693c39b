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
assert.match(read('components/native/Home.tsx'),/<Desk\s*\/><Intro/);
assert.match(read('components/PageRenderer.tsx'),/<AnalyticsTags/);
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
assert.equal(canSubtitle([{start:0,end:0,text:'No interval'}]),false);
assert.equal(canSubtitle([{start:NaN,end:2,text:'Bad interval'}]),false);
const entry={rows:[rows[0]],draft:'Corrected'};
appendRows(entry,[rows[1],rows[2]]);
assert.equal(transcript(entry.rows,'txt',entry.draft),'Corrected\n第二句\nLast');
assert.match(transcript(entry.rows,'srt',entry.draft),/01:00:01,125 --> 01:00:05,500\nLast/);

// A source-only check misses a stale route mapping or an older exported page.
if(process.argv.includes('--export')){
 const html=read('dist/index.html');
 const form=html.match(/<form\b[^>]*id="transcribe"[^>]*>[\s\S]*?<\/form>/)?.[0];
 assert.ok(form,'Exported homepage must include the transcription desk');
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
 assert.match(form,/id="speech-model"[\s\S]*id="recording-language"/);
 assert.match(form,/<option\b(?=[^>]*value="tiny")(?=[^>]*\bselected\b)[^>]*>Fast<\/option>/);
 assert.match(form,/<button\b(?=[^>]*type="submit")(?=[^>]*\bdisabled\b)[^>]*>/);
 assert.doesNotMatch(form,/data-record-microphone|type="radio"|<textarea|<audio|desk-output|transcript-format|try an example|editable passages|download txt|>copy<|recording-language-help|speech-model-help|up to [\d\s]+minutes/i);
 assert.match(html,/mailto:hello@audio2text\.co/);
}

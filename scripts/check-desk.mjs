// Check the actual candidate tree, including configuration-only builds.
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
const read=path=>readFileSync(path,'utf8');
const desk=read('components/native/Desk.tsx');
const css=read('components/native/site.css');
const batch=read('lib/desk-batch.ts');
const media=read('lib/media-transcription.ts');
const mic=read('lib/use-microphone.ts');
const worker=read('scripts/media-runtime/worker.mjs');
const retired=/exampleRecording|exampleFile|loadExample|northanger|try (?:an? )?(?:example|sample)|data-shipsite-example|replay passage|editable passages will appear|segment-card|passage-card|desk-segments/i;
assert.doesNotMatch(desk+read('content/home.json'),retired);
for(const path of ['lib/northanger-example.ts','public/examples/northanger-abbey.wav'])assert.ok(!existsSync(path),path);
assert.match(read('components/native/Home.tsx'),/<Desk\s*\/><Intro/);
assert.match(read('components/PageRenderer.tsx'),/<AnalyticsTags/);
assert.equal(JSON.parse(read('lib/site-config.json')).contactEmail,'hello@audio2text.co');
assert.match(read('wrangler.toml').split('[env.production.vars]')[1]||'',/NEXT_PUBLIC_SITE_URL\s*=\s*"https:\/\/audio2text\.co"/);
for(const event of ['task_start','task_complete','edit','export'])assert.ok(desk.includes(`reportSiteEvent('${event}',`),`Missing ${event} dispatch`);
for(const token of [
 'source-choice',"useState<Source>('file')",'role="tablist"','role="tab"','aria-selected={source===option}',
 'aria-controls="source-panel"','tabIndex={source===option?0:-1}',"'ArrowLeft'","'ArrowRight'","'Home'","'End'",
 'onKeyDown={event=>navigateTabs(event,option)}','const locked=switching||busy||capturing',
 'useMicrophone(recording=>select([recording],true)','onClick={microphone.cancel}',
 'data-input="recording"','data-tool-input="recording"','data-jtbd-action="transcribe"',
 'multiple={limits.batch_limit>1}','limits.grouped_export','bundle(batch.current,entries,selectedFormat)',
 'beforeRecognize:n=>authorize(batch.current,entries,i,n,a)','resumeFrame:v.frame','appendRows(v,next);v.frame=end',
 'streaming:!!a&&a.plan!==\'free\'','active.current?.abort()','delete entry.draft',
 'id="speech-model"','value="tiny">Fast','value="small">Accurate','id="recording-language"',
 'value="srt" disabled={!timed}','current.draft=e.currentTarget.value','navigator.clipboard.writeText(text)',
 'new Blob([text]','application/x-subrip;charset=utf-8','text/plain;charset=utf-8'
])assert.ok(desk.includes(token),`Check Desk inheritance: missing ${token}`);
assert.doesNotMatch(desk,/type="radio"|name="audio-source"|rows\.map\s*\([^\n]*=>\s*<|contentEditable=|<textarea\b[^>]*placeholder=/i);
assert.equal((desk.match(/role="tabpanel"/g)||[]).length,1,'One shared input panel');
assert.equal((desk.match(/<textarea\b/g)||[]).length,1,'One full-width transcript editor');
assert.equal((desk.match(/<audio\b/g)||[]).length,1,'One whole-recording player');
assert.equal((desk.match(/await transcribe\(/g)||[]).length,1);
assert.equal((desk.match(/\brun\(\)/g)||[]).length,2,'Only the submit handler starts recognition');
assert.match(desk,/onSubmit=\{e=>\{e\.preventDefault\(\);void run\(\)\}\}/);
assert.match(desk,/source==='file'\?<label className="desk-picker"[\s\S]*<\/label>:<div className="desk-mic">/);
assert.match(desk,/role="tab"[^\n]*disabled=\{locked\}/);
assert.match(desk,/if\(capturing\)\{microphone\.stop\(\);return\}[\s\S]*void microphone\.start\(\)/);
assert.match(desk,/staged\.push\(await prepareRecording\([\s\S]*!window\.confirm\(ui\.microphoneReplace\)[\s\S]*await settle\(batch\.current,entries\)[\s\S]*items\.current=staged[\s\S]*releaseRecordings\(previous\)/);
assert.match(desk,/if\(!committed\)releaseRecordings\(staged\)/);
const tabs=desk.slice(desk.indexOf('function changeSource('),desk.indexOf('async function changeLanguage('));
assert.match(tabs,/if\(locked\|\|pending\.current\|\|active\.current\|\|next===source\)return/);
assert.doesNotMatch(tabs,/releaseRecordings|items\.current\s*=|\.rows\s*=|delete .*\.draft|setFormat\(|settle\(/);
assert.match(desk,/<audio ref=\{audio\} src=\{entry\.url\}/);
assert.match(desk,/onTimeUpdate=\{e=>setNow\(e\.currentTarget\.currentTime\)\}/);
assert.match(desk,/element\.currentTime=Number\(e\.currentTarget\.value\)/);
assert.match(desk,/if\(locked\)audio\.current\?\.pause\(\)/);
assert.match(desk,/<Player key=\{current\.url\} entry=\{current\} locked=\{locked\}/);
assert.match(desk,/hasResult&&<div className="desk-output">/);
assert.match(desk,/hasText&&<>[\s\S]*<pre\b[^>]*>\{text\}<\/pre>[\s\S]*className="desk-exports"/);
assert.match(batch,/items\.map\(v=>transcript\(v\.rows,format,v\.draft\)\)/);
assert.match(desk,/await transcribe\(v\.file,\{\s*model,language,signal:c\.signal/);
assert.match(media,/zh:'speechMandarin'/);
assert.match(media,/worker\.postMessage\(\{type,id,audio,model:o\.model,language:o\.language\}/);
assert.match(worker,/whisper-\$\{model\}/);
assert.match(worker,/language:data\.language,task:'transcribe',return_timestamps:true/);
assert.match(css,/\.source-choice/);
assert.match(css,/\.folio\.home\s*>\s*form\.desk\s*\{[^}]*width:100%[^}]*max-width:none[^}]*grid-template-columns:minmax\(0,1fr\)/);
assert.match(css,/\.desk \.desk-output\s*\{[^}]*width:100%/);
assert.match(css,/\.desk \.desk-output textarea\s*\{[^}]*width:100%[^}]*box-sizing:border-box/);
assert.match(css,/\.desk \.desk-preview pre\s*\{[^}]*white-space:pre-wrap[^}]*overflow-wrap:anywhere/);
assert.match(css,/@media\(max-width:520px\)[\s\S]*?\.desk \.desk-player\{grid-template-columns:auto minmax\(0,1fr\)/);
assert.match(css,/\.folio\.home\s*>\s*:is\(header,p,section,details\)\{--paragraph-measure:none\}/);

// Execute the repository's TypeScript, not a second implementation of its
// mapping or recording logic. Mock only the browser and imported boundaries.
function load(source,filename,imports,globals={}){
 const exports={};
 const code=ts.transpileModule(source,{fileName:filename,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 runInNewContext(code,{exports,require:name=>{
  assert.ok(Object.hasOwn(imports,name),`Unexpected dependency in ${filename}: ${name}`);
  return imports[name];
 },Blob,File,DOMException,AbortController,performance,...globals},{filename,timeout:3000});
 return exports;
}
const batchApi=load(batch,'lib/desk-batch.ts',{'./allowances':{}});
const {transcript,appendRows,canSubtitle}=batchApi;
const rows=[
 {start:1.234,end:3.567,text:'First'},
 {start:65.009,end:67.8,text:'第二句'},
 {start:3601.125,end:3605.5,text:'Last'}
];
const firstTime='00:00:01,234 --> 00:00:03,567';
const secondTime='00:01:05,009 --> 00:01:07,800';
const lastTime='01:00:01,125 --> 01:00:05,500';
assert.equal(transcript(rows),'First\n第二句\nLast');
assert.equal(transcript(rows,'srt'),`1\n${firstTime}\nFirst\n\n2\n${secondTime}\n第二句\n\n3\n${lastTime}\nLast\n`);
assert.equal(transcript(rows,'srt','First\nLast'),`1\n${firstTime}\nFirst\n\n2\n${lastTime}\nLast\n`);
assert.equal(transcript(rows,'srt','First\nMore\n第二句\nLast'),`1\n${firstTime}\nFirst\nMore\n\n2\n${secondTime}\n第二句\n\n3\n${lastTime}\nLast\n`);
const multiline=[{...rows[0],text:'First\ncontinued'},rows[1],rows[2]];
const original=JSON.stringify(multiline);
assert.equal(transcript(multiline,'srt','First\ncontinued\n修订\nLast'),`1\n${firstTime}\nFirst\ncontinued\n\n2\n${secondTime}\n修订\n\n3\n${lastTime}\nLast\n`);
assert.equal(transcript(multiline,'srt','Edited\ncontinued\nnew line\n第二句\nFinal'),`1\n${firstTime}\nEdited\ncontinued\nnew line\n\n2\n${secondTime}\n第二句\n\n3\n${lastTime}\nFinal\n`);
assert.equal(transcript(multiline,'txt','Edited\r\ncontinued\n\n中文\nFinal'),'Edited\ncontinued\n\n中文\nFinal');
assert.equal(JSON.stringify(multiline),original,'Editing must not mutate recognition intervals');
assert.equal(transcript(rows,'srt','Merged transcript'),'1\n00:00:01,234 --> 01:00:05,500\nMerged transcript\n');
assert.equal(transcript(rows,'srt','  \n  '),'');
assert.equal(canSubtitle([]),false);
for(const [start,end] of [[-1,2],[1,1.0001],[0,0],[NaN,2]])assert.equal(canSubtitle([{start,end,text:'Invalid'}]),false);
assert.throws(()=>transcript([{start:1,end:1,text:'Untimed'}],'srt'),/Real subtitle timing is unavailable/);
const resumed={rows:[rows[0]],draft:'Corrected\ncontinuation'};
appendRows(resumed,[rows[0],{...rows[1],text:'第二句\r\n后文'},rows[2]]);
assert.equal(resumed.rows.length,3,'A replayed checkpoint must not duplicate a cue');
assert.equal(transcript(resumed.rows,'txt',resumed.draft),'Corrected\ncontinuation\n第二句\n后文\nLast');
assert.equal(transcript(resumed.rows,'srt',resumed.draft),`1\n${firstTime}\nCorrected\ncontinuation\n\n2\n${secondTime}\n第二句\n后文\n\n3\n${lastTime}\nLast\n`);

// Drive the actual Desk handlers with a small hook/JSX harness. Recognition
// is deliberately simulated here; this does not certify a browser model run.
{
 const slots=[];let cursor=0,nodes=[],clipboard='',download,confirm=true,confirmations=0,created=0;
 const released=[],checkpoints=[];
 const state=initial=>{
  const at=cursor++;
  if(!(at in slots))slots[at]=initial;
  return [slots[at],next=>{slots[at]=typeof next==='function'?next(slots[at]):next}];
 };
 const react={useState:state,useRef:initial=>state({current:initial})[0],useReducer:()=>[0,()=>{}],useEffect:()=>{}};
 const jsx=(type,props)=>({type,props});
 const allowances={plans:{free:{batch_limit:1,recording_minutes:120,grouped_export:false}},readAccount:async()=>null};
 const recognition=async(_file,options)=>{
  checkpoints.push(options.resumeFrame);
  if(!options.resumeFrame){
   options.onChunk([rows[0]],64000);
   await new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true}));
  }else options.onChunk([rows[1],rows[2]],57688000);
 };
 const {default:Desk}=load(desk,'components/native/Desk.tsx',{
  react,'react/jsx-runtime':{jsx,jsxs:jsx},
  '../../lib/media-transcription':{speechLanguages:{en:'speechEnglish',zh:'speechMandarin'},transcribe:recognition},
  '../../lib/desk-batch':{...batchApi,save:(blob,name)=>{download={blob,name}}},
  '../../lib/allowances':allowances,'../../lib/ui-strings':{uiStringsFor:()=>({loadingSpeech:'Loading'})},
  '../../lib/use-microphone':{useMicrophone:()=>({phase:'idle'})},'../../lib/site-events':{reportSiteEvent:()=>{}}
 },{
  OfflineAudioContext:class{async decodeAudioData(data){if(!data.valid)throw Error('Invalid');return {duration:3606,length:57696000}}},
  URL:{createObjectURL:()=>`blob:test-${++created}`,revokeObjectURL:url=>released.push(url)},
  window:{confirm:()=>{confirmations++;return confirm}},crypto:{randomUUID:()=>`batch-${created}`},
  navigator:{clipboard:{writeText:async text=>{clipboard=text}}}
 });
 function visit(node){
  if(Array.isArray(node)){node.forEach(visit);return}
  if(!node||typeof node!=='object'||!node.props)return;
  nodes.push(node);visit(node.props.children);
 }
 function render(){cursor=0;nodes=[];visit(Desk())}
 const byId=id=>nodes.find(n=>n.props.id===id)?.props;
 const button=label=>nodes.find(n=>n.type==='button'&&[n.props.children].flat().some(child=>child===label))?.props;
 const flush=async()=>{await new Promise(resolve=>setImmediate(resolve));render()};
 const pick=async files=>{byId('recording-file').onChange({currentTarget:{files,value:'selected'}});await flush()};
 const submit=async()=>{byId('transcribe').onSubmit({preventDefault(){}});await flush()};
 const sample=valid=>({name:'voice.wav',size:1024,arrayBuffer:async()=>({valid})});
 render();assert.equal(byId('source-file')['aria-selected'],true);
 assert.equal(byId('transcript-editor'),undefined);assert.equal(button('Copy'),undefined);
 await pick([sample(true)]);assert.equal(checkpoints.length,0,'Selecting audio must not run recognition');
 assert.equal(byId('transcribe')['data-decoded'],true);
 await submit();assert.equal(byId('source-file').disabled,true);assert.equal(byId('source-microphone').disabled,true);
 button('Stop').onClick();await flush();
 const edit='Corrected\ncontinuation';
 byId('transcript-editor').onChange({currentTarget:{value:edit}});render();
 assert.equal(byId('transcript-preview').children,edit);
 byId('source-microphone').onClick();render();
 assert.equal(byId('recording-file'),undefined);assert.equal(byId('transcript-editor').value,edit);
 byId('source-file').onClick();render();
 await pick([]);await pick([sample(false)]);
 assert.equal(confirmations,0,'Do not ask to discard work before decoding succeeds');
 confirm=false;await pick([sample(true)]);
 assert.equal(confirmations,1);assert.deepEqual(released,['blob:test-2']);
 assert.equal(byId('transcript-editor').value,edit);
 await submit();assert.deepEqual(checkpoints,[0,64000]);
 assert.equal(byId('transcript-editor').value,edit+'\n第二句\nLast');
 const finalDraft='更正\ncontinuation\n第二句\nFinal';
 byId('transcript-editor').onChange({currentTarget:{value:finalDraft}});render();
 for(const format of ['txt','srt','txt']){
  byId('transcript-format').onChange({currentTarget:{value:format}});render();
  const preview=byId('transcript-preview').children;
  assert.equal(byId('transcript-editor').value,finalDraft);
  assert.equal(preview,format==='txt'?finalDraft:`1\n${firstTime}\n更正\ncontinuation\n\n2\n${secondTime}\n第二句\n\n3\n${lastTime}\nFinal\n`);
  button('Copy').onClick();button('Download ').onClick();await flush();
  assert.equal(clipboard,preview);assert.equal(await download.blob.text(),preview);
  assert.equal(download.name,`voice.${format}`);assert.match(download.blob.type,/charset=utf-8/);
 }
 confirm=true;await pick([sample(true)]);
 assert.equal(byId('transcript-editor'),undefined);assert.equal(button('Copy'),undefined);
 assert.deepEqual(released,['blob:test-2','blob:test-1']);
}

// Exercise the real microphone hook with controlled permissions and recorder
// events, including late permission grants, errors, disposal and repeated takes.
{
 let phase,cleanup,track,recorder,status,denied=false;
 const received=[];
 const react={
  useRef:current=>({current}),useState:initial=>{phase=initial;return [initial,next=>{phase=next}]},
  useEffect:effect=>{cleanup=effect()}
 };
 class Recorder{
  static isTypeSupported(type){return type==='audio/mp4'}
  constructor(_stream,options){this.mimeType=options.mimeType;this.state='inactive';recorder=this}
  start(){this.state='recording'}
  stop(){this.state='inactive'}
 }
 const mediaDevices={getUserMedia:async()=>{
  if(denied)throw new DOMException('Denied','NotAllowedError');
  const current={readyState:'live',stop(){this.readyState='ended'}};
  track=current;return {getTracks:()=>[current],getAudioTracks:()=>[current]};
 }};
 const labels={microphoneFile:'Mic',microphoneReady:'ready',microphoneEmpty:'empty',microphoneUnavailable:'unavailable',microphoneDenied:'denied'};
 const {useMicrophone}=load(mic,'lib/use-microphone.ts',{react,'./ui-strings':{uiStringsFor:()=>labels}},{
  navigator:{mediaDevices},MediaRecorder:Recorder,setTimeout:()=>1,clearTimeout:()=>{}
 });
 const control=useMicrophone(async file=>{received.push({file,trackState:track.readyState});return true},message=>{status=message},60);
 const pending=control.start();assert.equal(phase,'requesting');control.stop();await pending;
 assert.equal(phase,'idle');assert.equal(track.readyState,'ended','Late permission grants must release their tracks');
 denied=true;await control.start();denied=false;
 assert.equal(phase,'idle');assert.equal(status,'denied');assert.equal(received.length,0);
 await control.start();assert.equal(phase,'recording');
 const discarded=recorder;control.cancel();
 assert.equal(phase,'idle');assert.equal(discarded.state,'inactive');assert.equal(discarded.onstop,null);
 assert.equal(track.readyState,'ended');
 await control.start();recorder.onerror();
 assert.equal(phase,'idle');assert.equal(track.readyState,'ended');assert.equal(status,'unavailable');
 await control.start();control.stop();assert.equal(phase,'finishing');await recorder.onstop();
 assert.equal(status,'empty');assert.equal(received.length,0,'Empty or failed recordings cannot replace previous audio');
 for(let i=1;i<=2;i++){
  await control.start();recorder.ondataavailable({data:new Blob(['chunk'],{type:'audio/mp4'})});
  const finish=recorder.onstop;control.stop();await finish();await finish();
  assert.equal(phase,'idle');assert.equal(received.length,i,'Each recording must commit exactly once');
  assert.equal(received[i-1].trackState,'ended');assert.equal(received[i-1].file.type,'audio/mp4');assert.equal(status,'ready');
 }
 await control.start();cleanup();
 assert.equal(track.readyState,'ended');assert.equal(recorder.ondataavailable,null);assert.equal(received.length,2);
}

// A source-only check misses a stale route mapping or an older exported page.
if(process.argv.includes('--export')){
 const html=read('dist/index.html');
 const form=html.match(/<form\b[^>]*id="transcribe"[^>]*>[\s\S]*?<\/form>/)?.[0];
 assert.ok(form,'Exported homepage must include the transcription desk');
 assert.equal((html.match(/<form\b[^>]*id="transcribe"/g)||[]).length,1);
 assert.match(form,/data-decoded="false"/);
 assert.equal((form.match(/role="tablist"/g)||[]).length,1);
 const tabs=[...form.matchAll(/<button\b[^>]*role="tab"[^>]*>/g)].map(m=>m[0]);
 assert.equal(tabs.length,2);
 for(const [i,source] of ['file','microphone'].entries()){
  const tab=tabs.find(tag=>tag.includes(`id="source-${source}"`));
  assert.ok(tab,`Missing ${source} tab`);assert.match(tab,/aria-controls="source-panel"/);
  assert.ok(tab.includes(`aria-selected="${i===0}"`));assert.match(tab,i===0?/tabindex="0"/i:/tabindex="-1"/i);
  assert.doesNotMatch(tab,/\bdisabled\b/);
 }
 assert.match(form,/<button\b[^>]*id="source-file"[^>]*>Audio file<\/button>/);
 assert.match(form,/<button\b[^>]*id="source-microphone"[^>]*>Microphone<\/button>/);
 assert.equal((form.match(/role="tabpanel"/g)||[]).length,1);
 const panel=form.match(/<div\b[^>]*role="tabpanel"[^>]*>[\s\S]*?<\/div>/)?.[0]||'';
 assert.match(panel,/id="source-panel"/);assert.match(panel,/aria-labelledby="source-file"/);
 assert.match(panel,/<label\b[^>]*for="recording-file"/);
 assert.equal((form.match(/type="file"/g)||[]).length,1);
 const picker=panel.match(/<input\b[^>]*type="file"[^>]*>/)?.[0]||'';
 assert.match(picker,/id="recording-file"/);assert.match(picker,/accept="audio\/\*,\.m4a,\.flac"/);
 assert.doesNotMatch(picker,/\bdisabled\b/);
 assert.equal((form.match(/<button\b/g)||[]).length,3,'Initially show two tabs and one manual action');
 assert.equal((form.match(/<button\b[^>]*type="submit"/g)||[]).length,1);
 assert.match(form,/<button\b(?=[^>]*type="submit")(?=[^>]*\bdisabled\b)[^>]*>/);
 assert.match(form,/id="speech-model"[\s\S]*id="recording-language"/);
 assert.match(form,/<option\b(?=[^>]*value="tiny")(?=[^>]*\bselected\b)[^>]*>Fast<\/option>/);
 assert.match(form,/<option\b[^>]*value="small"[^>]*>Accurate<\/option>/);
 assert.match(form,/<option\b[^>]*value="zh"[^>]*>/);
 assert.doesNotMatch(form,retired);
 assert.doesNotMatch(form,/data-record-microphone|type="radio"|<textarea|<audio|<progress|desk-player|desk-file-summary|desk-output|desk-exports|transcript-format|transcript-preview|download txt|>copy</i);
}

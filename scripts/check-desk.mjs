// Check the actual candidate tree, including configuration-only builds.
// These are offline repository contracts, not browser, device or inference QA.
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { compileFunction, createContext } from 'node:vm';
import ts from 'typescript';

const read = path => readFileSync(path, 'utf8');
const desk = read('components/native/Desk.tsx');
const css = read('components/native/site.css');
assert.doesNotMatch(desk + read('content/home.json'), /exampleRecording|exampleFile|loadExample|northanger|try an example recording/i);
for (const path of ['lib/northanger-example.ts','public/examples/northanger-abbey.wav']) assert.ok(!existsSync(path), path);
assert.match(read('components/native/Home.tsx'), /<Desk\s*\/>/);
assert.match(read('components/PageRenderer.tsx'), /<AnalyticsTags/);
assert.equal(JSON.parse(read('lib/site-config.json')).contactEmail, 'hello@audio2text.co');
assert.match(read('wrangler.toml').split('[env.production.vars]')[1] || '', /NEXT_PUBLIC_SITE_URL\s*=\s*"https:\/\/audio2text\.co"/);
assert.match(css, /\.home\s+\.source-choice\s+\[role=tab\]\s*\{[^}]*display\s*:\s*flex/);
assert.match(css, /\.home\s+\.desk-input\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/);
for (const selector of ['.folio.home form.desk', '.home .desk .desk-output', '.home .desk textarea.desk-editor']) {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim().endsWith(selector));
  assert.ok(rules.some(m => /(?:^|;)\s*width\s*:\s*100%\s*(?:;|$)/.test(m[2])), `${selector} must use the full article width`);
  for (const [, , body] of rules) assert.doesNotMatch(body, /(?:^|;)\s*(?:max-)?width\s*:\s*(?!100%)[0-9.]+(?:px|rem|ch|%)/, `${selector} must not narrow on mobile`);
}

// Compile the candidate modules, not copied versions of their algorithms. Only
// explicit imports and local boundary doubles are available; no network/model IO.
const urls = new Map(), downloads = [], copies = [], events = [], jobs = [];
let serial = 0, confirmReplacement = true, grantMicrophone, recorder;
const context = createContext({
  Blob, File, AbortController, DOMException,
  crypto: {randomUUID: () => `batch-${++serial}`},
  performance: {now: () => 1000},
  setTimeout: () => 1, clearTimeout: () => {},
  window: {confirm: () => confirmReplacement},
  navigator: {
    clipboard: {writeText: async value => { copies.push(value); }},
    mediaDevices: {getUserMedia: constraints => {
      assert.equal(constraints.audio, true);
      return new Promise(resolve => { grantMicrophone = resolve; });
    }},
  },
  URL: {
    createObjectURL(blob) { const url = `blob:desk-${++serial}`; urls.set(url, blob); return url; },
    revokeObjectURL(url) { urls.delete(url); },
  },
  document: {
    body: {appendChild() {}},
    createElement(tag) {
      assert.equal(tag, 'a');
      return {click() { downloads.push({name: this.download, blob: urls.get(this.href)}); }, remove() {}};
    },
  },
  // Exercise validateRecording, including a plausible audio file that cannot decode.
  OfflineAudioContext: class {
    async decodeAudioData(data) {
      if (new Uint8Array(data)[0] !== 42) throw Error('Undecodable fixture');
      return {length: 1008000, duration: 63};
    }
  },
  MediaRecorder: class {
    static isTypeSupported(type) { return type === 'audio/mp4'; }
    constructor(stream, options) { this.stream = stream; this.mimeType = options.mimeType; recorder = this; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; }
  },
  h, Fragment: 'fragment',
});
function load(path, imports = {}) {
  const source = ts.transpileModule(read(path), {fileName: path, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment',
  }}).outputText;
  const exports = {};
  compileFunction(source, ['require', 'exports'], {filename: path, parsingContext: context})(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected dependency in offline Desk check: ${name}`);
    return imports[name];
  }, exports);
  return exports;
}
const strings = load('lib/ui-strings.ts');
const ui = strings.uiStringsFor('en');
const allowances = {plans: {free: {batch_limit: 1, recording_minutes: 30}}, readAccount: async () => null};
const batch = load('lib/desk-batch.ts', {'./allowances': allowances});
const media = load('lib/media-transcription.ts', {'./ui-strings': strings});

// The expected bytes are independent of the production formatter, including
// non-zero starts, gaps, millisecond precision and a cue crossing one minute.
const rows = [
  {start: 1.125, end: 3.375, text: '你好'},
  {start: 59.875, end: 61.005, text: '最后一句'},
];
const expectedSrt = (first, last) => `1\n00:00:01,125 --> 00:00:03,375\n${first}\n\n2\n00:00:59,875 --> 00:01:01,005\n${last}`;
assert.equal(batch.transcript(rows), '你好\n最后一句');
assert.equal(batch.subtitles(rows), expectedSrt('你好', '最后一句'));
assert.equal(batch.subtitles([]), null);
assert.equal(batch.subtitles([{start: 3, end: 3, text: 'bad'}]), null);
const corrected = batch.editTranscript({rows}, '你好，世界\n修订后的结尾');
assert.equal(batch.subtitles(corrected), expectedSrt('你好，世界', '修订后的结尾'));
const merged = batch.editTranscript({rows}, '合并后的正文');
assert.equal(batch.subtitles(merged), '1\n00:00:01,125 --> 00:01:01,005\n合并后的正文');
const revised = expectedSrt('你好，世界', '字幕修订');
assert.equal(batch.transcript(batch.editSubtitles(corrected, revised)), '你好，世界\n字幕修订');
for (const invalid of ['你好，世界\n字幕修订', revised.replace('59,875', '58,875'), revised.replace('2\n00:', '3\n00:')]) {
  assert.equal(batch.editSubtitles(corrected, invalid), undefined, 'Do not invent or silently change cue times/numbers');
}
assert.equal(batch.transcript(rows), '你好\n最后一句', 'Edits must not mutate recognition rows');

// A small hook/JSX driver exercises the real Desk event handlers. Re-render at
// explicit event boundaries; only the media device, decoder and inference are fixtures.
const slots = [], effects = [];
let cursor = 0, tree, player, focused;
function useRef(initial) { return slots[cursor++] ??= {current: initial}; }
function useState(initial) {
  const slot = useRef(initial);
  return [slot.current, value => { slot.current = typeof value === 'function' ? value(slot.current) : value; }];
}
const hooks = {
  useRef, useState,
  useReducer(reduce, initial) {
    const [state, set] = useState(initial);
    return [state, action => set(previous => reduce(previous, action))];
  },
  useEffect(fn, deps) {
    const slot = useRef(null);
    if (slot.current && deps && deps.length === slot.current.deps.length && deps.every((v, i) => Object.is(v, slot.current.deps[i]))) return;
    effects.push(() => { slot.current?.cleanup?.(); slot.current = {deps: deps ?? [], cleanup: fn()}; });
  },
};
function h(type, props, ...children) {
  return {type, p: props ?? {}, children: children.flat(Infinity).filter(v => v != null && typeof v !== 'boolean')};
}
function nodes(root = tree) { return typeof root === 'object' ? [root, ...root.children.flatMap(nodes)] : []; }
function text(node) { return typeof node === 'object' ? node.children.map(text).join(' ').replace(/\s+/g, ' ').trim() : String(node); }
function all(type, root = tree) { return nodes(root).filter(n => n.type === type); }
function one(list, label) { assert.equal(list.length, 1, `Expected exactly one ${label}`); return list[0]; }
const role = (name, root = tree) => one(nodes(root).filter(n => n.p.role === name), name);
const group = (name, root = tree) => one(nodes(root).filter(n => n.p.className?.split(/\s+/).includes(name)), name);
const input = type => one(all('input').filter(n => n.p.type === type), `${type} input`);
const button = label => one(all('button').filter(n => text(n) === label), `${label} button`);
const submit = () => one(all('button').filter(n => n.p.type === 'submit'), 'manual transcription action');
const panel = () => role('tabpanel');
const tabs = () => nodes(role('tablist')).filter(n => n.p.role === 'tab');
const editor = () => one(all('textarea'), 'whole transcript editor');
// Load the real microphone hook after its React dependency is initialized.
// Both modules must share the same hook slots and render lifecycle.
const microphone = load('lib/use-microphone.ts', {
  react: hooks,
  './ui-strings': strings,
});
const Desk = load('components/native/Desk.tsx', {
  react: hooks,
  '../../lib/desk-batch': batch,
  '../../lib/ui-strings': strings,
  '../../lib/use-microphone': microphone,
  '../../lib/allowances': allowances,
  '../../lib/site-events': {reportSiteEvent: (name, data) => events.push([name, data])},
  '../../lib/media-transcription': {...media, transcribe(file, options) {
    return new Promise((resolve, reject) => {
      jobs.push({file, options, resolve});
      options.signal.addEventListener('abort', () => reject(Error('Stopped')), {once: true});
    });
  }},
}).default;
function render() {
  cursor = 0;
  tree = Desk();
  for (const {type, p} of nodes()) {
    if (typeof p.ref === 'function') p.ref({focus() { focused = p.id; }});
    if (type === 'audio' && p.ref) {
      if (!player || player.key !== p.key) player = {
        key: p.key, paused: true, currentTime: 0, duration: 63, plays: 0, pauses: 0,
        async play() { this.paused = false; this.plays++; },
        pause() { this.paused = true; this.pauses++; },
        removeAttribute(name) { delete this[name]; }, load() {},
      };
      p.ref.current = player;
    }
  }
  if (effects.length) { for (const effect of effects.splice(0)) effect(); render(); }
}
async function flush() { await new Promise(resolve => setImmediate(resolve)); render(); }
async function click(label) {
  const action = button(label);
  assert.ok(!action.p.disabled, `${label} should be available`);
  await action.p.onClick({preventDefault() {}});
  await flush();
}
function checkSource(selected) {
  const list = tabs(), radios = all('input').filter(n => n.p.name === 'audio-source');
  assert.equal(list.length, 2);
  assert.equal(radios.length, 2);
  assert.equal(panel(), group('desk-input'));
  assert.ok(panel().p.id);
  for (const [i, source] of ['file', 'microphone'].entries()) {
    const active = source === selected, tab = list[i].p;
    assert.equal(radios[i].p.type, 'radio');
    assert.equal(radios[i].p.value, source);
    assert.equal(radios[i].p.checked, active);
    assert.equal(tab['aria-selected'], active);
    assert.equal(tab.tabIndex, active ? 0 : -1);
    assert.equal(tab['aria-controls'], panel().p.id);
    if (active) assert.equal(tab.id, panel().p['aria-labelledby']);
  }
  const files = all('input').filter(n => n.p.type === 'file');
  const mics = all('button').filter(n => n.p['data-record-microphone']);
  assert.equal(files.length, selected === 'file' ? 1 : 0);
  assert.equal(mics.length, selected === 'microphone' ? 1 : 0);
  assert.ok(nodes(panel()).includes(files[0] ?? mics[0]), 'Only the selected input belongs in the shared panel');
}
function keyTab(key, expected) {
  let prevented = false;
  tabs().find(n => n.p['aria-selected']).p.onKeyDown({key, preventDefault() { prevented = true; }});
  render();
  assert.ok(prevented, `Handle ${key} on the tablist`);
  checkSource(expected);
  assert.equal(focused, panel().p['aria-labelledby']);
}
function checkLocked() {
  assert.ok(tabs().every(n => n.p['aria-disabled'] && n.p.tabIndex === -1));
  assert.ok(all('input').every(n => n.p.disabled), 'Input, source and seek controls must lock');
  assert.equal(all('select').length, 2);
  assert.ok(all('select').every(n => n.p.disabled), 'Model and language must lock');
  assert.ok(submit().p.disabled);
  assert.ok(all('textarea').every(n => n.p.readOnly));
  assert.ok(all('button').filter(n => !n.p['data-record-microphone'] && text(n) !== 'Stop').every(n => n.p.disabled), 'Conflicting actions must lock');
}
function noResult() {
  assert.equal(all('textarea').length, 0);
  assert.ok(!nodes().some(n => n.p.className?.split(/\s+/).some(c => ['desk-output','draft','desk-export'].includes(c))));
  assert.ok(!all('button').some(n => /^(Copy|Download TXT|Download SRT|TXT|SRT)$/.test(text(n))));
}
function checkEditor(format, value) {
  const output = group('desk-output'), field = editor(), controls = group('desk-export', output);
  assert.equal(field.p.value, value, `${format} editor must show the current export payload`);
  assert.equal(field.p['aria-label'], format === 'TXT' ? ui.transcriptEditor : ui.subtitleEditor);
  assert.equal(field, group('desk-editor', output));
  assert.equal(output.children[0], field, 'One full-width editor, not a list of passage cards');
  assert.equal(output.children.at(-1), controls, 'Format and export actions belong below the editor');
  assert.equal(output.children.length, 2, 'No separate segment cards or parallel subtitle preview');
  assert.equal(text(output), `TXT SRT Copy Download ${format}`);
  assert.ok(!nodes().some(n => n.p.className?.split(/\s+/).some(c => ['draft','desk-columns'].includes(c))));
  assert.equal(button(format).p['aria-pressed'], true);
  assert.equal(button(format === 'TXT' ? 'SRT' : 'TXT').p['aria-pressed'], false);
}
function edit(value) {
  assert.ok(!editor().p.readOnly);
  editor().p.onChange({currentTarget: {value}});
  render();
}
async function checkPayload(format, expected) {
  checkEditor(format, expected);
  const beforeCopy = copies.length, beforeDownload = downloads.length;
  await click('Copy');
  await click(`Download ${format}`);
  assert.equal(copies.length, beforeCopy + 1);
  assert.equal(downloads.length, beforeDownload + 1);
  const {name, blob} = downloads.at(-1);
  assert.equal(name, `clip.${format.toLowerCase()}`);
  assert.equal(blob.type, format === 'TXT' ? 'text/plain;charset=utf-8' : 'application/x-subrip;charset=utf-8');
  assert.equal(copies.at(-1), expected, 'Clipboard must use the edited value');
  assert.equal(await blob.text(), copies.at(-1), 'Downloaded bytes and clipboard must agree');
}

render();
assert.equal(tree.type, 'form');
assert.equal(tree.p.id, 'transcribe');
assert.equal(tree.p['data-tool-id'], 'transcribe');
checkSource('file');
noResult();
assert.equal(input('file').p['aria-label'], 'Choose audio file');
assert.ok(submit().p.disabled);
assert.equal(all('select')[0].p.value, 'tiny');
assert.equal(all('select')[1].p.value, 'en');
// Compare only the tool's idle copy, not unrelated homepage article text.
const idleCopy = `Audio file Microphone Model Fast Accurate Recording language English Mandarin Chinese Spanish French ${ui.modelHint} Transcribe`;
assert.equal(text(tree), idleCopy, 'No legacy heading, upload, duration, example or language instructions');
assert.equal(all('h2').length + all('h3').length, 0);
keyTab('ArrowRight', 'microphone');
assert.equal(text(tree), idleCopy.replace('Microphone Model', 'Microphone Record with microphone Model'), 'No legacy microphone prompt');
keyTab('ArrowLeft', 'file');
keyTab('End', 'microphone');
keyTab('Home', 'file');

// A source-only check misses a stale route mapping or an older exported page.
if (process.argv.includes('--export')) {
  const forms = read('dist/index.html').match(/<form\b[^>]*id="transcribe"[^>]*>[\s\S]*?<\/form>/g) ?? [];
  const form = one(forms, 'exported homepage transcription desk');
  const tags = [...form.matchAll(/<[a-z][\w-]*\b[^>]*>/gi)].map(m => m[0]);
  const sources = tags.filter(tag => /^<input\b/.test(tag) && tag.includes('name="audio-source"') && tag.includes('type="radio"'));
  assert.equal(sources.length, 2);
  assert.match(sources.find(tag => tag.includes('value="file"')) || '', /\bchecked\b/);
  assert.ok(sources.some(tag => tag.includes('value="microphone"') && !tag.includes('checked')));
  one(tags.filter(tag => tag.includes('role="tablist"')), 'exported tablist');
  const exportedPanel = one(tags.filter(tag => tag.includes('role="tabpanel"')), 'exported shared panel');
  assert.ok(exportedPanel.includes(`id="${panel().p.id}"`) && exportedPanel.includes(`aria-labelledby="${panel().p['aria-labelledby']}"`));
  const exportedTabs = tags.filter(tag => tag.includes('role="tab"'));
  assert.equal(exportedTabs.length, 2);
  for (const [i, tab] of exportedTabs.entries()) {
    assert.ok(tab.includes(`id="${tabs()[i].p.id}"`) && tab.includes(`aria-controls="${panel().p.id}"`));
    assert.ok(tab.includes(`aria-selected="${i === 0}"`));
    assert.ok(tab.toLowerCase().includes(`tabindex="${i === 0 ? 0 : -1}"`));
  }
  const file = one(tags.filter(tag => /^<input\b/.test(tag) && tag.includes('type="file"')), 'exported file picker');
  assert.ok(file.includes('aria-label="Choose audio file"') && !/\bhidden\b/.test(file));
  assert.ok(form.indexOf(exportedPanel) < form.indexOf(file));
  assert.match(one(tags.filter(tag => /^<button\b/.test(tag) && tag.includes('type="submit"')), 'exported manual action'), /\bdisabled\b/);
  assert.doesNotMatch(form, /try an example|download txt|>copy<|data-record-microphone|<textarea\b|desk-output|desk-columns|class="draft"|<h[1-6]\b/i);
  assert.equal(form.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), idleCopy, 'Exported idle tool must match V4 without old prompts');
}

const audioFile = (name, byte = 42) => new File([Uint8Array.of(byte)], name, {type: 'audio/wav'});
async function pick(...files) {
  const target = {files, value: 'chosen'};
  input('file').p.onChange({currentTarget: target});
  assert.equal(target.value, '', 'Allow reselecting the same file');
  render();
  if (files.length) checkLocked();
  await flush();
}
async function start() {
  const before = jobs.length;
  assert.ok(!submit().p.disabled);
  let prevented = false;
  tree.p.onSubmit({preventDefault() { prevented = true; }});
  await flush();
  assert.ok(prevented);
  assert.equal(jobs.length, before + 1, 'Manual submit must start exactly one transcription');
  checkLocked();
  return jobs.at(-1);
}
const clip = audioFile('clip.wav');
await pick(clip);
noResult();
assert.equal(jobs.length, 0, 'Choosing a file must not auto-transcribe');
assert.equal(urls.get(player.src), clip, 'Playback must use the entire selected recording');
assert.equal(one(all('audio'), 'audio element'), one(all('audio', panel()), 'shared player'));
const audioEvent = name => { one(all('audio'), 'audio element').p[name]({currentTarget: player}); render(); };
audioEvent('onLoadedMetadata');
assert.equal(input('range').p.max, 63);
await click('Play');
assert.equal(player.plays, 1);
audioEvent('onPlay');
player.currentTime = 32.75;
audioEvent('onTimeUpdate');
assert.equal(input('range').p.value, 32.75, 'Progress must follow the media clock');
input('range').p.onChange({currentTarget: {valueAsNumber: 60.25}});
assert.equal(player.currentTime, 60.25, 'Seeking must update the media element');
const pauses = player.pauses;
await click('Pause');
assert.equal(player.pauses, pauses + 1);
audioEvent('onPause');
assert.equal(jobs.length, 0, 'Playback must not auto-transcribe');

const first = await start();
assert.equal(first.file, clip);
assert.equal(first.options.model, 'tiny');
assert.equal(first.options.language, 'en');
assert.equal(first.options.resumeFrame, 0);
noResult();
first.options.onChunk(rows.slice(0, 1), 64000, 1008000);
render();
checkLocked();
await click('Stop');
assert.ok(first.options.signal.aborted);
assert.equal(text(submit()), 'Continue');
const resumed = await start();
assert.equal(resumed.options.resumeFrame, 64000);
resumed.options.onChunk(rows.slice(1), 1008000, 1008000);
resumed.resolve();
await flush();
for (const name of ['task_start', 'task_complete']) assert.ok(events.some(([event, data]) => event === name && data.tool === 'transcribe'), `Missing ${name} telemetry`);
checkEditor('TXT', '你好\n最后一句');
edit('你好，世界\n修订后的结尾');
await checkPayload('TXT', '你好，世界\n修订后的结尾');
await click('SRT');
checkEditor('SRT', expectedSrt('你好，世界', '修订后的结尾'));
edit('你好，世界\n字幕修订');
assert.equal(editor().p['aria-invalid'], true, 'A subtitle editor cannot accept a transcript without timecodes');
assert.ok(button('Copy').p.disabled && button('Download SRT').p.disabled && button('TXT').p.disabled);
edit(revised);
await checkPayload('SRT', revised);
await click('TXT');
await checkPayload('TXT', '你好，世界\n字幕修订');
await click('SRT');
const originalUrl = player.src;
function preserved() {
  assert.equal(player.src, originalUrl);
  assert.equal(urls.get(originalUrl), clip, 'Do not dispose the previous recording before replacement commits');
  checkEditor('SRT', revised);
  assert.ok(submit().p.disabled, 'The completed entry must remain complete');
}
await pick();
preserved();
await pick(audioFile('broken.wav', 0));
assert.equal(text(role('status')), ui.invalidRecording);
preserved();
confirmReplacement = false;
await pick(audioFile('declined.wav'));
preserved();
confirmReplacement = true;
keyTab('End', 'microphone');
preserved();
keyTab('Home', 'file');
preserved();
const replacement = audioFile('replacement.wav');
await pick(replacement);
noResult();
assert.equal(urls.get(player.src), replacement);
assert.ok(!urls.has(originalUrl), 'Release the previous playback URL after a valid replacement');
assert.equal(jobs.length, 2, 'Replacement must wait for explicit transcription');
const fresh = await start();
assert.equal(fresh.file, replacement);
assert.equal(fresh.options.resumeFrame, 0);
fresh.options.onChunk([{start: 2, end: 4, text: '新录音'}], 1008000, 1008000);
fresh.resolve();
await flush();
checkEditor('TXT', '新录音');

// Drive the production microphone hook through permission, cancellation,
// recording, finishing and re-recording. Device bytes are deterministic fixtures.
keyTab('End', 'microphone');
await click(ui.microphoneStart);
checkLocked();
let released = 0;
const stream = {getTracks: () => [{stop() { released++; }}]};
await click(ui.microphoneCancel);
grantMicrophone(stream);
await flush();
assert.equal(released, 1, 'Late permission after cancellation must release its stream');
checkEditor('TXT', '新录音');
await click(ui.microphoneStart);
grantMicrophone(stream);
await flush();
assert.equal(recorder.stream, stream);
assert.equal(recorder.state, 'recording');
checkLocked();
assert.ok(!button(ui.microphoneStop).p.disabled);
recorder.ondataavailable({data: new Blob([Uint8Array.of(42, 7, 8)], {type: 'audio/mp4'})});
await click(ui.microphoneStop);
assert.equal(recorder.state, 'inactive');
assert.ok(button(ui.microphoneFinishing).p.disabled);
checkLocked();
await recorder.onstop();
await flush();
assert.equal(released, 2);
noResult();
assert.equal(jobs.length, 3, 'Stopping capture must not auto-transcribe');
const captured = urls.get(player.src);
assert.ok(captured instanceof File);
assert.deepEqual([...new Uint8Array(await captured.arrayBuffer())], [42, 7, 8], 'Playback must use captured MediaRecorder bytes');
await click(ui.microphoneAgain);
grantMicrophone(stream);
await flush();
assert.equal(recorder.state, 'recording');
await click(ui.microphoneStop);
await recorder.onstop();
await flush();
assert.equal(text(role('status')), ui.microphoneEmpty);
assert.equal(urls.get(player.src), captured, 'An empty re-recording must preserve the usable recording');
const silent = await start();
assert.equal(silent.file, captured);
assert.ok(button(ui.microphoneAgain).p.disabled);
silent.resolve();
await flush();
noResult();
assert.equal(text(role('status')), ui.noSpeech);

// Check the actual candidate tree, including configuration-only builds.
// Default and --export are offline contracts, not browser or inference QA.
// --media <candidate-preview-url> additionally runs the real Chromium suite.
// Its optional Playwright dependency is supplied by the verification runner.
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { compileFunction, createContext } from 'node:vm';
import ts from 'typescript';

const read = path => readFileSync(path, 'utf8');
const desk = read('components/native/Desk.tsx');
const css = read('components/native/site.css');
const home = JSON.parse(read('content/home.json'));
assert.equal(home.h1, 'Audio to Text');
assert.match(JSON.stringify(home), /Choose the language spoken in your audio\. This tool transcribes speech in its original language; it does not translate\./);
assert.doesNotMatch(JSON.stringify(home), /timestamped segment|select a timestamp|edit the segment|Record with microphone/i);
for (const id of ['recording','review','overlapping-speech','interview-notes','save','return']) assert.ok(home.sections.some(section => section.id === id), `Missing article section: ${id}`);
const analyticsConfig = JSON.parse(read('lib/site-config.json'));
assert.deepEqual(analyticsConfig.analyticsTags, {ga4:'G-QVCNERXR5G',clarity:'zxbevjyizc',cloudflare:'bab3f26d20534e908674ccaa22cf8248',plausible:{src:'https://plausible.shipsolo.io/js/script.js',domain:'audio2text.co'}});
assert.ok(analyticsConfig.routes.some(route => route.path === '/' && route.contentKey === 'home'));
assert.doesNotMatch(read('components/AnalyticsTags.tsx'), /gtm\.js|gtm\.start|GTM-|site_settings/);
// Optional private handoff verification. Read an acceptance array on stdin;
// never write the original design to a repository or static output directory.
if (process.argv.includes('--v4-stdin')) {
  const acceptance = JSON.parse(readFileSync(0, 'utf8'));
  const inline = Array.isArray(acceptance) ? acceptance : acceptance.inline;
  assert.ok(Array.isArray(inline), 'Supply the private acceptance array or an object with inline and originalHtmlParts');
  function original(kind, count) {
    const parts = inline.filter(value => typeof value === 'string' && value.startsWith(`【V4原始设计资料 ${kind} `));
    assert.equal(parts.length, count, `Missing ${kind} parts`);
    return parts.map((part, i) => {
      const end = part.indexOf('】\n');
      assert.ok(end >= 0 && part.startsWith(`【V4原始设计资料 ${kind} ${i+1}/${count}，`));
      return part.slice(end + 2);
    }).join('');
  }
  const html = original('html', 11), instructions = original('instructions', 4);
  assert.equal(html.length, 15283, 'Unexpected V4 HTML length including CRLF');
  assert.ok(html.startsWith('<!doctype html>\r\n') && html.endsWith('</script></html>'));
  assert.ok(!/(^|[^\r])\n|\r(?!\n)/.test(html), 'V4 HTML line endings were changed');
  assert.equal(instructions.length, 5695, 'Unexpected V4 instructions length');
  assert.ok(instructions.includes('\r\n') && instructions.includes('## TXT / SRT 的显示与导出'));
  // The historical 7967/7316 boundary cannot be authenticated by slicing
  // the new inline fragments. Compare the original pair only if supplied
  // privately through stdin; never print the document in an assertion.
  if (Array.isArray(acceptance.originalHtmlParts)) {
    const pair = acceptance.originalHtmlParts;
    assert.equal(pair.length, 2);
    assert.equal(pair[0].length, 7967);assert.equal(pair[1].length, 7316);
    assert.ok(pair.join('') === html, 'Historical HTML differs from the inline handoff');
  }
}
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
let serial = 0, confirmReplacement = true, grantMicrophone, denyMicrophone, recorder;
let mediaTime = 1000, failStart = false;
const intervals = new Map(), mediaDiagnostics = [];
function advanceCapture(ms) { mediaTime += ms; for (const tick of intervals.values()) tick(); render(); }
const context = createContext({
  Blob, File, AbortController, DOMException,
  console: {error(message) { mediaDiagnostics.push(message); }},
  crypto: {randomUUID: () => `batch-${++serial}`},
  performance: {now: () => mediaTime},
  setTimeout: () => 1, clearTimeout: () => {},
  setInterval(fn) { const id = ++serial; intervals.set(id, fn); return id; },
  clearInterval(id) { intervals.delete(id); },
  window: {confirm: () => confirmReplacement},
  navigator: {
    clipboard: {writeText: async value => { copies.push(value); }},
    mediaDevices: {getUserMedia: constraints => {
      assert.equal(constraints.audio, true);
      return new Promise((resolve, reject) => { grantMicrophone = resolve; denyMicrophone = reject; });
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
      return data.byteLength > 1 ? {length: 33600, duration: 2.1} : {length: 1008000, duration: 63};
    }
  },
  MediaRecorder: class {
    static isTypeSupported(type) { return type === 'audio/mp4'; }
    constructor(stream, options) { this.stream = stream; this.mimeType = options.mimeType; recorder = this; }
    start() { if (failStart) throw new DOMException('Device busy', 'NotReadableError'); this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.stops = (this.stops ?? 0) + 1; }
  },
  h, Fragment: 'fragment',
});
function load(path, imports = {}, sandbox = context) {
  const source = ts.transpileModule(read(path), {fileName: path, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment',
  }}).outputText;
  const exports = {};
  compileFunction(source, ['require', 'exports'], {filename: path, parsingContext: sandbox})(name => {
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
assert.equal(batch.transcript(rows), '你好 最后一句');
assert.equal(batch.subtitles(rows), expectedSrt('你好', '最后一句'));
assert.equal(batch.subtitles([]), null);
assert.equal(batch.subtitles([{start: 3, end: 3, text: 'bad'}]), null);
assert.equal(batch.subtitles([{start: NaN, end: 3, text: 'bad'}]), null);
assert.equal(batch.subtitles([{start: 1, end: Infinity, text: 'bad'}]), null);
const firstCorrection = batch.editTranscript({rows}, '你好，世界 最后一句');
const corrected = batch.editTranscript({rows, edited:firstCorrection}, '你好，世界 修订后的结尾');
assert.equal(batch.subtitles(corrected), expectedSrt('你好，世界', '修订后的结尾'));
assert.equal(batch.editTranscript({rows}, '完全不同的内容\n另一段新内容'), undefined, 'Equal line count must not authorize an unrelated rewrite');
assert.equal(batch.editTranscript({rows}, '你好最后一句'), undefined, 'Removing a cue separator must not merge two real intervals');
assert.equal(batch.editTranscript({rows:rows.slice(0,1)}, 'An entirely unrelated replacement paragraph with no retained timing anchor.'), undefined);
const repeated = [{start:0,end:1,text:'go'}, {start:2,end:3,text:'go'}];
assert.equal(batch.editTranscript({rows:repeated}, 'go'), undefined, 'Repeated words must not select an arbitrary interval');
const english = [{start:0.2,end:1.1,text:'Hello'}, {start:1.7,end:2.8,text:'world.'}];
assert.equal(batch.transcript(english), 'Hello world.');
const punctuation = batch.editTranscript({rows:english}, 'Hello, world.');
assert.equal(batch.subtitles(punctuation), '1\n00:00:00,200 --> 00:00:01,100\nHello,\n\n2\n00:00:01,700 --> 00:00:02,800\nworld.');
assert.equal(batch.editTranscript({rows}, '合并后的正文'), undefined, 'Do not invent alignment over the gap between unrelated cues');
assert.equal(batch.editTranscript({rows}, '第一句\n\n最后一句'), undefined);
assert.equal(batch.subtitles([{start:4,end:5,text:'late'},{start:1,end:3,text:'early'}]), null);
assert.equal(batch.subtitles([{start:0,end:1,text:'one\n\ntwo'}]), null);
assert.equal(batch.clock(2.1), '00:02');
assert.equal(batch.clock(63), '01:03');
const revised = expectedSrt('你好，世界', '字幕修订');
assert.equal(batch.transcript(batch.editSubtitles(corrected, revised)), '你好，世界 字幕修订');
const multiline = expectedSrt('你好，\n世界', '字幕修订');
const multilineRows = batch.editSubtitles(corrected, multiline);
assert.equal(batch.transcript(multilineRows), '你好，\n世界 字幕修订');
assert.equal(batch.subtitles(batch.editTranscript({rows, edited:multilineRows}, '你好，\n世界 字幕更正')), expectedSrt('你好，\n世界', '字幕更正'));
for (const invalid of ['你好，世界\n字幕修订', revised.replace('59,875', '58,875'), revised.replace('2\n00:', '3\n00:')]) {
  assert.equal(batch.editSubtitles(corrected, invalid), undefined, 'Do not invent or silently change cue times/numbers');
}
assert.equal(batch.transcript(rows), '你好 最后一句', 'Edits must not mutate recognition rows');
assert.equal(batch.subtitles(rows), expectedSrt('你好', '最后一句'), 'Recognition timecodes and bodies must remain intact');

// A small hook/JSX driver exercises the real Desk event handlers. Re-render at
// explicit event boundaries; only the media device, decoder and inference are fixtures.
const slots = [], effects = [];
let cursor = 0, tree, player, focused, pickerClicks = 0;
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
hooks.useLayoutEffect = hooks.useEffect;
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
      jobs.push({file, options, resolve, reject});
      options.signal.addEventListener('abort', () => reject(Error('Stopped')), {once: true});
    });
  }},
}).default;
function render() {
  cursor = 0;
  tree = Desk();
  if (!all('audio').length && player) { player.ref.current = null; player = undefined; }
  for (const {type, p} of nodes()) {
    if (typeof p.ref === 'function') p.ref({focus() { focused = p.id; }});
    if (type === 'input' && p.type === 'file' && p.ref) p.ref.current = {click() { pickerClicks++; }};
    if (type === 'audio' && p.ref) {
      if (!player || player.key !== p.key) player = {
        key: p.key, ref: p.ref, paused: true, currentTime: 0, duration: 63, plays: 0, pauses: 0, ended: false,
        readyState: 4, networkState: 1, loads: 0, error: null,
        async play() { assert.ok(urls.has(this.src), 'Cannot play a revoked URL'); if (this.rejectPlay) throw Error('Decoder failed'); this.paused = false; this.ended = false; this.plays++; if (this.pendingPlay) await this.pendingPlay; },
        pause() { this.paused = true; this.pauses++; },
        removeAttribute(name) { delete this[name]; }, load() { this.loads++; this.error = null; },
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
  await action.p.onClick({isTrusted:false,preventDefault() {}});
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
    assert.equal(radios[i].p.hidden, true, 'Only the keyboard tabs should be visible');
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
  assert.equal(all('select').length, all('textarea').length ? 3 : 2);
  assert.ok(all('select').every(n => n.p.disabled), 'Model and language must lock');
  assert.ok(submit().p.disabled);
  assert.ok(all('textarea').every(n => n.p.readOnly));
  assert.ok(all('button').filter(n => !n.p['data-record-microphone'] && text(n) !== 'Stop').every(n => n.p.disabled), 'Conflicting actions must lock');
}
function noResult() {
  assert.equal(all('textarea').length, 0);
  assert.ok(!nodes().some(n => n.p.className?.split(/\s+/).some(c => ['desk-output','draft','desk-export'].includes(c))));
  assert.ok(!all('button').some(n => /^(Copy|Copy text|Copy SRT|Download TXT|Download SRT|TXT|SRT)$/.test(text(n))));
  assert.ok(!all('select').some(n => n.p.id === 'output-format'));
}
function checkEditor(format, value) {
  const output = group('desk-output'), field = editor(), controls = group('desk-export', output);
  assert.equal(field.p.value, value, `${format} editor must show the current export payload`);
  assert.equal(field.p['aria-label'], format === 'TXT' ? ui.transcriptEditor : ui.subtitleEditor);
  assert.equal(field, group('desk-editor', output));
  assert.equal(output.children[1], field, 'One full-width editor immediately below the result heading');
  assert.equal(output.children.at(-1), controls, 'Format and export actions belong below the editor');
  assert.equal(output.children.length, 3, 'No separate segment cards or parallel subtitle preview');
  assert.equal(text(output.children[0]), 'Transcript Transcription complete');
  assert.equal(text(controls), `Output format TXT — Plain text SRT — Timed subtitles ${format === 'TXT' ? 'Copy text' : 'Copy SRT'} Download ${format}`);
  assert.ok(!nodes().some(n => n.p.className?.split(/\s+/).some(c => ['draft','desk-columns'].includes(c))));
  assert.equal(outputFormat().p.value, format.toLowerCase());
}
function outputFormat() { return one(all('select').filter(n => n.p.id === 'output-format'), 'output format'); }
function chooseFormat(value) {
  const selector = outputFormat();
  assert.ok(!selector.p.disabled);
  assert.ok(!one(all('option',selector).filter(n => n.p.value === value), value).p.disabled);
  selector.p.onChange({target:{value}});render();
}
function edit(value) {
  assert.ok(!editor().p.readOnly);
  editor().p.onChange({currentTarget: {value}});
  render();
}
async function checkPayload(format, expected, basename = 'clip') {
  checkEditor(format, expected);
  const beforeCopy = copies.length, beforeDownload = downloads.length;
  await click(format === 'TXT' ? 'Copy text' : 'Copy SRT');
  assert.equal(text(role('status')), 'Copied to clipboard');
  await click(`Download ${format}`);
  assert.equal(copies.length, beforeCopy + 1);
  assert.equal(downloads.length, beforeDownload + 1);
  const {name, blob} = downloads.at(-1);
  assert.equal(name, `${basename}.${format.toLowerCase()}`);
  assert.equal(blob.type, format === 'TXT' ? 'text/plain;charset=utf-8' : 'application/x-subrip;charset=utf-8');
  assert.equal(copies.at(-1), expected, 'Clipboard must use the edited value');
  assert.equal(await blob.text(), copies.at(-1), 'Downloaded bytes and clipboard must agree');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(expected, 'utf8'), 'Download must contain the exact editor payload as UTF-8');
  assert.equal(editor().p.value, copies.at(-1), 'Export must not rewrite the current editor');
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
assert.deepEqual(all('select').map(n => n.p.id), ['speech-model','recording-language']);
assert.deepEqual(all('option',all('select')[0]).map(n => [n.p.value,text(n)]), [['tiny','Fast'],['small','Accurate']]);
assert.ok(!text(tree).includes(ui.speechScope));
const idlePanel = panel();
idlePanel.p.onClick({target:idlePanel,currentTarget:idlePanel});
assert.equal(pickerClicks, 1, 'The file panel background opens the picker');
group('desk-upload-target').p.onClick();
assert.equal(pickerClicks, 2, 'The native upload button is independently keyboard operable');
// Compare only the tool's idle copy, not unrelated homepage article text.
assert.equal(input('file').p.hidden, true);
const uploadCopy = 'Click to upload an audio file MP3, WAV, M4A or FLAC';
const idleCopy = `Audio file Microphone ${uploadCopy} Model Fast Accurate Recording language English Mandarin Chinese Spanish French Transcribe ${ui.modelHint}`;
assert.equal(text(tree), idleCopy, 'No legacy heading, duration, example or language instructions');
assert.equal(all('h2').length + all('h3').length, 0);
keyTab('ArrowRight', 'microphone');
assert.equal(text(tree), idleCopy.replace(uploadCopy, 'Record your audio Start recording'), 'The shared panel must show V4 microphone controls');
const micPanel = panel();
micPanel.p.onClick({target:micPanel,currentTarget:micPanel});
assert.equal(pickerClicks, 2);assert.equal(grantMicrophone, undefined, 'Microphone panel whitespace cannot start capture');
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
  assert.ok(file.includes('aria-label="Choose audio file"') && /\bhidden\b/.test(file));
  const exported = read('dist/index.html');
  assert.match(exported, /<h1\b[^>]*>Audio to Text<\/h1>/);
  const article = exported.slice(exported.indexOf(form)+form.length).split('</main>')[0].replace(/<!--[\s\S]*?-->/g, '');
  assert.match(article, /<h2\b[^>]*id="about-tool"[^>]*>About this tool<\/h2>/);
  assert.ok(article.includes(ui.speechScope), 'The original-language explanation belongs after the tool, not in form controls');
  assert.ok(!form.includes(ui.speechScope));
  assert.equal(tags.filter(tag => tag.includes('id="speech-model"')).length, 1);
  assert.ok(form.indexOf('id="speech-model"') < form.indexOf('id="recording-language"'));
  assert.doesNotMatch(read('dist/index.html'), /timestamped segment|select a timestamp|edit the segment|V4 review prototype/i);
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
assert.equal(player.loads, 0, 'Assigning src must not be followed by a second resource selection');
assert.equal(input('range').p.disabled, true, 'Seeking waits for actual metadata');
assert.match(text(panel()), /clip\.wav.*Click to replace file/);
assert.equal(text(group('desk-playtime')), '00:00 / 01:03');
const firstPlayer = player, firstUrl = player.src;
keyTab('Home', 'file');
assert.equal(player, firstPlayer);assert.equal(player.src, firstUrl);
assert.equal(one(all('audio'), 'audio element'), one(all('audio', panel()), 'shared player'));
const audioEvent = name => { one(all('audio'), 'audio element').p[name]({currentTarget: player}); render(); };
audioEvent('onLoadedMetadata');
assert.equal(input('range').p.disabled, false);
assert.equal(input('range').p.max, 63);
await click('Play');
assert.equal(player.plays, 1);
audioEvent('onPlay');
player.currentTime = 32.75;
audioEvent('onTimeUpdate');
assert.equal(input('range').p.value, 32.75, 'Progress must follow the media clock');
input('range').p.onChange({currentTarget: {valueAsNumber: 60.25}});
assert.equal(player.currentTime, 60.25, 'Seeking must update the media element');
const transportPanel=panel(), pickerBeforeTransport=pickerClicks;
for (const target of [group('desk-player'),input('range'),button('Pause')]) {
  transportPanel.p.onClick({target,currentTarget:transportPanel});
}
assert.equal(pickerClicks,pickerBeforeTransport,'Bubbling preview interactions must never open the picker');
const pauses = player.pauses;
await click('Pause');
assert.equal(player.pauses, pauses + 1);
audioEvent('onPause');
assert.equal(jobs.length, 0, 'Playback must not auto-transcribe');

await click('Play');audioEvent('onPlay');
const first = await start();
assert.equal(player.paused, true, 'Transcription pauses the preview');
assert.equal(player.currentTime, 60.25, 'Transcription must retain the preview position');
assert.equal(text(submit()), 'Transcribing…');
assert.match(text(panel()), /Transcribing audio…/);
assert.equal(first.file, clip);
assert.equal(first.options.model, 'tiny');
assert.equal(first.options.language, 'en');
assert.equal(first.options.resumeFrame, 0);
noResult();
// Dispatch conflicting actions even though the rendered controls are disabled.
const lockedPanel=panel();
lockedPanel.p.onClick({target:lockedPanel,currentTarget:lockedPanel});
assert.equal(pickerClicks,pickerBeforeTransport);
tabs()[1].p.onClick({preventDefault(){}});
all('select')[0].p.onChange({target:{value:'small'}});
all('select')[1].p.onChange({target:{value:'zh'}});
input('file').p.onChange({currentTarget:{files:[audioFile('locked.wav')],value:'chosen'}});
tree.p.onSubmit({preventDefault(){}});
await flush();checkLocked();
assert.equal(jobs.length,1,'Locked handlers must not start a second job');
assert.equal(panel().p['data-source'],'file');
assert.equal(player.src,firstUrl);assert.equal(urls.get(firstUrl),clip);
assert.deepEqual(all('select').map(n=>n.p.value),['tiny','en']);
first.options.onChunk(rows.slice(0, 1), 64000, 1008000);
render();
checkLocked();
await click('Stop');
assert.ok(first.options.signal.aborted);
assert.equal(text(submit()), 'Continue');
const resumed = await start();
assert.equal(resumed.options.resumeFrame, 64000);
resumed.options.onStage('Recognizing English speech…');
first.options.onStage('Stale loading state');
first.options.onBytes(99,100);
first.options.onChunk([{start:5,end:7,text:'stale'}],112000,1008000);
render();
assert.equal(text(role('status')),'Recognizing English speech…','Retired callbacks must not overwrite the resumed job');
assert.equal(editor().p.value,'你好');
resumed.options.onChunk(rows.slice(1), 1008000, 1008000);
resumed.options.onChunk(rows.slice(1), 1008000, 1008000);
resumed.resolve();
await flush();
for (const name of ['task_start', 'task_complete']) assert.ok(events.some(([event, data]) => event === name && data.tool === 'transcribe'), `Missing ${name} telemetry`);
checkEditor('TXT', '你好 最后一句');
assert.doesNotMatch(editor().p.value,/-->|\d{2}:\d{2}:\d{2},\d{3}/);
edit('你好，世界 最后一句');
edit('你好，世界 修订后的结尾');
await checkPayload('TXT', '你好，世界 修订后的结尾');
await click('Play');audioEvent('onPlay');
const positionBeforeFormat = player.currentTime;
chooseFormat('srt');
assert.equal(player.paused, false);assert.equal(player.currentTime, positionBeforeFormat);
assert.equal(player.src, firstUrl, 'Format changes must not rebind the source');
checkEditor('SRT', expectedSrt('你好，世界', '修订后的结尾'));
edit('你好，世界\n字幕修订');
assert.equal(editor().p['aria-invalid'], true, 'A subtitle editor cannot accept a transcript without timecodes');
assert.ok(button('Copy SRT').p.disabled && button('Download SRT').p.disabled && outputFormat().p.disabled);
assert.equal(text(role('alert')), ui.subtitleError);
edit(revised);
await checkPayload('SRT', revised);
edit(revised.replace('59,875', '58,875'));
assert.ok(button('Copy SRT').p.disabled && button('Download SRT').p.disabled);
const blockedCopies=copies.length, blockedDownloads=downloads.length;
button('Copy SRT').p.onClick();button('Download SRT').p.onClick();
outputFormat().p.onChange({target:{value:'txt'}});render();
assert.equal(outputFormat().p.value,'srt');
assert.equal(editor().p.value,revised.replace('59,875','58,875'));
assert.equal(copies.length,blockedCopies);assert.equal(downloads.length,blockedDownloads);
confirmReplacement=false;await click(ui.restoreSubtitles);
assert.equal(editor().p.value,revised.replace('59,875','58,875'),'Declining restoration retains the incomplete edit');
confirmReplacement=true;await click(ui.restoreSubtitles);
checkEditor('SRT', revised);
edit(multiline);
await checkPayload('SRT', multiline);
chooseFormat('txt');
await checkPayload('TXT', '你好，\n世界 字幕修订');
edit('你好，世界 字幕修订');
await checkPayload('TXT', '你好，世界 字幕修订');
chooseFormat('srt');checkEditor('SRT',revised);chooseFormat('txt');
assert.equal(player.paused,false);assert.equal(player.currentTime,positionBeforeFormat);
assert.equal(player.src,firstUrl);
edit('无法可靠对齐的合并正文');
assert.equal(text(role('alert')), ui.alignmentError);
assert.equal(editor().p.value, '无法可靠对齐的合并正文');
assert.ok(all('option', outputFormat()).find(n => n.p.value === 'srt').p.disabled);
outputFormat().p.onChange({target:{value:'srt'}});render();
assert.equal(outputFormat().p.value, 'txt', 'Even a dispatched change must not expose stale subtitles');
await click('Copy text');await click('Download TXT');
assert.equal(copies.at(-1), '无法可靠对齐的合并正文');
assert.equal(await downloads.at(-1).blob.text(), copies.at(-1));
assert.match(text(role('alert')), /realignment/i);
confirmReplacement=false;await click(ui.restoreAlignment);
assert.equal(editor().p.value,'无法可靠对齐的合并正文');
confirmReplacement=true;
edit('你好，世界 字幕修订');
chooseFormat('srt');
checkEditor('SRT', revised);
assert.equal(jobs.length, 2, 'Editing or changing format must not schedule inference');
await click('Pause');audioEvent('onPause');
const originalUrl = player.src;
function preserved() {
  assert.equal(player.src, originalUrl);
  assert.equal(urls.get(originalUrl), clip, 'Do not dispose the previous recording before replacement commits');
  checkEditor('SRT', revised);
  assert.equal(text(submit()), 'Transcribe', 'A completed entry must not become a partial checkpoint');
  assert.equal(jobs.length, 2);
}
const beforeCancelTime=player.currentTime;
await pick();
preserved();
assert.equal(player.currentTime,beforeCancelTime);
await pick(new File([], 'empty.wav', {type:'audio/wav'}));
assert.equal(text(role('status')),ui.invalidRecording);preserved();
await pick(new File([Uint8Array.of(42)], 'not-audio.txt', {type:'text/plain'}));
assert.equal(text(role('status')),ui.invalidRecording);preserved();
await pick(audioFile('broken.wav', 0));
assert.equal(text(role('status')), ui.invalidRecording);
preserved();
assert.equal(player.currentTime,beforeCancelTime);
await checkPayload('SRT',revised);
confirmReplacement = false;
await pick(audioFile('declined.wav'));
preserved();
confirmReplacement = true;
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

// Drive the actual microphone hook, including the final dataavailable after
// stop(). These doubles are offline regression checks, not browser evidence.
const replacementUrl = player.src;
keyTab('End', 'microphone');
noResult();assert.equal(all('audio').length, 0);assert.ok(!urls.has(replacementUrl));
await click(ui.microphoneStart);
checkLocked();assert.match(text(panel()), /Waiting for microphone access…/);
denyMicrophone(new DOMException('Denied', 'NotAllowedError'));await flush();
assert.equal(text(role('alert')), 'Microphone access is blocked. Allow access in your browser, then try again.');
let released = 0;
function makeStream() {
  const track = {readyState:'live', stop() { assert.equal(this.readyState,'live'); this.readyState='ended'; released++; }};
  return {track, getTracks: () => [track]};
}
async function beginCapture(label) {
  await click(label);checkLocked();
  const stream = makeStream();grantMicrophone(stream);await flush();
  assert.equal(recorder.stream, stream);assert.equal(recorder.state, 'recording');
  checkLocked();noResult();
  assert.equal(all('audio').length, 0, 'No old player may remain mounted during recording');
  assert.equal(all('input').filter(n => n.p.type === 'range').length, 0);
  assert.ok(!button(ui.microphoneStop).p.disabled);
  assert.equal(text(role('timer')), '00:00');
  advanceCapture(2100);assert.equal(text(role('timer')), '00:02');
  return {stream, device:recorder};
}
async function finishCapture(capture, tail, mime = 'audio/mp4') {
  const device = capture.device;
  const data = device.ondataavailable, stopped = device.onstop;
  data({data:new Blob([Uint8Array.of(42, tail)],{type:mime})});
  await click(ui.microphoneStop);
  assert.equal(device.state, 'inactive');assert.equal(device.stops, 1);
  assert.ok(button(ui.microphoneFinishing).p.disabled);checkLocked();
  assert.equal(all('audio').length, 0, 'Do not publish an unfinished Blob');
  data({data:new Blob([Uint8Array.of(tail+1)],{type:mime})});
  await stopped();await flush();
  assert.equal(capture.stream.track.readyState,'ended');assert.equal(intervals.size,0);
  const file = urls.get(player.src);
  assert.ok(file instanceof File);assert.equal(file.type,mime);
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())],[42,tail,tail+1]);
  player.duration = Infinity;audioEvent('onLoadedMetadata');
  assert.equal(input('range').p.max,2.1,'Use actual decoded duration for unbounded container metadata');
  assert.match(text(panel()), /Recording complete · 00:02/);
  assert.equal(text(group('desk-playtime')), '00:00 / 00:02');
  assert.equal(jobs.length,3,'Stopping capture must not auto-transcribe');
  return {file,data,stopped};
}
const captureOne = await beginCapture(ui.tryAgain);
const firstCapture = await finishCapture(captureOne,7);
assert.equal(released,1);
const oldPlayer = player, oldUrl = player.src, oldEvents = one(all('audio'),'old audio').p;
await click('Play');audioEvent('onPlay');
player.currentTime = 0.998689;audioEvent('onTimeUpdate');
assert.equal(input('range').p.value,0.998689);
await click('Pause');audioEvent('onPause');
const captureTwo = await beginCapture(ui.microphoneAgain);
assert.notEqual(captureTwo.device,captureOne.device);
assert.ok(!urls.has(oldUrl));assert.equal(oldPlayer.src,undefined);assert.equal(oldPlayer.paused,true);
firstCapture.data({data:new Blob([Uint8Array.of(99)])});await firstCapture.stopped();await flush();
assert.equal(recorder.state,'recording');assert.equal(captureTwo.stream.track.readyState,'live');
const secondCapture = await finishCapture(captureTwo,19,'audio/webm;codecs=opus');
assert.match(secondCapture.file.name, /\.webm$/);
assert.equal(player.loads,0,'Do not reload a just-attached recording');
assert.equal(released,2);assert.notEqual(player,oldPlayer);assert.notEqual(player.src,oldUrl);
assert.notEqual(secondCapture.file,firstCapture.file);
const secondUrl = player.src;
oldPlayer.currentTime=48;oldEvents.onTimeUpdate({currentTarget:oldPlayer});oldEvents.onError({currentTarget:oldPlayer});oldEvents.onPause({currentTarget:oldPlayer});render();
assert.equal(input('range').p.value,0);assert.equal(urls.get(secondUrl),secondCapture.file);
await click('Play');audioEvent('onPlay');player.currentTime=1.15;audioEvent('onTimeUpdate');
assert.equal(input('range').p.value,1.15);assert.equal(text(group('desk-playtime')),'00:01 / 00:02');
await click('Pause');audioEvent('onPause');await click('Play');audioEvent('onPlay');
assert.equal(player.currentTime,1.15);
input('range').p.onChange({currentTarget:{valueAsNumber:1.75}});render();assert.equal(player.currentTime,1.75);
player.currentTime=2.1;player.paused=true;player.ended=true;audioEvent('onEnded');
await click('Play');audioEvent('onPlay');assert.equal(player.currentTime,0);
await click('Pause');audioEvent('onPause');
player.rejectPlay=true;await click('Play');assert.equal(text(role('alert')),ui.playbackFailed);
const rejected = JSON.parse(mediaDiagnostics.at(-1).slice('[desk:playback] '.length));
assert.equal(rejected.operation,'play');assert.equal(rejected.message,'Decoder failed');
assert.equal(rejected.readyState,4);assert.equal(rejected.networkState,1);
assert.equal(rejected.activation.trusted,false);
assert.ok(!mediaDiagnostics.at(-1).includes(secondUrl));
player.rejectPlay=false;await click(ui.tryAgain);audioEvent('onPlay');await click('Pause');audioEvent('onPause');
assert.equal(player.loads,0,'A play rejection alone does not require loading the source again');
player.error={code:3,message:'Native decoder error'};audioEvent('onError');
assert.equal(text(role('alert')),ui.playbackFailed);
const nativeError=JSON.parse(mediaDiagnostics.at(-1).slice('[desk:playback] '.length));
assert.equal(nativeError.operation,'media');assert.equal(nativeError.mediaCode,3);assert.equal(nativeError.mediaMessage,'Native decoder error');
await click(ui.tryAgain);assert.equal(player.loads,1,'Only a failed media resource needs an explicit retry load');
audioEvent('onLoadedMetadata');audioEvent('onPlaying');await click('Pause');audioEvent('onPause');
assert.equal(urls.get(secondUrl),secondCapture.file);
// Permission and synchronous start failures must not delete the existing source.
await click(ui.microphoneAgain);await click(ui.microphoneCancel);
const lateStream=makeStream();grantMicrophone(lateStream);await flush();
assert.equal(lateStream.track.readyState,'ended');assert.equal(released,3);
assert.equal(player.src,secondUrl);
await click(ui.microphoneAgain);denyMicrophone(new DOMException('Missing','NotFoundError'));await flush();
assert.equal(text(role('alert')),ui.microphoneMissing);assert.equal(player.src,secondUrl);
failStart=true;await click(ui.tryAgain);const failedStream=makeStream();grantMicrophone(failedStream);await flush();failStart=false;
assert.equal(failedStream.track.readyState,'ended');assert.equal(player.src,secondUrl);
assert.equal(text(role('alert')),ui.microphoneUnavailable);
// Offline race check only: hold the old play promise across a direct
// re-record and rollback. The browser suite below uses native play untouched.
let rejectOldPlay;
const interruptedPlayer=player,interruptedEvents=one(all('audio'),'interrupted player').p;
interruptedPlayer.pendingPlay=new Promise((resolve,reject)=>{rejectOldPlay=reject});
await click('Play');audioEvent('onPlaying');
assert.equal(interruptedPlayer.paused,false);
const empty = await beginCapture(ui.tryAgain);
assert.equal(interruptedPlayer.paused,true);assert.equal(interruptedPlayer.src,undefined);
await click(ui.microphoneStop);await empty.device.onstop();await flush();
assert.equal(text(role('alert')),ui.microphoneEmpty);
assert.equal(urls.get(player.src),secondCapture.file,'An empty re-recording must preserve the usable recording');
assert.ok(!urls.has(secondUrl),'Rollback must use a fresh playback lease');
const rollbackUrl=player.src,diagnosticCount=mediaDiagnostics.length;
rejectOldPlay(new DOMException('Old resource removed','AbortError'));
interruptedPlayer.error={code:4,message:'Stale resource'};
for(const event of ['onError','onPlaying','onLoadedMetadata','onEnded','onPause','onTimeUpdate'])interruptedEvents[event]({currentTarget:interruptedPlayer});
await flush();
assert.equal(mediaDiagnostics.length,diagnosticCount,'Retired playback promises and events cannot fail a fresh lease');
assert.equal(player.src,rollbackUrl);assert.equal(input('range').p.value,0);
assert.equal(text(role('alert')),ui.microphoneEmpty);
const silent = await start();assert.equal(silent.file,secondCapture.file);
assert.ok(button(ui.microphoneAgain).p.disabled);
silent.resolve();await flush();noResult();assert.equal(text(role('status')),ui.noSpeech);
const failedJob = await start();failedJob.reject(Error(ui.fastFailed));await flush();
assert.match(text(role('status')), /Transcription failed\. Please try again\./);
assert.equal(text(submit()),ui.tryAgain);assert.equal(all('select')[0].p.value,'tiny');
const retried = await start();
const micRows=[{start:0.125,end:0.75,text:'你好'},{start:1.05,end:2.005,text:'再见'}];
retried.options.onChunk(micRows,33600,33600);retried.resolve();await flush();
checkEditor('TXT','你好 再见');
const micBasename=secondCapture.file.name.replace(/\.[^.]*$/,'');
edit('你好，朋友 再见');
await checkPayload('TXT','你好，朋友 再见',micBasename);
chooseFormat('srt');
const micSrt='1\n00:00:00,125 --> 00:00:00,750\n你好，朋友\n\n2\n00:00:01,050 --> 00:00:02,005\n再见';
await checkPayload('SRT',micSrt,micBasename);
const editedMicSrt=micSrt.replace('再见','下次再见');
edit(editedMicSrt);await checkPayload('SRT',editedMicSrt,micBasename);
chooseFormat('txt');await checkPayload('TXT','你好，朋友 下次再见',micBasename);
chooseFormat('srt');
const retainedUrl=player.src, retainedJobs=jobs.length;
await click(ui.microphoneAgain);checkLocked();
assert.equal(editor().p.value,editedMicSrt,'A pending permission request must not erase edits');
denyMicrophone(new DOMException('Denied','NotAllowedError'));await flush();
assert.equal(player.src,retainedUrl);checkEditor('SRT',editedMicSrt);
assert.equal(jobs.length,retainedJobs);assert.equal(text(role('alert')),ui.microphoneDenied);
await checkPayload('SRT',editedMicSrt,micBasename);
const finalCapture = await beginCapture(ui.tryAgain);
assert.ok(!urls.has(retainedUrl));noResult();
const staleStop=finalCapture.device.onstop;
for (const slot of slots) slot?.current?.cleanup?.();
assert.equal(finalCapture.stream.track.readyState,'ended');assert.equal(intervals.size,0);
await staleStop();assert.equal(finalCapture.device.ondataavailable,null);

// Exercise the actual shared loader and measurement permissions in separate
// browser-like contexts. These are offline contracts, not vendor network QA.
function analyticsPage({build = 'production', origin = 'https://audio2text.co', consent, nav = {}, existing = [], dataLayer = [], gtag, mode = 'aggregate'} = {}) {
  const scripts = existing.map(src => ({src}));
  const inserted = [], cleanups = [], requests = [];
  const w = Object.assign(new EventTarget(), {
    location: new URL('/', origin), navigator: nav, __shipsiteConsent: consent, dataLayer, gtag,
  });
  const document = {
    scripts, getElementById() { return null; },
    createElement(name) {
      assert.equal(name, 'script');
      return {setAttribute(key, value) { this[key] = value; }};
    },
    head: {appendChild(script) { scripts.push(script); inserted.push(script); }},
  };
  const fetch = async url => { requests.push(String(url)); throw Error('Settings unavailable'); };
  const sandbox = createContext({window: w, document, navigator: nav, URL, URLSearchParams, fetch,
    process: {env: {NEXT_PUBLIC_BUILD_ENV: build}}});
  const measurement = load('lib/shipsite-events.ts', {
    './shipsite-funnel': {eventAliases: {}},
    './shipsite-measure-mode': {__esModule: true, default: mode},
  }, sandbox);
  const config = {...analyticsConfig, runtimePrivacy: {analytics: mode, requiresConsent: mode === 'session'}};
  const component = load('components/AnalyticsTags.tsx', {
    react: {useEffect(effect) { cleanups.push(effect()); }},
    '../lib/site-config.json': {__esModule: true, default: config},
    '../lib/shipsite-events': measurement,
  }, sandbox);
  const mount = () => component.AnalyticsTags();
  const unmount = () => { for (const cleanup of cleanups.splice(0)) cleanup?.(); };
  mount();
  return {w, scripts, inserted, requests, mount, unmount,
    configs: () => w.dataLayer.filter(args => args?.[0] === 'config' && args[1] === 'G-QVCNERXR5G').length};
}
const gaScript = 'https://www.googletagmanager.com/gtag/js?id=G-QVCNERXR5G';
const clarityScript = 'https://www.clarity.ms/tag/zxbevjyizc';
const originalScripts = ['https://static.cloudflareinsights.com/beacon.min.js', 'https://plausible.shipsolo.io/js/script.js'];
const analytics = analyticsPage();
assert.deepEqual(analytics.inserted.map(script => script.src), [gaScript, clarityScript, ...originalScripts]);
assert.ok(analytics.inserted.every(script => script.async === true));
assert.equal(analytics.configs(), 1);
assert.equal(analytics.requests.length, 0, 'Static initialization must not depend on any settings request');
analytics.unmount();
await new Promise(resolve => setImmediate(resolve));
analytics.mount();
analytics.mount();
assert.equal(analytics.configs(), 1, 'Late remount cannot configure GA again');
assert.equal(analytics.inserted.length, 4);
assert.equal(analytics.requests.length, 0);
analytics.unmount();
const queuedConfig = analyticsPage({dataLayer: [['js', new Date()], ['config', 'G-QVCNERXR5G']]});
assert.equal(queuedConfig.configs(), 1);
assert.equal(queuedConfig.inserted.filter(script => script.src === gaScript).length, 1);
const existingGtag = () => assert.fail('An existing configured tag must not be initialized again');
const installed = analyticsPage({existing: [gaScript + '&l=dataLayer', clarityScript + '?v=1', ...originalScripts], gtag: existingGtag});
assert.equal(installed.w.gtag, existingGtag);
assert.equal(installed.inserted.length, 0);
const partial = analyticsPage({existing: [gaScript], dataLayer: [['config', 'G-QVCNERXR5G']]});
assert.equal(partial.configs(), 1);
assert.deepEqual(partial.inserted.map(script => script.src), [clarityScript, ...originalScripts]);
for (const options of [{build: 'preview'}, {build: 'development'}, {origin: 'https://audio2text.co.example.org'},
  {origin: 'https://example.workers.dev'}, {consent: false}, {nav: {doNotTrack: '1'}},
  {nav: {globalPrivacyControl: true}}, {mode: 'none'}, {mode: 'session'}]) {
  const page = analyticsPage(options);
  assert.equal(page.inserted.length, 0, JSON.stringify(options));
  assert.equal(page.configs(), 0);
  page.unmount();
}
const delayedConsent = analyticsPage({consent: false});
delayedConsent.w.dispatchEvent(new CustomEvent('shipsite:analytics-consent', {detail: false}));
assert.equal(delayedConsent.inserted.length, 0);
delayedConsent.w.__shipsiteConsent = true;
delayedConsent.w.dispatchEvent(new CustomEvent('shipsite:analytics-consent', {detail: true}));
delayedConsent.w.dispatchEvent(new CustomEvent('shipsite:analytics-consent', {detail: true}));
assert.equal(delayedConsent.configs(), 1);
assert.equal(delayedConsent.inserted.length, 4);
delayedConsent.unmount();

// Evaluate both generated host sets and the actual Worker's response policy,
// including a production artifact served on a non-production origin.
const {cspScriptSrcHosts} = await import('./csp-script-hosts.mjs');
const {default: cspWorker} = await import('../worker.mjs');
const previewHosts = cspScriptSrcHosts(analyticsConfig, false);
const productionHosts = cspScriptSrcHosts(analyticsConfig, true);
const analyticsHosts = ['https://www.googletagmanager.com', 'https://www.clarity.ms', 'https://scripts.clarity.ms'];
assert.deepEqual(productionHosts.filter(host => !previewHosts.includes(host)).sort(), [...analyticsHosts].sort());
assert.ok(productionHosts.every(host => !/\*\.(?:googletagmanager\.com|google-analytics\.com|clarity\.ms)/.test(host)));
async function policyFor(environment, origin, hosts, enforce = true) {
  const env = {SHIPSITE_ENVIRONMENT: environment, CSP_SCRIPT_SRC: enforce ? 'enforce' : '', ASSETS: {
    async fetch(request) {
      if (request instanceof URL) return Response.json({hosts, routes: {'/': ['sha256-test']}});
      return new Response('<html></html>', {headers: {'Content-Type': 'text/html'}});
    },
  }};
  const result = await cspWorker.fetch(new Request(origin + '/'), env);
  return result.headers.get('Content-Security-Policy');
}
const productionCsp = await policyFor('production', 'https://audio2text.co', productionHosts);
const directive = (policy, name) => policy.split(';').map(part => part.trim()).find(part => part.startsWith(name + ' '))?.split(/\s+/).slice(1) ?? [];
for (const host of analyticsHosts) assert.ok(directive(productionCsp, 'script-src').includes(host));
assert.deepEqual(directive(productionCsp, 'connect-src'), ["'self'", 'blob:', 'https://plausible.shipsolo.io', 'https://cloudflareinsights.com',
  'https://www.google-analytics.com', 'https://region1.google-analytics.com', 'https://www.clarity.ms', 'https://c.clarity.ms']);
assert.ok(directive(productionCsp, 'script-src').includes("'sha256-test'"));
assert.match(productionCsp, /object-src 'none'/);
for (const [environment, origin, hosts] of [['preview', 'https://example.workers.dev', previewHosts],
  ['preview', 'https://audio2text.co', productionHosts], ['production', 'https://example.workers.dev', productionHosts]]) {
  const policy = await policyFor(environment, origin, hosts);
  for (const host of analyticsHosts) assert.ok(!directive(policy, 'script-src').includes(host));
  assert.equal(directive(policy, 'connect-src').length, 0);
}
const defaultCsp = await policyFor('production', 'https://audio2text.co', productionHosts, false);
assert.equal(directive(defaultCsp, 'script-src').length, 0, 'Preserve the existing enforcement switch');

if (process.argv.includes('--media')) {
  await import('./check-desk-media.mjs');
} else {
  console.log('Browser media scenarios NOT RUN (offline checks only). Use node scripts/check-desk.mjs --media <candidate-preview-url>.');
}

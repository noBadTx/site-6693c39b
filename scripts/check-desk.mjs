// Check the actual candidate tree, including configuration-only builds.
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = path => readFileSync(path,'utf8');
const desk = read('components/native/Desk.tsx');
for (const token of ['source-choice','type="radio"','name="audio-source"',"('file')",'changeSource','useMicrophone','hasText&&','r.text.trim()', 'task_start','task_complete','Download TXT']) {
  assert.ok(desk.includes(token), `Check Desk inheritance: missing ${token}`);
}
assert.doesNotMatch(desk + read('content/home.json'), /exampleRecording|exampleFile|loadExample|northanger|try an example recording/i);
for (const path of ['lib/northanger-example.ts','public/examples/northanger-abbey.wav']) assert.ok(!existsSync(path),path);
assert.match(read('components/native/site.css'), /\.source-choice/);
assert.match(read('components/PageRenderer.tsx'), /<AnalyticsTags/);
assert.equal(JSON.parse(read('lib/site-config.json')).contactEmail, 'hello@audio2text.co');
assert.match(read('wrangler.toml').split('[env.production.vars]')[1] || '', /NEXT_PUBLIC_SITE_URL\s*=\s*"https:\/\/audio2text\.co"/);
// A source-only check misses a stale route mapping or an older exported page.
if (process.argv.includes('--export')) {
  const form = read('dist/index.html').match(/<form\b[^>]*id="transcribe"[^>]*>[\s\S]*?<\/form>/)?.[0];
  assert.ok(form, 'Exported homepage must include the transcription desk');
  const sources = [...form.matchAll(/<input\b[^>]*>/g)].map(m => m[0])
    .filter(input => input.includes('name="audio-source"') && input.includes('type="radio"'));
  assert.equal(sources.length, 2);
  assert.match(sources.find(input => input.includes('value="file"')) || '', /\bchecked\b/);
  assert.ok(sources.some(input => input.includes('value="microphone"') && !input.includes('checked')));
  assert.doesNotMatch(form, /try an example|download txt|>copy</i);
}

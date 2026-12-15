// Real Chromium media pipeline. Only microphone acquisition is substituted.
// node scripts/check-desk-media.mjs https://<candidate-preview>/
// Also available through node scripts/check-desk.mjs --media https://<candidate-preview>/
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';

const flag = process.argv.indexOf('--media');
const candidate = (flag < 0 ? process.argv[2] : process.argv[flag + 1]) || process.env.DESK_PREVIEW_URL;
if (!candidate || candidate.startsWith('--')) throw Error('MEDIA NOT RUN: supply the candidate preview URL with --media <url> or DESK_PREVIEW_URL.');
const base = new URL(candidate);
if (!['http:', 'https:'].includes(base.protocol) || /(^|\.)audio2text\.co$/i.test(base.hostname)) throw Error('MEDIA NOT RUN: a preview URL, not the production site, is required.');
let chromium;
try { ({chromium} = await import('playwright')); }
catch (cause) { throw Error('MEDIA NOT RUN: Playwright is unavailable. Provide playwright and its Chromium browser in the verification environment.', {cause}); }
let browser;
try { browser = await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH} : {})}); }
catch (cause) { throw Error('MEDIA NOT RUN: Chromium could not launch. Install the Playwright Chromium runtime and its system dependencies.', {cause}); }

// This runs in the page. No changes to MediaRecorder, HTMLMediaElement,
// play(), the media clock, URL ownership, or browser media events.
function installProbe() {
  if (!isSecureContext || !navigator.mediaDevices || !window.MediaRecorder || !window.AudioContext) throw Error('MEDIA NOT RUN: secure context, mediaDevices, MediaRecorder and Web Audio are required.');
  const tracks = [], oscillators = [], sources = [], players = [], actions = [], errors = [];
  const events = new WeakMap();
  let denied = false, context;
  const tones = [400, 600, 500, 700];
  document.addEventListener('click', event => {
    const button = event.target.closest('button,[role=tab]');
    if (!button) return;
    if (button.id === 'source-microphone' && !context) {
      // Unlock only the input generator with the initial tab gesture. For
      // script cases the transient activation expires before the first take.
      context = new AudioContext();
      context.resume().catch(error => errors.push(`input context: ${error.name}: ${error.message}`));
    }
    const audio = document.querySelector('.desk-player audio');
    actions.push({label:button.textContent.trim(), trusted:event.isTrusted, active:navigator.userActivation?.isActive ?? null, at:performance.now(), currentTime:audio?.currentTime ?? null, paused:audio?.paused ?? null});
  }, true);
  for (const name of ['loadedmetadata','canplay','playing','pause','timeupdate','ended','error']) {
    document.addEventListener(name, event => {
      const audio = event.target;
      if (!(audio instanceof HTMLAudioElement) || !audio.closest('.desk-player')) return;
      const counts = events.get(audio) || {};
      counts[name] = (counts[name] || 0) + 1;
      events.set(audio, counts);
      if (name === 'error') errors.push({code:audio.error?.code, message:audio.error?.message, readyState:audio.readyState, networkState:audio.networkState});
    }, true);
  }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {configurable:true, value:async constraints => {
    if (!constraints?.audio) throw Error('Expected an audio capture request');
    if (!denied) { denied = true; throw new DOMException('First microphone request denied by fixture', 'NotAllowedError'); }
    if (context?.state !== 'running') throw Error('Synthetic microphone AudioContext is not running');
    const frequency = tones[tracks.length];
    if (!frequency) throw Error('Unexpected extra microphone request');
    const destination = context.createMediaStreamDestination();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(destination);
    oscillator.start();
    oscillators.push(oscillator);
    tracks.push(destination.stream.getAudioTracks()[0]);
    return destination.stream;
  }});
  window.__deskMedia = {
    read() {
      const audio = document.querySelector('.desk-player audio');
      const slider = document.querySelector('.desk-player input[type=range]');
      const mic = document.querySelector('[data-record-microphone]');
      const src = audio?.currentSrc || audio?.src;
      if (src && !sources.includes(src)) sources.push(src);
      if (audio && !players.includes(audio)) players.push(audio);
      return {
        at:performance.now(), active:navigator.userActivation?.isActive ?? null,
        context:context?.state, denied, action:actions.at(-1), clicks:actions.length,
        mic:mic?.textContent.trim(), recording:!!document.querySelector('.desk-stop'),
        tracks:tracks.map(track => track.readyState), frequencies:oscillators.map(node => node.frequency.value),
        oldReleased:players.filter(p => p !== audio).every(p => !p.isConnected && p.paused && !p.hasAttribute('src')),
        playerCount:players.length, source:src ? sources.indexOf(src) : -1,
        blob:!!src?.startsWith('blob:'), hasPlayer:!!audio, hasSlider:!!slider,
        control:document.querySelector('.desk-player button')?.textContent.trim(),
        disabled:document.querySelector('.desk-player button')?.disabled,
        currentTime:audio?.currentTime, progress:slider?.valueAsNumber,
        duration:audio && Number.isFinite(audio.duration) ? audio.duration : null,
        rangeMax:slider ? Number(slider.max) : null, paused:audio?.paused, ended:audio?.ended,
        readyState:audio?.readyState, networkState:audio?.networkState,
        mediaError:audio?.error ? {code:audio.error.code, message:audio.error.message} : null,
        events:audio ? events.get(audio) || {} : {}, errors:[...errors],
        alerts:[...document.querySelectorAll('.desk-input [role=alert]')].map(n => n.textContent.trim()),
      };
    },
    close() {
      for (const oscillator of oscillators) { oscillator.stop(); oscillator.disconnect(); }
      return context?.close();
    },
  };
}

async function scenario(width, height, mode) {
  const id = `${width}x${height}-${mode}`;
  const page = await browser.newPage({viewport:{width,height}});
  page.setDefaultTimeout(10000);
  const diagnostics = [];
  page.on('pageerror', error => diagnostics.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.text().startsWith('[desk:playback]') || message.text().startsWith('[desk:recording]')) diagnostics.push(message.text());
  });
  const cdp = await page.context().newCDPSession(page);
  // Playwright evaluate can grant user gestures. Explicitly disable them for
  // script activation and observation, including all timing measurements.
  async function evaluate(expression) {
    const result = await cdp.send('Runtime.evaluate', {expression, returnByValue:true, awaitPromise:true, userGesture:false});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  const read = () => evaluate('window.__deskMedia.read()');
  async function until(predicate, label, timeout = 3000) {
    const end = Date.now() + timeout;
    let state;
    do {
      state = await read();
      if (predicate(state)) return state;
      await wait(20);
    } while (Date.now() < end);
    throw Error(`${label}: ${JSON.stringify(state)}`);
  }
  async function at(start, offset) {
    const remaining = start + offset - (await read()).at;
    if (remaining > 0) await wait(remaining);
    return read();
  }
  async function press(selector, label) {
    const before = await read();
    if (mode === 'trusted') await page.locator(selector).click();
    else await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const after = await read();
    assert.equal(after.clicks, before.clicks + 1, `${label}: missing or duplicate click`);
    assert.equal(after.action.label, label);
    assert.equal(after.action.trusted, mode === 'trusted');
    if (mode === 'script') assert.equal(after.action.active, false, 'Script activation must not inherit a transient browser gesture');
    return after.action;
  }
  const mic = '[data-record-microphone]', play = '.desk-player button';
  try {
    const response = await page.goto(base.href, {waitUntil:'load'});
    assert.ok(response?.ok(), `Preview failed to load: ${response?.status()}`);
    await page.locator('#source-microphone').waitFor();
    await page.evaluate(installProbe);
    await page.locator('#source-microphone').click();
    await until(s => s.context === 'running' && s.mic === 'Start recording', 'Microphone tab or input generator unavailable');
    if (mode === 'script') await until(s => s.active === false, 'Transient activation did not expire', 10000);
    await press(mic, 'Start recording');
    const denied = await until(s => s.denied && s.mic === 'Try again', 'Permission denial did not offer retry');
    assert.deepEqual(denied.alerts, ['Microphone access is blocked. Allow access in your browser, then try again.']);
    assert.equal(denied.tracks.length, 0);
    const takes = [
      {hz:400, record:1750, delay:500, listen:670, next:'direct'},
      {hz:600, record:1910, delay:520, listen:850, next:'direct'},
      {hz:500, record:1750, delay:500, listen:670, next:'paused'},
      {hz:700, record:1910, delay:520, listen:850, next:'done'},
    ];
    let previousPlay;
    for (const [i, take] of takes.entries()) {
      const start = await press(mic, i ? 'Record again' : 'Try again');
      if (i) {
        assert.equal(start.paused, takes[i-1].next === 'paused', 'Record again must exercise the requested actual transport state');
        if (!start.paused) assert.ok(start.currentTime > 0 && start.at - previousPlay.at < takes[i-1].listen + 350, 'Direct re-record missed its playback window');
      }
      const recording = await until(s => s.recording && !s.hasPlayer && !s.hasSlider && s.oldReleased, 'Old playback lease survived capture start');
      assert.deepEqual(recording.tracks, [...Array(i).fill('ended'), 'live']);
      assert.equal(recording.frequencies[i], take.hz);
      assert.deepEqual(recording.alerts, []);
      await at(start.at, take.record);
      const stop = await press(mic, 'Stop recording');
      assert.ok(Math.abs(stop.at - start.at - take.record) < 300, 'Capture interval outside the requested reproduction window');
      const before = await at(stop.at, take.delay);
      assert.equal(before.mic, 'Record again', 'Final recording was not delivered by the requested playback point');
      assert.deepEqual(before.tracks, Array(i+1).fill('ended'));
      assert.equal(before.oldReleased, true);
      assert.equal(before.playerCount, i+1);
      assert.equal(before.source, i, 'Each take must own a different Blob URL');
      assert.ok(before.blob && before.hasSlider && before.rangeMax > 0);
      assert.equal(before.control, 'Play');
      assert.equal(before.disabled, false);
      assert.equal(before.currentTime, 0);
      assert.equal(before.progress, 0);
      assert.deepEqual(before.alerts, []);
      const played = await press(play, 'Play');
      previousPlay = played;
      assert.ok(Math.abs(played.at - stop.at - take.delay) < 250, 'Play click outside the requested stop-to-play window');
      const sample = await at(played.at, take.listen);
      const evidence = {id, take:i+1, hz:take.hz, next:take.next, recordingMs:stop.at-start.at, stopToPlayMs:played.at-stop.at, elapsedMs:sample.at-played.at, trusted:played.trusted, active:played.active, source:sample.source, currentTime:sample.currentTime, progress:sample.progress, duration:sample.duration, rangeMax:sample.rangeMax, readyState:sample.readyState, networkState:sample.networkState, events:sample.events, tracks:sample.tracks, errors:sample.errors, alerts:sample.alerts, diagnostics:[...diagnostics]};
      console.log(JSON.stringify(evidence));
      assert.ok(sample.at - played.at < take.listen + 250, 'Playback sample missed the requested time');
      assert.equal(sample.source, i);
      assert.equal(sample.mediaError, null);
      assert.deepEqual(sample.errors, []);
      assert.deepEqual(sample.alerts, []);
      assert.deepEqual(diagnostics, []);
      assert.ok(sample.events.playing > 0 && sample.events.timeupdate > 0, 'No native playing/timeupdate evidence');
      assert.ok(sample.readyState >= 2 && !sample.paused && !sample.ended);
      assert.equal(sample.control, 'Pause');
      assert.ok(sample.currentTime > 0.2 && sample.progress > 0.1, 'Both the native media clock and UI range must advance');
      assert.ok(Math.abs(sample.progress - sample.currentTime) < 0.45, 'Range does not follow the media clock');
      if (take.next === 'paused') {
        await press(play, 'Pause');
        const paused = await until(s => s.paused && s.control === 'Play', 'Native pause did not settle');
        assert.ok(paused.currentTime > 0 && paused.progress > 0);
      }
    }
    await page.locator('.desk').screenshot({path:`.cache/desk-media/${id}.png`});
    const ended = await until(s => s.ended && s.paused && s.control === 'Play', 'Final recording did not reach native ended', 5000);
    assert.ok(ended.events.ended > 0 && ended.currentTime > 1 && ended.progress > 1);
    assert.deepEqual(ended.errors, []);
    assert.deepEqual(ended.alerts, []);
    assert.deepEqual(diagnostics, []);
    console.log(JSON.stringify({id, result:'passed', environment:'Chromium viewport, synthetic microphone, native recorder and playback', screenshot:`.cache/desk-media/${id}.png`}));
  } catch (error) {
    const state = await read().catch(reason => ({probeUnavailable:reason.message}));
    console.error(JSON.stringify({id, result:'failed', error:error.message, state, diagnostics}));
    await page.screenshot({path:`.cache/desk-media/${id}-failure.png`, fullPage:true}).catch(reason => console.error(`Failure screenshot unavailable: ${reason.message}`));
    throw error;
  } finally {
    await evaluate('window.__deskMedia?.close()').catch(reason => console.error(`Input cleanup: ${reason.message}`));
    await page.close();
  }
}

const failures = [];
try {
  await mkdir('.cache/desk-media', {recursive:true});
  console.log(JSON.stringify({preview:base.origin + base.pathname, chromium:browser.version(), microphone:'synthetic Web Audio tones', physicalDevice:false}));
  for (const [width,height] of [[390,844],[1440,900]]) {
    for (const mode of ['trusted','script']) {
      try { await scenario(width,height,mode); }
      catch (error) { failures.push(error); }
    }
  }
} finally { await browser.close(); }
if (failures.length) throw new AggregateError(failures, `${failures.length} real-media scenario(s) failed; see the per-case records above.`);

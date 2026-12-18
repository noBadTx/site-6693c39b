# V4 local integration and verification — 2026-12-18

The latest repair candidate `43e9f1852a5b` descended from `main` at
`5cd8d40eb588`, but did not include the later V4 media/editor fixes in
`d47890f9b63c`. This branch merges that history instead of copying an older
repository over main. It preserves the short-duration display and control
calibration from the latest repair and keeps main's backend/configuration.

The complete private V4 handoff was read: four HTML fragments of
4000/4000/4000/3283 characters (15283 total) and instructions of 5695 characters.
The original is not copied into this public repository or exported assets.

## Implemented

- Retain V4 recording/playback leases, stale callback isolation, raw recorder
  output and media regression checks.
- Retain the single editable TXT/SRT editor, real timing, error correction,
  stop/resume edit preservation and rejection of unreliable subtitle alignment.
- Retain the Fast/Accurate selector, language selector, existing account/batch
  limits and current analytics, domains and contact settings.
- Preserve the latest button/spacing calibration and make file-panel whitespace
  clickable while keeping player, picker and microphone controls independent.
- Show positive subsecond durations and positions in milliseconds. The slider
  and subtitle intervals continue to use actual seconds, not formatted values.
- Accept `srt` in the event endpoint's format allowlist instead of dropping it.
- Replace the Unix-only postbuild environment assignment with a Node launcher.

## Executed evidence

`node scripts/check-desk.mjs` passed. It executes the candidate modules with
explicit boundary doubles; recognition in this suite is simulated, not a model
quality measurement.

`node scripts/check-preview-events.mjs` passed against an in-memory SQLite
database and the real Worker route. It applies the repository migration twice,
preserves an existing table, stores real events, filters unrelated fields,
preserves SRT format, verifies validation/rate limiting and confirms missing DB
bindings return 503. This does not verify a remote Cloudflare binding.

`node scripts/check-desk-ui.mjs http://localhost:8787` passed in installed Chrome
159, using the actual Desk component, recipe stylesheet, component stylesheet
and real backend event route with local SQLite. The fixture is not a substitute
for checking the exported Next site. No recognition Worker was substituted or
run in this UI suite.

| Viewport width | Input width | Input minimum height | Tab gap | Settings gap | Transcribe size |
| --- | --- | --- | --- | --- | --- |
| 1440 | 1080 | 184 | 26 | 16 | 180 × 49 |
| 390 | 354 | 184 | 8 | 16 | 354 × 49 |

The same suite passed file-panel corner/summary picker clicks, player/seek
isolation, invalid replacement retaining the existing input, keyboard source
switching, absence of an empty result, no horizontal overflow and native decode,
playback and seeking of a synthetic 6788-frame/16000 Hz WAV (0.42425 seconds).
Both summary and player show a nonzero duration. Screenshots/results are local
artifacts under `.cache/desk-ui/`, not public site assets.

`node scripts/check-desk-media.mjs http://localhost:8787` passed all four cases:
390×844 and 1440×900, each using trusted clicks and script activation. Each case
records/plays four takes, including rerecording directly during playback and
after pause, checks native clock and UI progress, source replacement and ended
tracks, and waits for the final native ended event. Input is synthetic Web Audio;
MediaRecorder and playback are native Chrome implementations. No physical phone
or physical microphone was used. Screenshots are under `.cache/desk-media/`.

The complete Next 16.4.5 production compilation and TypeScript check then passed,
generating all 14 static pages. RSC flattening, CSP generation (9 routes / 42
inline hashes) and `node scripts/check-desk.mjs --export` passed. Model asset
preparation/download was not repeated; this is not a claim that the entire
`npm run build` lifecycle, including model assembly, was executed.

The exported `dist` was served by Wrangler's real local Worker/D1 runtime on
`http://127.0.0.1:8788`, using canonical `wrangler.toml --env preview` and a local
application of migration 0004. The UI suite passed again at 1440 and 390 with the
same measurements above. A real HTTP `export` event with `format=srt` returned
200 and an event ID. The four-case native media suite was repeated against this
full exported site; all four cases passed. Its execution log is saved locally as
`.cache/desk-media-export.log`.

## Remaining gates

- The production compilation, exported-page checks and exported-site UI checks
  above passed; the unchanged 322 MB pinned model resources were not downloaded
  or rebuilt during this local verification.
- This patch does not change the speech decoder or claim to solve the observed
  Tiny/Small recognition errors or repeated model output. Fresh real inference,
  longer speech completeness and physical-device tests are separate gates.
- Repository `wrangler.toml` already binds preview `DB` to a different database
  from production, and `migrations/0004_shipsite_events.sql` creates both event
  tables additively. Shipsite reported its generated
  `wrangler.shipsite-preview.toml` omitted that binding. The deployment process
  must preserve the isolated preview binding and apply the migration to that
  preview DB; local SQL success does not prove that provisioning is repaired.
- Only a preview may be deployed. Do not merge to main or release to production
  without the owner's confirmation of the final preview.

## Repeat checks

Use locked project dependencies and provide Playwright plus its Chromium runtime
(or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed Chrome executable).
The browser scripts accept only an explicit local/preview URL and refuse the
production domain.

```text
npm run check:desk
npm run check:events
npm run check:ui -- <candidate-preview-url>
npm run check:media -- <candidate-preview-url>
```

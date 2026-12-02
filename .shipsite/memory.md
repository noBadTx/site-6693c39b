# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-11-30 · 本站实现时可参考 https://soundtools.io/speech-to-text/；具体借鉴哪一部分尚未指定。 — owner's words: "实现可参考下这个竞品 https://soundtools.io/speech-to-text/" — examples, not rules: https://soundtools.io/speech-to-text/ (from dijiang:turn_e2618beb011f4578b80c)

## Never do
_(none yet)_

## Product decisions
- 2026-12-02 · Maker chose build: Implement and self-check the packaged preview, preserving design and the sign-in-free, local-only editor. For valid decoded audio expose an accessible Play imme — why: The approved PRD and pricing already specify the missing workflow and tiers. The previous build restored route rendering and the primary action; it did not fix the newly reached playback/result path or implement commerce UI. Real browser ev (from run_f37aed46-7f2-infra-qa)
- 2026-12-02 · Maker chose build: In the actual release source, inspect each named registry entry and implement any missing dedicated native component from its route composition and ordered appr — why: The release gate names missing route implementations and an active checkout control, not a defect in the approved design or offer. The first observed sample error is an unresolved primary action; independently the frozen WAV has a zero-leng (from run_e0180ed3-c78)

## Open issues
- 2026-12-02 · The current local-audio test WAV contains only a 44-byte header and no audio frames; it belongs in the invalid-file test, not the successful playback test. — why: Only a nonempty speech recording can verify that visitors hear their own words at a transcript timestamp. (from run_e0180ed3-c78)

## Lessons
- 2026-12-02 · The Terms name Account as the place to manage or cancel a paid plan instead of sending buyers to other pages to find out where to cancel. — why: QA sent it back on /terms/ (from copy agent)
- 2026-12-02 · Verify on-device transcription with real speech in Chromium and WebKit: select a nonzero timestamp, replay, preserve corrections across retry, and reopen the actual UTF-8 download. — why: A short WAV and Chromium export passed while a WebKit export stayed disabled and a separate spoken MP3 lost edits on retry; decoding or showing a player is not delivery. (from run_f37aed46-7f2-infra-qa)

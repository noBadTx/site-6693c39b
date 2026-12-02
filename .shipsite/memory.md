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
- 2026-12-02 · Maker chose build: In the actual release source, inspect each named registry entry and implement any missing dedicated native component from its route composition and ordered appr — why: The release gate names missing route implementations and an active checkout control, not a defect in the approved design or offer. The first observed sample error is an unresolved primary action; independently the frozen WAV has a zero-leng (from run_e0180ed3-c78)

## Open issues
- 2026-12-02 · The current local-audio test WAV contains only a 44-byte header and no audio frames; it belongs in the invalid-file test, not the successful playback test. — why: Only a nonempty speech recording can verify that visitors hear their own words at a transcript timestamp. (from run_e0180ed3-c78)

## Lessons
_(none yet)_

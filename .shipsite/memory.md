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
- 2026-12-02 · Maker chose build: Keep the present layout and sign-in-free local replay/edit/TXT. In the marked example credit render literal straight quotes around "Sense and Sensibility, Chapt — why: QA now confirms guest CPU transcription and actual edited TXT, plus a working real example in both engines; the remaining D14 failure is the literal credit text. Pricing, Checkout and Account are static despite the approved workflows, and D (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · Maker chose build: Implement and self-check the packaged preview, preserving design and the sign-in-free, local-only editor. For valid decoded audio expose an accessible Play imme — why: The approved PRD and pricing already specify the missing workflow and tiers. The previous build restored route rendering and the primary action; it did not fix the newly reached playback/result path or implement commerce UI. Real browser ev (from run_f37aed46-7f2-infra-qa)
- 2026-12-02 · Maker chose build: In the actual release source, inspect each named registry entry and implement any missing dedicated native component from its route composition and ordered appr — why: The release gate names missing route implementations and an active checkout control, not a defect in the approved design or offer. The first observed sample error is an unresolved primary action; independently the frozen WAV has a zero-leng (from run_e0180ed3-c78)

## Open issues
- 2026-12-02 · QA keeps finding [page.pricing.job]: qa-agent:/pricing/: [launch payment] [done D13] There is no billing-period choice: both annual and monthly entries are always displayed. Neither Interview nor Studio can be selected f — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.pricing.interview-minutes]: qa-agent:/pricing/: [launch payment] [done D09] Interview’s 90-minute file limit and 600 monthly minutes are not implemented. The engine rejects any recording longer tha — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.pricing.studio-minutes]: qa-agent:/pricing/: [launch payment] [done D10] There is no Studio 4-hour file allowance or 2,400-minute meter. The same hard 30-minute cap applies to every recording. — ev — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.pricing.interview-queue]: qa-agent:/pricing/: [launch payment] [done D11] The five-file Interview queue is not implemented: the chooser and transcription desk handle exactly one file. — evidence: D — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.pricing.studio-batch]: qa-agent:/pricing/: [launch payment] [done D12] The Studio 20-file queue and grouped download are not implemented. Download TXT saves only one recording’s current rows. — evi — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.account.job]: qa-agent:/account/: [launch payment] [done D03] Account is the place the pricing FAQ tells buyers to cancel, but “Manage renewal” has only a support link. No cancel action, renewal st — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.account.guest-plan]: qa-agent:/api/pay/plan: [launch payment] [done D02] The signed-out plan endpoint returns 503 payments_not_connected instead of the Free plan’s limits. Reading Free limits shoul — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · QA keeps finding [page.checkout.job]: qa-agent:/checkout/: [launch payment] [done D13] Checkout never reads the chosen plan or calculates the first and renewal totals. The page describes comparing them but displays neith — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_a8305147-9b7-infra-qa)

## Lessons
- 2026-12-02 · Check Free plan and usage reads with Google and payments disconnected; require the same server-verified entitlement contract to drive paid checkout, Account and the on-device desk. — why: A provider-wide 503 broke the public Free read, and static price and limit tables hid the fact that the desk still enforced only the Free tier. (from run_a8305147-9b7-infra-qa)
- 2026-12-02 · The Terms name Account as the place to manage or cancel a paid plan instead of sending buyers to other pages to find out where to cancel. — why: QA sent it back on /terms/ (from copy agent)
- 2026-12-02 · Verify on-device transcription with real speech in Chromium and WebKit: select a nonzero timestamp, replay, preserve corrections across retry, and reopen the actual UTF-8 download. — why: A short WAV and Chromium export passed while a WebKit export stayed disabled and a separate spoken MP3 lost edits on retry; decoding or showing a player is not delivery. (from run_f37aed46-7f2-infra-qa)

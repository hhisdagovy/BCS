# Legal Review — claude/risk-simulator-mobile-responsive-obj31t — 2026-06-16

**Verdict:** PASS
**Scope:** Risk-Simulator change set on this branch. In-scope for this review: `index.html` (Risk Simulator section + inline CSS/JS), `assets/js/bcs-replay.mjs` (replay engine), `CLAUDE.md` (docs), `.claude/self-grades.md` (internal dev notes). The branch carries other unrelated files; only the named change set was reviewed per the request.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel. This reduces risk; it does not certify legal compliance.

## Summary
The change adds an Exit-model toggle (Actual, TP1, TP2, Scaled) and a timeframe selector to the index Risk Simulator. Three of the four exit models are hypothetical profit-taking strategies modeled over recorded signal outcomes, which is the primary legal exposure. The author already fenced the new scenarios at every surface: a plain-language modeled disclaimer outside the receipt skin, a per-mode "MODELED ... EXITS" line in the receipt fine print, and conditional ("if every winner exited at TP1") chart subtitles. I verified each fence is adequate, that the modeled numbers are substantiated by live resolved-signal data, that the `actual` workbook math is unchanged (54/54 reference test passes), and that no return guarantee or financial-advice framing was introduced. No CRITICAL or HIGH issues. No fixes were required.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| 1 | INFO | index.html:3616 | Modeled fencing | Section disclaimer outside the receipt skin names all four exit models as hypothetical illustrations applied to recorded outcomes, states not a real account / not a measured fill / not a guarantee / past-performance, links `disclaimer`. Adequate. | Verified, no change |
| 2 | INFO | index.html:3523 | Modeled fencing | Receipt fine print: "MODELED OUTCOME FROM HISTORICAL REPLAY", dynamic per-mode `[data-exitline]`, "NOT A GUARANTEE OF FUTURE PERFORMANCE". Skinned fence, backed by #1. | Verified, no change |
| 3 | INFO | index.html:4773-4784 | Substantiation / framing | Scenario subtitles use conditional/hypothetical phrasing; fine-print map labels TP1/TP2/Scaled as MODELED. Honest, no measured-as-real claim. | Verified, no change |
| 4 | INFO | index.html:4979-5004 | Substantiation | Simulator data is live `bcs_signals` resolved rows (status=Closed, exit_reason present) through `normalizeSignals`/`runReplay`. Numbers are modeled from real data; slider only scales display. | Verified, no change |
| 5 | INFO | index.html:4746-4770 | Substantiation | Timeframe windowing anchors on the latest closed trade, not wall-clock now; date labels derived from real data spans (no hardcoded "Nov 2025"). Matches the MEMORY.md key-data fact. | Verified, no change |
| 6 | INFO | bcs-replay.mjs:31-127 | Modeled vs measured | `exitMode` added; `actual` path unchanged (locked workbook midpoints); non-`actual` modes documented as hypothetical illustrations; losers always keep their actual loss bucket (engine never invents winners or removes losing trades). | Verified, no change |
| 7 | INFO | options-risk | disclaimer.html | Options-specific risk, hypothetical/closed-signal outcomes, and past-performance limitations are all already covered by the linked Risk Disclaimer. | Verified covered |

## Fixes applied on the spot
None required. The fences the author added are adequate and were verified against the baseline disclaimer.

## Verification performed
- `node scripts/test-replay.mjs` -> 54/54 pass, confirming the `actual` (workbook-reference) path math is unchanged by the `exitMode` addition.
- Grepped the changed `index.html` for return-guarantee triggers (`guarantee|risk-free|you will make|can't lose|double your`): only two hits, both protective or benign (a CSS comment "GUARANTEED height" and the fence copy "NOT A GUARANTEE OF FUTURE PERFORMANCE"). No actual guarantee of returns.
- Confirmed the plain-language modeled disclaimer sits OUTSIDE the receipt skin (index.html:3616, after `.idx-sim-results` closes), per the prior Operating Lesson that a skinned stamp is not an adequate sole fence.
- Confirmed `disclaimer.html` already covers hypothetical scenarios, closed-signal outcomes, options-specific risk, and past performance, so the new hypothetical modes inherit adequate detailed coverage via the `disclaimer` link.
- Confirmed `.claude/self-grades.md` additions are internal dev notes with no public-facing copy, returns, or testimonials. `CLAUDE.md` changes are docs.

## Recommendations (not auto-fixed)
- LOW: The receipt labels "TOTAL RETURN" and "ENDING EQUITY" read like a real-account statement. They are adequately fenced by the receipt's own "MODELED REPLAY" header/stamp and the section disclaimer, so this is not exposure. If future copy work touches this block, consider "MODELED RETURN" / "MODELED ENDING EQUITY" for belt-and-suspenders clarity. Not required now.
- LOW: The `actual` exit mode is itself a modeled bucket-midpoint replay, not a measured fill. The section disclaimer correctly groups it with the hypothetical models, which is the conservative call. Keep it that way; do not re-label `actual` as a measured/real result.

## Blocking items (need owner decision)
None.

## Residual risk
Low. The exposure of publishing several hypothetical performance scenarios that produce different (and some losing) numbers is mitigated by consistent modeled/hypothetical/not-a-guarantee fencing at the section, receipt, and chart levels, plus a link to a detailed Risk Disclaimer that already addresses hypothetical results and options risk. A licensed attorney should still confirm that BCS's overall public performance presentation (this simulator plus track-record.html) meets the disclosure standard for hypothetical/modeled performance in the jurisdictions BCS markets to. This report reduces liability; it does not certify compliance and is not a substitute for licensed legal counsel.

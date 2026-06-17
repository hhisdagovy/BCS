# Legal Review — claude/crest-stamp-bottom-left-nrey02 — 2026-06-16

**Verdict:** PASS
**Scope:** 2 files changed vs origin/main (`index.html`, `.claude/self-grades.md`)
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel. This reduces risk; it does not certify legal compliance.

## Summary
The change set rebuilds the Risk Simulator account-size control on `index.html` from 5 discrete stops to a continuous linear $1 to $100k drag, plus a "Custom?" escape hatch for larger amounts clamped to $10M. Account size is a pure multiplier passed to the bcs-replay engine, the engine math is untouched, and `node scripts/test-replay.mjs` is 54/54. The modeled-vs-measured fence is fully intact: the receipt MODELED REPLAY crest stamp, the receipt fine print ("MODELED OUTCOME FROM HISTORICAL REPLAY... NOT A GUARANTEE OF FUTURE PERFORMANCE"), and the plain-language section disclaimer outside the receipt skin are all unchanged. No new copy introduces a return guarantee or financial-advice framing. No fixes were required.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| 1 | INFO | index.html r-stamp CSS | Modeled fencing | The crest "bottom-left" move named in the PR title is already present on origin/main; the `.r-stamp` rule is byte-identical between origin and HEAD. No stamp-position change is actually in this diff. Stamp fence present and intact. | No action |
| 2 | INFO | index.html:3514-3525 | Modeled fencing | New continuous slider + custom escape hatch. Tiny ($1) and large (up to $10M) values are pure multipliers on the modeled replay; they scale the dollar readout only, never the modeled percentage, and cannot fabricate a measured result. | No action |
| 3 | INFO | index.html new copy | Returns / advice | Only new visible strings are "Custom?", "Set", a numeric placeholder ("250,000"), and a result pill showing the chosen dollar amount. None assert a guarantee, a real account, or personalized advice. | No action |

## Fixes applied on the spot
None. The fence was already adequate and no liability was introduced.

## Recommendations (not auto-fixed)
- LOW: The custom input clamps to $10M (CUSTOM_CAP) and the slider floor is $1. Both extremes are framed as the visitor's own hypothetical "account size," which is correct. No change needed, but if marketing ever surfaces a default large value as an example, keep it framed as hypothetical.
- LOW (process): The PR title references a stamp-position move that is not in this diff (already on main). Worth noting in the PR body so the reviewer/merger is not looking for a change that is not there.

## Blocking items (need owner decision)
None.

## Residual risk
Low. The account-size control is a presentation-layer multiplier over a fenced, modeled replay of resolved signals. The modeled percentage and the three-layer fence (crest stamp, receipt fine print, plain-language section disclaimer with past-performance language and a Risk Disclaimer link) are independent of account value, so no slider position can present a modeled figure as measured or guaranteed. A licensed attorney should still own the binding disclaimer wording in `disclaimer.html`; this review does not certify it.

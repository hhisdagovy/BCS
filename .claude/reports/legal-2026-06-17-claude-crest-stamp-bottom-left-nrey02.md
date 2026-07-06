# Legal Review — claude/crest-stamp-bottom-left-nrey02 — 2026-06-17

**Verdict:** PASS
**Scope:** 1 file changed vs origin/main (`index.html`; +64/-54). Internal-only docs/logs in `.claude/` were noted in the request but are not in the code diff vs origin/main and carry no marketing/legal surface.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel. This reduces risk; it does not certify legal compliance.

## Summary
This PR is the layout follow-up on top of the already-merged Risk Simulator slider rebuild (PR #249). The only code change is a CSS grid restructure of the `#risk-simulator` section on `index.html`: the control deck (account slider + timeframe + exit-model toggles) was relocated into the results grid via named grid areas (desktop: receipt left, chart top-right, controls bottom-right; mobile: controls -> chart -> receipt), and the equity chart was contained within its card to fix an earlier full-bleed overflow. No copy was added or changed. No performance claim, guarantee, or advice framing was introduced. The modeled-vs-measured fence is fully intact and byte-identical to origin.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| - | - | - | - | No CRITICAL/HIGH/MEDIUM/LOW findings. | None needed |

## Fixes applied on the spot
None. The diff introduced no liability.

## Verification performed
- **Three-layer modeled fence intact and unchanged vs origin (lens 3, CRITICAL surface):**
  1. Receipt MODELED stamp — SVG "BLUE CHIP SIGNALS / MODELED REPLAY" + crest (index.html ~3559-3573).
  2. Receipt fine print — "MODELED OUTCOME FROM HISTORICAL REPLAY. ... NOT A GUARANTEE OF FUTURE PERFORMANCE." plus per-mode `data-exitline` (index.html:3556).
  3. Plain-language section disclaimer outside the receipt skin — `.idx-sim-disclaimer` (index.html:3672-3674): states modeled, hypothetical exit models, not a real account, not a measured fill, not a guarantee, "Past performance is not indicative of future results," with `<a href="disclaimer">Risk Disclaimer</a>` link.
  - Confirmed zero `+`/`-` diff lines touch any fence text. The fences are unchanged.
- **Chart self-labels modeled (lens 3):** "Equity Curve · Modeled Replay" eyebrow retained (index.html:3582).
- **Exit-model honesty preserved (lens 3):** the relocated toggles keep their "Model:" `title` strings (TP1/TP2/Scaled described as models; Actual = "exits the Algo actually took"). No "bots" language.
- **Return guarantees / advice framing (lenses 1, 2):** trigger grep on added lines only (`guarantee|risk-free|you will make|can't lose|double your|profit|return`) returned zero hits. No new copy at all.
- **Substantiation (lens 4):** no new numeric claims introduced; simulator continues to drive off the bcs-replay engine over resolved `bcs_signals` rows.
- **Engine math untouched:** `node scripts/test-replay.mjs` -> 54/54 passed.
- **BCS technical constraints:** no `overflow: hidden` introduced (the section uses `overflow-x: clip`); design tokens only; nav/footer untouched; no secrets/`config.js` touched; no auth/dual-check logic in scope.

## Recommendations (not auto-fixed)
None.

## Blocking items (need owner decision)
None.

## Residual risk
Low and unchanged from the prior approved state. This is a presentation-only change over an already-fenced modeled surface. The disclaimer baseline (`disclaimer.html`) remains comprehensive: educational-purposes-only, not registered with SEC/FINRA/CFTC, options-specific risk, past-performance language, and limitation of liability. As always, a licensed attorney should periodically review the live legal posture; this automated gate does not replace that review.

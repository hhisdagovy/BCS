# Legal Review — claude-risk-sim-receipt-chart — 2026-06-16

**Verdict:** PASS WITH FIXES
**Scope:** diff vs `origin/main` — `index.html` (Risk Simulator rebuild), `track-record.html` (control deck), `.claude/` agent-system docs.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel. Completed by the main assistant after the `legal-reviewer` agent applied its fix but stalled before writing this report; the fix was independently verified.

## Summary
The homepage Risk Simulator now shows modeled performance figures (total return, modeled gain, ending equity, worst drawdown) on a public marketing surface. The receipt already carried a `MODELED` crest stamp and fine print ("NOT A GUARANTEE OF FUTURE PERFORMANCE"), but a stylized receipt skin is weak as the sole legal fence. One CRITICAL fix was applied: a visible, plain-language modeled disclaimer placed outside the receipt skin, with "past performance" language and a link to the Risk Disclaimer page. No return guarantees, fabricated proof, exposed PII, or secrets were found. Modeled figures are engine-derived (substantiated), not invented.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| 1 | CRITICAL | index.html:~3558 | Modeled-vs-measured fencing | Modeled performance figures on a public surface fenced only by a stylized receipt (stamp + fine print). Needs a clear, plain-language, non-stylized "modeled, not a guarantee, past performance" disclaimer that a regulator/visitor cannot miss. | Fixed on spot |
| 2 | PASS | index.html (receipt) | Return guarantees | No "guaranteed/risk-free/you will make" language. Figures presented as modeled. | None |
| 3 | PASS | index.html / track-record.html | Substantiation | Figures come from the bcs-replay engine over resolved signals; account size is the only user input and it cannot fabricate a measured result. | None |
| 4 | PASS | index.html | Fabricated proof | No testimonials, reviews, or endorsements added. | None |
| 5 | PASS | assets/images/Crest logo.png | IP/trademark | Crest is BCS's own asset; no third-party marks introduced. | None |
| 6 | PASS | .claude/* | Privacy/secrets | Internal agent docs only; no PII, no secrets, `%%PLACEHOLDER%%` tokens intact. | None |

## Fixes applied on the spot
### index.html — section-level modeled fence (added `.idx-sim-disclaimer`)
Before:
> (no visible disclaimer outside the receipt; only the receipt's MODELED stamp and small fine print)
After:
> Modeled outcome from a historical replay of resolved signals at balanced risk and actual exits. It is not a real account, not a measured fill, and not a guarantee of future performance. Past performance is not indicative of future results. [Risk Disclaimer].

Rationale: A financial product that publishes performance numbers must fence them as modeled in plain language a reasonable visitor cannot miss, and disclose that past performance does not predict future results. A decorative receipt is not, on its own, an adequate disclosure. Tokens only, no em dashes, links to the existing `disclaimer.html`.

## Recommendations (not auto-fixed)
- MEDIUM: Consider a one-line options-risk reminder ("options trading involves substantial risk of loss") on the simulator, or confirm the linked Risk Disclaimer already carries it.
- LOW: `REF# BCS-0241` and `NOV 25 – JUN 26` on the receipt are cosmetic; ensure the date range matches the real data window when the section is finalized.

## Blocking items (need owner decision)
- None. No binding contractual terms, pricing, or refund language was changed.

## Residual risk
The modeled figures are now well fenced for a marketing surface. A licensed attorney should still review the overall performance-marketing posture and the linked Risk Disclaimer for completeness (options-risk disclosure, jurisdiction). This review reduces risk; it does not certify compliance.

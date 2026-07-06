# Legal Review — fix/2026-07-06/briefing-fallback-tolerance — 2026-07-06

**Verdict:** PASS
**Scope:** 1 file changed vs origin/main (scripts/briefing-template.mjs, staged as new file; restores a file that exists on main, with one tolerance-logic edit)
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel.

## Summary
This is an internal ops script (daily briefing scaffold), not a public-facing marketing or performance surface. The only substantive change versus `origin/main`'s copy of the same file is widening the Twelve-Data-vs-Finnhub cross-vendor price agreement check from a fixed $0.05 tolerance to `max($0.05, 0.1% of price)`, with an updated code comment explaining why (cross-vendor consolidated prints commonly differ by several cents even when both are correct). No user-facing copy changed. Verdict: PASS, no fixes needed.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| — | — | — | — | No CRITICAL/HIGH/MEDIUM/LOW findings | N/A |

Confirmed by direct diff against `origin/main:scripts/briefing-template.mjs`: the change is confined to the tolerance constant (line ~91 comment, line ~111-113 code) and its error message. All other lines are byte-identical to main.

Lens-by-lens:
1. **Return guarantees** — N/A. Script emits price data and a fill-in-the-blank narrative template for a downstream drafting session; no promised-return language exists in this file.
2. **Advice framing** — N/A. Not member-facing; internal content-generation scaffold.
3. **Modeled vs measured** — N/A. This script deals with real market quotes (Polygon/Twelve Data/Finnhub), not the bcs-replay modeled-outcome engine. It explicitly instructs the downstream writer to "restate faithfully, never invent" and never retype a pre-filled number, which supports substantiation discipline elsewhere.
4. **Substantiation** — Strengthened, if anything: the wider tolerance is a truthful acknowledgment that independent vendor quotes for the same close commonly differ by a few cents, reducing false-negative aborts without weakening the underlying trust gates (both Twelve Data agreement with Polygon's prior bar at ±$0.02, and now Finnhub agreement at ±max($0.05, 0.1%)). All three gates still must pass or the function returns null and the caller exits 2 (no publish on unresolved data).
5. **Fabricated social proof** — N/A, no testimonial/proof content in this file.
6. **Options risk disclosure** — N/A, not a performance/strategy display surface.
7. **IP/trademark** — N/A, only nominative references to data vendors (Polygon, Twelve Data, Finnhub) as API endpoints, consistent with existing codebase usage.
8. **Privacy/PII** — Checked. `SUPABASE_SERVICE_ROLE_KEY` and API keys (`POLYGON_API_KEY`, `POLYGON_API_KEY_2`, `TWELVE_DATA_API`, `FINNHUB_API`) are read from a local `.env` at runtime via `loadEnv()`; no key values are hardcoded or committed. Grep for secret/key trigger strings returned only parameter names and env-var references, never literal values. No PII in the file.
9. **Contract consistency** — N/A, no pricing/billing/refund/terms content touched.
10. **Marketing/email compliance** — N/A.
11. **Defamation** — N/A.

## Fixes applied on the spot
None required.

## Recommendations (not auto-fixed)
- None. The change is a sound, narrowly-scoped data-quality fix with a clear rationale documented in the code comment.

## Blocking items (need owner decision)
- None.

## Residual risk
None identified beyond the general residual risk that this script's output feeds a downstream Haiku-drafted member/public-facing briefing; that downstream briefing content (once written) would be the surface requiring review under the standard lenses (return promises, sourcing, advice framing) if and when it is published verbatim to members. This script itself only prepares sourced, real numbers and instructs the drafting model not to invent or retype figures, which is the correct guardrail. A licensed attorney should still be consulted for any binding compliance sign-off; this review only reduces liability exposure in the reviewed diff.

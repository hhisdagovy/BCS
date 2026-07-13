# Legal Review — legal/2026-07-12 — 2026-07-12

**Verdict:** PASS
**Scope:** Weekly batch, PRs #453-473 merged 2026-07-05 through 2026-07-11 (window 2026-07-05..2026-07-12), diffed as `292839e..origin/main` (292839e = last week's legal review merge, PR #452). 97 files changed, 4182 insertions / 2467 deletions. PR #474 is still open (same-day distillation PR) and out of scope for this batch per the invoker's instruction; it will be covered next week once merged.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel.

## Summary
This week's batch is dominated by internal chore/perf/hygiene/distillation PRs plus five substantive changes: a nav dropdown-flicker fix, a mobile-scroll/index-header fix, a "public proof / deploy boundaries" hardening PR, and a large new AAPL guides content build. None introduce a return guarantee, fabricated testimonial, or unfenced modeled-as-measured figure. The most legally relevant finding is that PR #468 actively *removed* two pre-existing liability risks (a curated fallback trade list and a hardcoded "KNOWN_FLOOR" inflating the live signals-delivered count) — a risk reduction, not a new issue. No CRITICAL or HIGH issues found; no fixes were needed this run.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| — | — | — | — | No CRITICAL/HIGH/MEDIUM findings this week. | — |

## Fixes applied on the spot
None needed.

## Recommendations (not auto-fixed)
- None. The week's diff is clean against all 11 lenses.

## Blocking items (need owner decision)
- None.

## Detail: what was checked

**Proof-surface substantiation (#468, "harden public proof, deploy boundaries, and readiness scans"):**
- `assets/js/pages/index-app.js` and `assets/js/pages/track-record-app.js`: removed the `FALLBACK` array of six curated fake closed trades that previously rendered on the homepage tape when the live Supabase fetch returned nothing (now shows "Recent closed signals are unavailable." instead of silently substituting invented trades as if real). Also removed the `KNOWN_FLOOR = 713` floor that artificially inflated the live `total_alerts` headline number if the real count fell below it; the headline now always reflects the live RPC value with no floor. Both changes are pure liability reduction — they eliminate a fabricated-proof / unsubstantiated-number risk that existed on `main` before this PR, they do not introduce new copy.
- `index.html` / `track-record.html`: "Since November 2025" hardcoded date label replaced with "Live database total" — removes a hardcoded date claim, consistent with the CLAUDE.md Risk Replay Engine rule against hardcoding the resolved-data window.
- `scripts/check-secrets.sh`, `scripts/inject-config.mjs`, `scripts/build-pages-artifact.mjs`: secret-injection pipeline hardened — writes now scoped to a generated `_site` directory only (never tracked source), `--strict` mode fails the build if any `%%TOKEN%%` placeholder is left unresolved or a real value leaks into the debug JSON printout (debug mode now prints configured key *names* only, not values). No real API key or Supabase credential appears in any diff; ran `node scripts/legal-guards.mjs` — passes (6 member pages, track-record fences, 640 tracked files scanned clean).

**Nav dropdown flicker fix (#466):** `assets/js/nav-dropdown.js` — pure interaction-timing fix (treats moving from a dropdown into its parent `<ul>` as "still inside" so hover-close doesn't fire prematurely). No copy, no auth, no legal surface.

**Mobile scroll / index header fix (#460):** `assets/css/global.css`, `index.html` — mobile nav overlay sizing switched to `inset: 0` with safe-area padding, `overflow-x: clip` retained (CLAUDE.md Rule 8 honored, never `overflow: hidden`). Homepage hero label date hardcode removed per above. No claims changed.

**Backend auth fix (`0a15abf`, part of this window):** `backend/routes/admin.py` restored missing `os`/`session` imports; `backend/routes/auth.py` fixed a `NameError` referencing `app.logger` (now correctly `state.app.logger`) inside `_supabase_staff_from_token`. Confirmed the dual admin/staff check is intact: `admin_required` in `backend/routes/auth.py` checks `bcs_site_staff` table membership OR `profiles.role` in (`admin`,`staff`,`owner`,`super_admin`) — both paths present, matching CLAUDE.md Rule 9. This is a bug fix restoring working auth, not a change to the auth model.

**AAPL guides field desk (#469):** New `assets/css/pages/aapl-guide-desk.css` (1025 lines, page-scoped, no new framework) and rewritten `pages/guides/aapl-options-volume.html`, `aapl-orderly-pullbacks.html`, `aapl-product-cycles.html`. Content is framed as educational: explicit disclaimer language present in the diff ("educational heuristics — not guarantees", "Product-cycle trades are educational frameworks, not guarantees. Options around events can expire worthless.", "educational only" on the flow-scoring tool). Grepped added lines for guarantee/testimonial/win-rate/risk-free triggers — zero hits on live claim language (all hits were either CSS percentages, prior review-note prose, or the disclaimers themselves). No fake testimonials, no fabricated performance numbers, no third-party marks used outside nominative reference (AAPL ticker, generic "reviews"/"social media" as concepts, not lifted copyrighted text).

**Legal-guards script (`scripts/legal-guards.mjs`):** unchanged in behavior but extended this week with two new assertions (added, not weakened): homepage/track-record must not use a curated `FALLBACK` array, and must not floor `total_alerts` with a `KNOWN_FLOOR`/`Math.max` pattern — codifying the #468 fixes above as a permanent regression guard. Ran the script: passes clean.

**Everything else in the window** (#453, 454, 455, 456, 457, 458, 461, 462, 463, 464, 465, 467, 470, 471, 472, 473) is internal ops/CI/hygiene/perf/distillation tooling with no user-facing copy, no PII, no secrets, no auth-model changes, and no performance claims. Confirmed via full-diff trigger grep across the entire week (`guarantee|guaranteed|risk-free|riskless|you will (make|earn)|can't lose|double your|testimonial`) — every hit was either a prior review note discussing the *absence* of such language, or the AAPL guide disclaimers listed above; no live violating copy anywhere in the diff.

## Residual risk
None material identified this week. Standing residual risk (carried from prior weeks, unchanged by this batch): the weekly cadence means any legal issue merged mid-week is live for up to 7 days before this batch catches it (accepted trade-off per CLAUDE.md PR Gate — Legal Review, owner-accepted 2026-06-19). PR #474 (same-day distillation PR, still open) was not deep-reviewed this run per the invoker's scope; it should be covered in next week's batch once merged. As always, this review reduces liability risk; it is not a substitute for licensed legal counsel and does not certify regulatory compliance.

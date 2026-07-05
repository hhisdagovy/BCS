# Legal Review — legal/2026-07-05 — 2026-07-05

**Verdict:** PASS
**Scope:** 123 files changed, +32,446/-28,071 lines. Diffed `origin/main` at PR #401 merge commit (`91aa85d`, "perf: signal-tsla — clean, no fix needed (2026-07-02)") against `origin/main` at PR #451 (`fa6df16`). This spans PRs #402 through #451: Flask backend modularization (#429), SQLite→Supabase cutover (#422, docs in #418), Stripe webhook fixes (#417, #424), Playwright CI smoke suite (#419, #423), five public-page CSS/JS splits (#412, #414, #426, #428, #438), nav dropdown unification (#407, #409, #410), homepage WITHOUT/WITH pill overlap fixes (#443–#449), track-record broker-cost simplification (#439, #440), three new pitch decks (#405), and a batch of memory-flywheel/think-bank/CI chores.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel.

## Summary
This week's change set is unusually low-risk: most of the diff is Flask module extraction, CSS/JS file splits with no copy changes, CI/test infrastructure, and memory/think-bank housekeeping. The two surfaces with real legal exposure — the track-record Potential Return simplification (#439/#440) and three new investor/sales pitch decks (#405) — were both reviewed in full. No CRITICAL or HIGH issues were found; no fixes were required on this branch. A new automated `scripts/legal-guards.mjs` check (added this week, part of #429/#432 CI hardening) now runs the track-record disclaimer fence and a repo-wide live-secret scan as a standing guard, which is a durable risk reducer.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| 1 | MEDIUM | track-record.html:195 | Modeled/measured fencing | #439/#440 removed the verbose caption "gross · 10% base risk · BS repriced when data allows · before broker costs" down to "10% Base Risk" and dropped the broker-cost slider UI. The core fence (`Modeled` column tag at line 212, "Modeled, not measured fills" methodology text at line 109, fill/timing/fee disclaimer at line 112-113) is untouched and still present. The shortened caption alone, read in isolation, is weaker than before. | Recommended: restore a short "gross, modeled" qualifier near the caption for defense-in-depth (see Recommendations). |
| 2 | LOW | pitch-decks/*.html | Substantiation | New investor/sales decks state historical stats (791 signals, 49% TP1 rate, per-ticker win rates, 218 resolved trades) that match the live `bcs_signals_marketing_stats` RPC data window (March–June 2026) referenced on `track-record.html`. Decks are not linked from any public page (verified via repo-wide grep) so they carry no live-traffic exposure today, but will if attached to an email or shared externally. | Recommended: re-verify figures against `bcs_signals_marketing_stats` immediately before every external send, since the underlying stats update as more trades resolve. |

## Fixes applied on the spot
None. No CRITICAL or HIGH issues were found in this window's diff.

## Recommendations (not auto-fixed)
- **track-record.html Potential Return caption** (MEDIUM): consider restoring a one-word qualifier, e.g. "10% Base Risk · gross" or "10% Base Risk · modeled", so a visitor who only reads the caption pill (not the expandable methodology or the column header tag) still sees a fence at the point of the number. The full fence is intact elsewhere on the page; this is defense-in-depth, not a live gap.
- **Pitch decks** (LOW): before any external distribution (investor email, sales outreach), re-run the stats against current `bcs_signals_marketing_stats` output. The decks are static HTML/PDF snapshots and will drift from the live track record as new trades resolve.
- **`scripts/legal-guards.mjs`** (LOW, informational): good addition this week. Consider extending it to also assert the `tr-modeled-tag`/"Modeled" column header and the Potential Return caption text, since that is exactly the surface #439/#440 touched. This would have caught finding #1 automatically.

## Blocking items (need owner decision)
None.

## Residual risk
- The fundraising deck (`pitch-decks/bcs-fundraising-deck.html`) correctly placeholders raise amount/valuation/instrument rather than inventing numbers — good discipline, no action needed, but any future numbers added there (MRR, growth rate, CAC) should go through this same weekly gate before external use, since investor materials carry securities-offering risk (Reg D/general solicitation) that is outside this agent's lens set and should get real counsel review before any capital raise begins.
- `backend/routes/auth.py` `_supabase_staff_from_token` (used by API/agents routes) correctly implements the dual admin check (`bcs_site_staff` OR `profiles.role` in admin/staff/owner/super_admin); the separate Flask-session `admin_required` decorator is a pre-existing, unrelated legacy gate and was not weakened by the modularization. No action needed, noted for completeness.
- Stripe webhook test fixtures (`whsec_lifecycle_test_secret`, `sk_test_dummy`, `service-role-test-key`) are clearly dummy values, not real secrets. No live keys, JWTs, or PII found in the added lines of this diff (confirmed via `scripts/legal-guards.mjs` and manual grep for emails, `sk_live`/`whsec_`, `SUPABASE_SERVICE_ROLE_KEY` literal values).
- This review covers the stated 7-day window's diff only. A licensed attorney has not reviewed BCS's disclaimers, terms, or this week's changes; this report reduces risk, it does not certify legal compliance.

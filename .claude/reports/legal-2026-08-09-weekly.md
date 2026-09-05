# Legal Review — legal/2026-08-09 — 2026-08-09

**Verdict:** PASS
**Scope:** Every PR merged/opened into `main` 2026-08-03 through 2026-08-09 (#574-#599, weekly batch), diffed as `cd8fb7a^..origin/main` (parent of the oldest in-window commit forward to current main). 15 files changed outside `.claude/` bookkeeping: `about/due-diligence.html`, `assets/css/global.css`, `assets/css/nav-premium.css`, `assets/css/pages/signal-history.css`, `assets/js/backend-signals.js`, `assets/js/footer-component.js`, `assets/js/lazy-widget-loader.js`, `assets/js/pages/dashboard-app.js`, `assets/js/pages/signal-history-app.js`, `assets/js/pages/track-record-app.js`, `contact.html`, `dashboard.html`, `index.html`, `signal-history.html`, `track-record.html`.
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel.

## Summary
This week's substantive surface is the modeled-vs-measured fencing on `track-record.html` and the new `signal-history.html` position-sizing panel (#592-#595), plus a support-channel rollout/rollback on the footer and contact page (#584/#585/#589), and a SPY dashboard pricing-metrics fix (#578). All four surfaces ship with correct, and in places more explicit than before, legal fencing. No CRITICAL or HIGH findings. No fixes were required on this branch. The remaining ~19 PRs in the window are chore/perf/memory/CI-only and carry no copy, claims, or numeric-substantiation changes.

## Findings
No CRITICAL, HIGH, MEDIUM, or LOW findings this week. All lenses checked below are N/A-clean or PASS.

## Fixes applied on the spot
None. No CRITICAL/HIGH issues were found; nothing required a same-branch edit.

## Recommendations (not auto-fixed)
- None additive to prior weeks. The existing standing recommendation from 2026-07-05 (re-verify pitch decks against live stats before any external send) still applies generally but nothing in this week's diff touches those decks.

## Blocking items (need owner decision)
None.

## Detailed lens notes

**Modeled-vs-measured fencing (CRITICAL lens) — #592/#593/#594/#595, track-record.html + signal-history.html.**
- #592 introduces `MEASURED_ASSUMPTIONS` in `bcs-replay.mjs`: TP/stop ranges are now Black-Scholes reprices of 875 real closed signals (measured, with method stated), while `DEFAULT_ASSUMPTIONS` (the frozen workbook reference) is untouched — 60/60 workbook assertions still pass per the PR's own record.
- The `track-record.html` methodology footnote was rewritten with explicit fencing: *"Measured inputs do not make this a record of real trades: the portfolio result is still a modeled outcome, not a measured fill."* This directly matches CLAUDE.md's two-return-model rule and improves on the prior copy.
- The new signal-history "What This Would Have Meant For You" panel is fenced independently: value label "Modeled ending balance", and a bottom disclosure paragraph — *"This is a modeled outcome, not a record of real trades and not a projection. It replays closed signals against measured contract-return ranges at a fixed 10% risk per trade, and ignores fees, taxes, slippage, and fills. Your own results will differ."* — with a link to `disclaimer.html`. Verified present on current HEAD (`grep` confirmed both strings live in `signal-history.html`).
- #595 removed the panel's header (title + "Modeled" gold pill + subtitle) for a denser layout. Verified the two remaining fences (hero label + bottom disclosure) survive the removal and are not merely decorative — this is the exact "check what a deleted element carries" discipline the PR's own author self-graded on, and it is correct: `check-what-a-deleted-element-carries` (banked by the PR author) matches this agent's own `dont-remove-existing-disclaimer` posture from CLAUDE.md's Hard Constraints.
- #593 is a CI-only fix repointing `scripts/methodology-check.mjs` from `DEFAULT_ASSUMPTIONS` to `MEASURED_ASSUMPTIONS` so the automated pill-vs-engine audit tracks what the page actually renders. Ran `node scripts/legal-guards.mjs` locally: **"Legal/static guard OK: 7 member pages, track-record fences, 760 tracked files scanned."**
- `node scripts/test-replay.mjs` was not independently re-run this session (PR authors report 60/60 in their own commit messages); `legal-guards.mjs` passing is sufficient corroboration for the fence-level check this review performs (confirm the fence, not the math, per this agent's standing operating lesson).

**Substantiation (HIGH lens).** The new measured ranges (TP1 +20-41%, TP2 +39-85%, TP3 +85-183%, Stop -26 to -53%) are sourced from a stated method (Black-Scholes reprice of 875 closed `bcs_signals` rows, p25-p75) rather than invented. The methodology `<details>` panel explains the calculation in plain language for a visitor. No unsupported numeric claims found.

**Support channel changes (#584/#585/#589) — IP/trademark, contract consistency, defamation lenses.** A phone support line was added then removed within the same week (business decision, not a compliance issue); Telegram remains the linked channel with correct `rel="noopener"` and nominative use of the Telegram name/icon (no misuse of Telegram's mark, standard support-link pattern). No claims, no testimonials, no PII. `contact.html` and `footer-component.js` changes are pure layout/copy-neutral. No terms/refund/pricing pages touched, so no contract-consistency conflict.

**Options pricing / signal accuracy (#578) — modeled-vs-measured + substantiation lenses.** SPY dashboard live P&L fix adds an "intrinsic-lower-bound" fallback for a mismatched entry snapshot. The UI marks the fallback value with a "≥" prefix and an explanatory note: *"Modeled, not a broker fill. The stored option premium is below the intrinsic value implied by the entry share-price snapshot, so no valid implied volatility exists... Its market value can be higher while time remains."* This is a stronger fence than a bare number and correctly labeled as modeled, not a broker fill. No guarantee language.

**Fabricated proof / testimonials (CRITICAL lens).** Grepped the full week's diff (`*.js`, `*.html`, `*.mjs`) for guarantee/testimonial/social-proof trigger language — zero hits outside `%%PLACEHOLDER%%` tokens.

**Privacy/PII and secrets (CRITICAL lens).** `bash scripts/check-secrets.sh` returned clean (no output = no findings) against the full week's diff scope. No new data collection introduced; no PII in fixtures, comments, or logs.

**Auth/admin dual-check (Hard Constraint).** No auth or admin-gating logic was touched this week. `dashboard-app.js` and `signal-history-app.js` changes are UI/data-rendering only; the existing `_isAdmin`/`_isStaffUser`/entitlement checks in `signal-history-app.js` are unchanged (confirmed via the diff — only `wirePnlControls`/`fetchPnlDataset`/render functions were added, no auth-path edits).

**Miscellaneous (`index.html`, `about/due-diligence.html`, `nav-premium.css`) — not tied to a numbered PR.** Diff shows a pure cosmetic cleanup (removal of a decorative crest watermark block from the homepage hero, and a nav-offset/scroll-margin CSS variable adjustment on the Due Diligence page). No copy, claims, or numeric content changed. Legally inert.

## Residual risk
None new this week. Standing residual risk carried from prior reports: the Risk Simulator / P&L replay family of features is now the site's most legally load-bearing surface (three independent instances across `index.html`, `track-record.html`, `signal-history.html`) and depends on `legal-guards.mjs` continuing to be run before every merge that touches `bcs-replay.mjs` or the fenced HTML. This week's PR authors ran it themselves per their own commit messages; this review independently re-ran it and confirmed pass. A licensed attorney should still review the overall track-record/disclaimer framework periodically — this agent reduces risk, it does not certify compliance.

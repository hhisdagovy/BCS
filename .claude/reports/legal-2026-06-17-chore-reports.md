# Legal Review — chore/reports — 2026-06-17

**Verdict:** PASS
**Scope:** 3 files added vs main (all under `.claude/reports/`)
**Reviewer note:** Automated liability review only. This report reduces risk; it does not certify legal compliance and is not a substitute for licensed legal counsel.

---

## Summary

This change set adds three internal diagnostic/tooling report files:

1. `.claude/reports/hygiene-2026-06-17-css.md` — code-hygiene scan of CSS files listing `overflow:hidden` violations.
2. `.claude/reports/fixes-2026-06-17.md` — log of CSS fixes applied in a prior commit.
3. `.claude/reports/track-record-2026-06-17.md` — weekly internal digest of `bcs_signals_marketing_stats` figures.

None of the three files are user-facing HTML or JavaScript. No marketing copy, no return guarantees, no fabricated proof, no PII, no secrets, and no auth logic appear in the diff. All findings below are LOW or informational. No CRITICAL or HIGH issues were found; no on-the-spot fixes are required. The PR may proceed.

One pre-existing residual risk is noted (see below): `.claude/reports/` is deployed to GitHub Pages because the `rsync` step in `deploy.yml` does not exclude the `.claude/` directory. This risk pre-dates this PR and is not introduced by it, but the owner should be aware.

---

## Findings

| # | Severity | File | Lens | Issue | Action |
|---|----------|------|------|-------|--------|
| 1 | LOW | `.claude/reports/track-record-2026-06-17.md` | Substantiation / Options-risk disclosure | Weekly digest contains real performance metrics (win rate 41%, profit factor 1.39, avg_win 1.9%) without a "past performance is not indicative of future results" disclaimer or options-risk statement. The numbers are sourced from `bcs_signals_marketing_stats` (a real data source, not invented), so substantiation is satisfied. But the file is publicly reachable via GitHub Pages (see Residual Risk). | Informational — pre-existing pattern, not introduced by this PR. Listed as a recommendation. |
| 2 | LOW | `.claude/reports/track-record-2026-06-17.md` | Return guarantees / Modeled-vs-measured | The "Trend Note" section uses declarative prose ("Profit factor dipped 0.08 to 1.39, still above 1.0") with no hedging. On its own, this is editorial commentary, not a promise or guarantee. No trigger-language hit. | No action required. |
| 3 | LOW | All three files | IP / trademark | The source attribution line `public.bcs_signals_marketing_stats()` in the digest uses internal BCS schema naming only; no third-party marks appear. | No action required. |

---

## Fixes Applied on the Spot

None. No CRITICAL or HIGH issues were found.

---

## Recommendations (not auto-fixed)

- **[LOW] `.claude/reports/track-record-2026-06-17.md`:** The prior digest format (track-record-2026-06-08.md) also carries no disclaimer. The weekly digest template should add a one-line footnote such as: "Internal digest. Source: bcs\_signals\_marketing\_stats. Past performance is not indicative of future results." This is low-priority because the file is a markdown document not surfaced in any navigation or marketing flow, but it is reachable via URL (see Residual Risk).

---

## Blocking Items

None.

---

## Residual Risk

**Pre-existing: `.claude/reports/` is publicly deployed.** The `deploy.yml` rsync step copies the full repo root to `_site/` and excludes only `.git/`, `.github/`, `.env*`, `_site/`, `node_modules/`, and `*.log`. The `.claude/` directory is NOT excluded. With `.nojekyll` present, GitHub Pages serves all files including dot-directories. This means files such as `.claude/reports/track-record-2026-06-17.md` are accessible at `bluechipsignals.online/.claude/reports/track-record-2026-06-17.md`.

This exposure is not introduced by this PR (the identical pattern has been on main since at least 2026-06-07). However, a visitor who discovers and navigates to these internal digest URLs would see raw performance metrics without any disclaimer framing. A licensed attorney should assess whether these internal files — if indexed or linked — create disclosure obligations under applicable financial regulations.

**Recommended owner action (MEDIUM priority, not a block):** Add `--exclude '.claude/'` to the rsync step in `.github/workflows/deploy.yml` to prevent internal agent reports, memory files, and hygiene logs from being served publicly. This is a deployment hygiene fix, not a legal compliance one, and requires owner judgment on what should remain public.

The three CSS-focused legal pages (`disclaimer.html`, `terms.html`, `legal.html`) already cover the user-facing surfaces adequately; this residual risk pertains only to the internal report files.

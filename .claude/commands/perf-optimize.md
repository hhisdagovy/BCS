# /perf-optimize — Daily performance optimization cycle

Run ONE bounded performance-optimization cycle. Measure a section of the public
site, fix the single highest-impact bottleneck, verify it moved, open a PR.
Never auto-deploy, never push to `main`.

This is the **staged-sweep** sibling of `/hygiene`: each run takes the next
section off a rotating checklist (`.claude/perf-state.json`), so the whole public
site is measured over a ~2-week cycle and no single run is unbounded.

## Usage

```
/perf-optimize              # next unvisited section from perf-state.json
/perf-optimize home         # force a specific section
/perf-optimize track-record
```

## Hard limits (non-negotiable — prevents runaway loops and thermals)
- ONE cycle per run. Do NOT loop internally until a target is met.
- ONE section per run (the staged sweep). Skip-forward only across **clean** sections, exactly like `/hygiene`.
- ONE optimization per run. Pick the highest-impact item, ship it, exit.
- Max 25 turns. If you hit it, write the summary and stop.
- NEVER push to `main`. Branch + PR only, never auto-merge.

## Targets (a page PASSES when it meets ALL)
- Network / TTFB ≤ 200 ms — **Response**
- First Contentful Paint ≤ 1.0 s — **Visible**
- Largest Contentful Paint ≤ 1.5 s — **Loading**
- Total Blocking Time ≤ 150 ms — **Smoothness**
- Lighthouse Performance score ≥ 95 — **Quality**

If every page in the section passes, mark it clean, advance to the next section, and exit with no changes.

## Section checklist (rotates one per day — conversion path first)

Order and URL map live in `.claude/perf-state.json`. Base URL: `https://bluechipsignals.online`

| # | Section | URLs |
|---|---------|------|
| 1 | `home` | `/` |
| 2 | `pricing` | `/pricing` |
| 3 | `track-record` | `/track-record` (heavy: Supabase fetch + replay engine) |
| 4–9 | `signal-{aapl,amzn,meta,nvda,spy,tsla}` | `/pages/signals/{ticker}-signal` |
| 10 | `about` | `/about` |
| 11 | `faq` | `/faq` |
| 12 | `roadmap-contact` | `/roadmap`, `/contact`, `/book-demo` |
| 13 | `guides` | 2 heaviest of `pages/guides/*.html`, by byte size |
| 14 | `legal` | `/disclaimer`, `/terms`, `/privacy`, `/refund`, `/cancellation`, `/legal` |

URLs are extensionless (the site's link convention). If an extensionless URL 404s on GitHub Pages, append `.html`.

**Excluded by design:** `dashboard`, `account`, `signal-history`, `trade-planner`,
`trading-journal`, `admin`, `upgrade`, `crm/`, `agents/` — these are auth/member/staff
gated. Lighthouse cannot load them without a session, so they are never measured here.

## Steps

1. **Baseline.** Read prior context so you don't repeat a tried fix:
   - `git log --oneline -20 -E --grep='perf|performance|optimi|speed'`
   - The newest `.claude/reports/perf-*.md`, and the `baselines` entry for this section in `perf-state.json`.

2. **Ensure config exists.** If `lighthouserc.json` is missing at repo root, create it (desktop preset, cold cache, 3 runs, median, the target assertions above) and include it in the PR so conditions are identical every day.

3. **Measure.** Preferred: Lighthouse against each URL in the section.
   - Local CLI: `npx --yes lighthouse <url> --preset=desktop --quiet --chrome-flags="--headless" --output=json --output-path=<tmp>` (or `lhci collect` using `lighthouserc.json`), 3 runs, take the median.
   - **Fallback when Lighthouse/Chrome is unavailable** (do NOT halt): run a static-analysis pass over the page's HTML and assets — total transferred bytes, request count, render-blocking `<link rel="stylesheet">` and synchronous `<script>` in `<head>`, the Font Awesome CDN stylesheet (render-blocking), images missing `width`/`height` (CLS), oversized/uncompressed images, and webfont loading. Record what you measured and clearly mark the report `method: static-analysis` vs `method: lighthouse`.
   - Capture per page: TTFB, FCP, LCP, TBT, CLS, total bytes, request count (or the static-analysis equivalents).

4. **Record** median metrics to `.claude/reports/perf-YYYY-MM-DD.json` and update `baselines[<section>]` in `perf-state.json`.

5. **Decide.** If every page in the section meets all targets: append a `clean_log` line, mark the section `visited`, advance, write a one-line "all targets met, no changes" summary, and exit.

6. **Diagnose the worst offender.** Rank the section's failing pages by gap-to-target. For the worst page, find the dominant bottleneck (render-blocking CSS/JS, uncompressed/oversized images, layout shift from unsized media, webfont blocking, excess requests, unused CSS).

7. **Fix exactly ONE thing.** Implement the single highest-impact change, then re-measure that page to confirm the metric moved. If it regressed or didn't help, `git checkout --` the file and record "no safe win this run."

8. **Ship for review.** Commit on `perf_agent/YYYY-MM-DD/<topic>` (cut from `main`), open a PR with a before/after table. Nothing merges automatically.

9. **Summarize** in `.claude/reports/perf-YYYY-MM-DD.md`: section, method, what was measured, what changed, before/after numbers, and the next-most-likely bottleneck. Then self-grade and feed the think bank (see below).

## BCS constraints — what a perf fix may and may NOT do

These come from CLAUDE.md and override any generic perf playbook:

- **No build step, no bundler (Rule 5).** The frontend is static HTML/CSS/vanilla JS on GitHub Pages — there is no npm/webpack/Vite. Do **not** "minify" or "code-split" via tooling, add a bundler, or introduce a new JS/CSS library or framework. Hand-achievable wins only: `defer`/`async` on non-critical scripts, lazy-loading images (`loading="lazy"`), inlining critical CSS, removing unused CSS/render-blocking links, compressing/resizing image assets, `width`/`height` on media, `preconnect`/`preload` hints, swapping a render-blocking CDN stylesheet for a scoped local subset.
- **Never defer, `async`, or lazy-load auth or member-gating scripts (Rule 3).** `supabase-auth-check.js`, `supabase-member-access.js`, and any `requireAuth`/`requireMember`/`requirePlan` import must keep executing before gated content. Reordering them for FCP would expose gated content or break the redirect. Off-limits.
- **CLS fixes use `overflow-x: clip`, never `overflow: hidden` (Rule 8).**
- **Never touch `assets/js/config.js`, any `%%PLACEHOLDER%%` token, or `.github/workflows/deploy.yml`.** Config holds secret placeholders; deploy.yml runs the `sed` substitution. A perf change must not disturb the secret pattern. If a fix needs a deploy.yml change, flag it for Hamza — do not edit it.
- **Nav and footer are JS-injected (Rule 6).** Do not "save a request" by hardcoding them.
- **Image assets** must keep the dark-luxury look. Re-encode/resize for weight; never wash out gold (#b3a17d / #E2CFB5) or the #080B0F background.
- **GitHub Pages hosting reality.** TTFB, cache headers, gzip/brotli, and HTTP/2 are controlled by GitHub Pages' CDN, not by repo files — they are mostly **not actionable** here. If TTFB is the only failing metric and the page is otherwise lean, record it as environmental and do not invent a code change to chase it.

## Branch & PR posture (front-door)

A perf change edits files, so it never runs on `main`. Branch `perf_agent/YYYY-MM-DD/<topic>`
cut from `main`, commit, push, open a PR, stop. The agent never merges. Frontend perf
tweaks are the auto-lane; anything that would touch secrets/`config.js`, `deploy.yml`,
an edge function, a migration, or auth/member-gating **parks for Hamza** even on a branch.

## Self-grade + think bank (mandatory, every run)

Per CLAUDE.md: after the summary, self-grade 1–10 across (solved the ask, fit BCS
conventions, avoided AI-premium tells, efficiency), log to `.claude/self-grades.md`,
and add the grade as a node to `.claude/think-bank.json` (`source: "self-grade"`) then
`bash .claude/hooks/think-bank.sh build`. Commit only the JSON, never the rendered HTML.

## Output

- Median metrics: `.claude/reports/perf-YYYY-MM-DD.json`
- Summary: `.claude/reports/perf-YYYY-MM-DD.md`
- State updated: `.claude/perf-state.json` (visited / clean_log / baselines; cycle resets when all sections visited)
- PR: branch `perf_agent/YYYY-MM-DD/<topic>` → `main`, or "no changes — section clean"

## Scheduled run

A **Claude Code scheduled session** invokes this routine daily at midnight, rotating one
section per run via `perf-state.json` (same mechanism as the daily `bcs-code-hygiene`
scan). The schedule lives in Claude Code's scheduled sessions, not an in-repo cron.

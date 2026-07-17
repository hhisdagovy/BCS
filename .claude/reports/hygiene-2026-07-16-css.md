# Code Hygiene Report — css — 2026-07-16

**Section scanned:** `assets/css/` (global.css, signal-style.css, guide-style.css, news-style.css, nav-premium.css, signal-channels.css, fontawesome-subset.css) + `assets/css/pages/` (14 per-page split files: aapl-guide-desk.css, about.css, account.css, admin.css, briefing.css, dashboard-v2.css, dashboard.css, earnings-calendar.css, roadmap.css, sector-flow.css, signal-history.css, track-record.css, trade-planner.css, trading-journal.css)
**Files read:** 21
**Scanned at:** 2026-07-16

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Issues

### [HIGH-001] `overflow: hidden` (bare shorthand) in two newly-split page CSS files
**Files:**
- `assets/css/pages/aapl-guide-desk.css:157, 262, 349, 636, 678, 865` (6 instances)
- `assets/css/pages/sector-flow.css:339, 374` (2 instances)

**Problem:** Both files use the bare `overflow: hidden;` shorthand, which CLAUDE.md rule 8 explicitly prohibits ("Never use `overflow: hidden` — use `overflow-x: clip` to avoid breaking position:sticky"). Neither file existed at the time of the 2026-07-02 css scan — both are part of the page-split rollout (`aapl-guide-desk.css` backs 3 guide pages: `aapl-product-cycles.html`, `aapl-options-volume.html`, `aapl-orderly-pullbacks.html`; `sector-flow.css` backs `sector-flow.html`).
- The 6 `aapl-guide-desk.css` hits are all `border-radius` + `overflow: hidden` corner-clipping containers (`.agd-tape-row`, `.agd-spine`, `.agd-workstation`, `.agd-pattern`, `.agd-ticket`, `.agd-rules` list) — the standard "clip rounded corners" pattern, single-axis-equivalent in effect but written as the bare shorthand.
- `sector-flow.css:339` is a `text-overflow: ellipsis` truncation pattern (`.sf-flow-name, .sf-rank-name`) — same shape as the accepted `signal-channels.css:268`/`:280` ellipsis pattern already documented as an exception in prior reports, but there it uses `overflow-y: hidden` (single-axis), not the bare shorthand.
- `sector-flow.css:374` is a `.sr-only`/visually-hidden accessibility utility (1px box, `clip: rect(0 0 0 0)`) — a standard a11y hack, but still written as `overflow: hidden` rather than `overflow-x: clip; overflow-y: clip`.

**Impact:** None of these currently contain a `position: sticky` descendant, so there is no live visual bug today. But this is the exact bug class CLAUDE.md rule 8 was written to prevent (a prior incident broke a sticky sidebar), and it is a live, discoverable rule violation across two files that were introduced after the rule already existed and after two prior css-scan cycles caught and fixed the same class of issue elsewhere (`guide-style.css`, `signal-channels.css`, `index.html`, root-html pages, `upgrade.html`, `agents/index.html`).

**Fix:** Replace all 8 instances with `overflow: clip;` (both axes, since border-radius corner-clipping and the sr-only box both need x+y clipping — not `overflow-x: clip` alone, per the precedent set in the 2026-06-30 root-html fix for `.chart-svg-wrap` which also needed both axes). For `sector-flow.css:339`'s `text-overflow: ellipsis` case specifically: verify `overflow: clip` still triggers the ellipsis truncation in target browsers before applying (spec-compliant in current evergreen browsers, but flagging for a visual check since this is a rendering-behavior change, not just a value swap).

---

## Investigated, Not Flagged

- **`signal-channels.css:280, 427`** — `overflow-y: hidden` on `.sc2-card-name` (text truncation) and the desktop carousel viewport. Confirmed still the accepted single-axis exception pattern from the 2026-06-25/2026-07-02 reports. Not the prohibited bare/`-x` form.
- **`track-record.css:576`** and **`dashboard.css:540`** — `overflow-y: hidden` on accordion-collapse containers (`dashboard.css:540` has an inline comment confirming intent: "clips collapsed accordion content (max-height:0)"). Consistent with the documented accordion exception. Not flagged.
- **Credentials** — no `eyJ`, `supabase.co`, or API-key-shaped strings in any file under `assets/css/` (including all 14 `pages/` files). Nothing to redact.
- **CSS variable compliance** — swept all 7 brand hex values (`#b3a17d`, `#E2CFB5`, `#080B0F`, `#050810`, `#A0A0A0`, `#2a571f`, `#FF3B3B`, case-insensitive) across every file in `assets/css/` and `assets/css/pages/`. Only scattered 1-2x raw occurrences per file (well under the 3+ threshold), except `dashboard-v2.css` which has 5 raw `#050810` hits alongside its own `var(--dark-bg, #050810)` fallback declaration at line 3. Net effect of converting those 4 remaining raw uses to `var(--dark-bg)` is under the 5-line reporting threshold — not flagged.
- **`@import` chain** — `signal-style.css` still `@import url('./global.css')` correctly; `guide-style.css` still intentionally does not import global.css (loaded alongside it in HTML `<head>` per convention). No change since 2026-07-02.
- **New page-split files reference check** — confirmed all 14 files in `assets/css/pages/` are each linked from at least one live HTML page (`grep -rl <filename> --include="*.html"` for each), so none are orphaned/dead stylesheets.
- **Dead selector spot-check** — no orphaned 20+ line selector blocks found in any of the 14 new pages/ files or the 7 legacy assets/css/ files.

---

## Next Scan

Next section in rotation per state file / orchestrator cycle position.

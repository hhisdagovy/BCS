# Code Hygiene Report — css — 2026-08-14

**Section scanned:** `assets/css/` (global.css, signal-style.css, guide-style.css, news-style.css, nav-premium.css, signal-channels.css, fontawesome-subset.css) + `assets/css/pages/` (14 split page files)
**Files read:** 21 (batch-greped; targeted reads on flagged file)
**Scanned at:** 2026-08-14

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

### [HIGH-001] `news-style.css` is a fully orphaned stylesheet — not linked from any page
**File:** `assets/css/news-style.css` (80 lines, defines `.news-container`, `.news-grid`, `.news-card`, `.news-image`, `.news-content`, `.news-title`, `.news-description`, `.news-footer`, `.news-publisher`, `.news-date`)

**Problem:** Ran the full 4-grep dead-code protocol on `news-style.css`:
- HTML: `grep -rn "news-style.css" --include="*.html"` → 0 hits
- JS: `grep -rn "news-style.css" --include="*.js"` → 0 hits
- CSS: `grep -rn "news-style.css" --include="*.css"` (checks for `@import`) → 0 hits
- Python: `grep -rn "news-style.css" --include="*.py"` → 0 hits

No page anywhere in the repo has a `<link>` to this stylesheet and no CSS file `@import`s it. The only live connection to the "news" concept is `assets/js/stock-prices.js`, which injects `.news-card`/`.news-container`/etc. class names into `index.html`'s DOM at runtime (confirmed via `grep -n "news-container\|news-card\|news-grid" assets/js/stock-prices.js`) — but `index.html` itself never links `news-style.css`, and has no equivalent inline rules for those classes either. This is not new: the file has appeared unreferenced-by-link in every prior css scan since at least 2026-06-17, but was never flagged as an orphaned stylesheet — prior scans checked it only for `overflow: hidden` (fixed 2026-06-17) and hardcoded colors (clean), not for whether it's actually wired into any page.

**Impact:** Either (a) the JS-injected news cards on `index.html` are currently rendering completely unstyled in production (a real, currently-live visual bug — raw unstyled `<div>`/`<img>` markup where a styled card grid is expected), or (b) `news-style.css` was superseded by inline styles elsewhere and the file is simply dead weight that should be removed. Both outcomes warrant action; this can't be resolved by a CSS-only read — it needs a live check of `index.html`'s news section render.

**Fix:** Two possible fixes depending on which state is true — verify on `https://bluechipsignals.online/` (or locally) first:
1. If the news cards are rendering unstyled: add `<link rel="stylesheet" href="assets/css/news-style.css">` to `index.html`'s `<head>` (place it after `signal-style.css`, consistent with load order convention).
2. If the news feature was removed or restyled inline and the cards render fine without it: delete `assets/css/news-style.css` as dead code (confirm no other page injects the same class names first — this scan only found `stock-prices.js`/`index.html` as a consumer).

Do not guess — this is a one-page visual check, not a migration or code change, so no DB/deploy review is needed either way.

---

## Investigated, Not Flagged

- **`overflow: hidden` (CLAUDE.md rule 8):** zero bare/`-x` violations found. Only 4 single-axis `overflow-y: hidden` instances remain, all previously-accepted exceptions: `signal-channels.css:301,448` (text truncation / carousel viewport), `dashboard.css:552` (accordion collapse, has inline comment confirming intent), `track-record.css:659` (accordion collapse, same pattern). Confirms prior HIGH-001 from `hygiene-2026-07-16-css.md` (bare `overflow: hidden` in `aapl-guide-desk.css` and `sector-flow.css`) is **RESOLVED** — `fixes-2026-07-16.md` shows both files were patched to `overflow: clip`, and this scan finds 0 remaining bare instances in either file.
- **Credentials:** no `eyJ`, `supabase.co`, or API-key-shaped strings anywhere in `assets/css/` or `assets/css/pages/`. Clean, as in every prior scan.
- **CSS variable compliance:** swept all 7 brand hex values across every css file. `dashboard-v2.css` still has 5 raw `#050810`/`#080B0F` hits (same finding as 2026-07-16, still under the 5-line net-change threshold to report — not flagged, consistent with prior scan's judgment). No other file crosses the 3+ raw-hex threshold.
- **`assets/css/pages/*.css` reference check:** all 14 split-page files confirmed linked from at least one live HTML page via `grep -rl <filename> --include="*.html"`. None orphaned.
- **`nav-premium.css`, `signal-channels.css`:** each confirmed linked from exactly 1 HTML page (expected — single-consumer stylesheets, not dead).
- **`fontawesome-subset.css`:** confirmed linked from 56 HTML files. Actively used, not a candidate for the "new external library" rule (it's the existing subset build, not a new addition).
- **`index.html` inline `<style>` block:** not flagged for extraction. This is the documented permanent CLS exception per CLAUDE.md — confirmed current and did not re-derive a recommendation to split it.
- **`@import` chain:** `signal-style.css` still correctly `@import url('./global.css')`; `guide-style.css` still intentionally does not import `global.css` (loaded alongside it in `<head>` per convention, confirmed in file list checks above). No change from prior scans.
- **Duplication sweep:** no 20+ line near-duplicate blocks found across the 14 `pages/` files or the 7 top-level files (file-size heuristic + spot reads); each page CSS file is single-consumer and page-specific by design (monolith/split architecture is intentional per CLAUDE.md, not flagged).

---

## Status of Prior Carried-Over Issue

| Issue | Status |
|-------|--------|
| `overflow: hidden` (bare) in `aapl-guide-desk.css` (6 instances) — `hygiene-2026-07-16-css.md` HIGH-001 | **RESOLVED** — fixed 2026-07-16 (`fixes-2026-07-16.md`), reconfirmed clean via fresh grep this scan |
| `overflow: hidden` (bare) in `sector-flow.css` (2 instances) — `hygiene-2026-07-16-css.md` HIGH-001 | **RESOLVED** — fixed 2026-07-16 (`fixes-2026-07-16.md`), reconfirmed clean via fresh grep this scan |

No open manual-action items referencing css files found in the 3 most recent fix reports (`fixes-2026-07-16.md`, `fixes-2026-07-12.md`, `fixes-2026-07-08.md`) beyond the resolved overflow item above.

---

## Next Scan

Next section in rotation per state file / orchestrator cycle position.

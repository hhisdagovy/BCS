# Code Hygiene Report — css — 2026-08-15

**Section scanned:** `assets/css/` (global.css, signal-style.css, guide-style.css, news-style.css, nav-premium.css, signal-channels.css, fontawesome-subset.css) + `assets/css/pages/` (14 per-page split files)
**Files read:** 21 + cross-check of `assets/js/stock-prices.js` and `index.html`
**Scanned at:** 2026-08-15

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-07-16-css.md | RESOLVED — all 8 `overflow: hidden` instances in `aapl-guide-desk.css` and `sector-flow.css` fixed same-day (fixes-2026-07-16.md); reconfirmed today via `grep -rn "overflow: hidden\|overflow:hidden" assets/css/` — zero matches repo-wide. |

---

## Issues

### [HIGH-001] `assets/js/stock-prices.js` + `assets/css/news-style.css` — entire news feature is dead code (171 lines combined)

**Files:**
- `assets/js/stock-prices.js` (91 lines — entire file)
- `assets/css/news-style.css` (80 lines — entire file)

**Problem:** The initial scan pass flagged this as "orphaned stylesheet causing an unstyled live element," but closer inspection shows it's fully dead, not partially broken:

- `stock-prices.js`'s only entry point is gated: `if (document.querySelector('.signal-symbol')) { updateNews(symbol); }` (line 7).
- `stock-prices.js` is loaded by exactly one page — `index.html:4656` (`<script type="module" src="assets/js/stock-prices.js">`).
- `index.html` contains **zero** elements with class `.signal-symbol` (confirmed via grep). The gate never opens, so `updateNews`/`fetchNews`/`renderNews` never run on the only page that loads the script.
- Even if the gate did open, `renderNews` looks for `document.getElementById('news-grid')` and no page anywhere in the repo contains `id="news-grid"` — it would silently no-op (`if (!newsGrid) return;`).
- `news-style.css` is not `<link>`-ed or `@import`-ed from any HTML/CSS file in the repo (confirmed repo-wide grep).

Dead code protocol (all 4 greps, run for `renderNews`, `updateNews`, `fetchNews`, `news-grid`, `news-style`):
- HTML files: 0 references beyond the `stock-prices.js` script tag itself
- JS files: 0 references outside `stock-prices.js`
- CSS files: 0 references to `news-style.css` anywhere
- Python files: 0 references

**Impact:** No live visual bug — the code path is unreachable, so nothing renders unstyled on production today. This is dead weight: 91 lines of JS (a Polygon API news-fetch feature) and 80 lines of matching CSS, both fully unreachable, likely orphaned from an earlier version of the signal pages where `.signal-symbol` existed. CLAUDE.md's CSS Classes Quick Reference still documents `news-style.css`'s classes as live, which is now inaccurate.

**Fix (automatable — confirmed dead via all 4 greps):**
- Delete `assets/js/stock-prices.js`
- Delete `assets/css/news-style.css`
- Remove `<script type="module" src="assets/js/stock-prices.js"></script>` from `index.html:4656`
- Update CLAUDE.md's CSS Classes Quick Reference to drop the "News (news-style.css)" section

---

## Other Checks — Clean

- **Credentials:** no real API keys, Supabase URLs, or service-role strings in `assets/css/`.
- **overflow:hidden:** zero instances anywhere in `assets/css/` (see carried-over resolution above).
- **New page-split files:** no files added to `assets/css/pages/` since 2026-07-16 (`git log --since=2026-07-16 --diff-filter=A -- assets/css/` returns nothing); all 14 files previously reviewed, no first-time reviews needed.
- **CSS variable compliance:** `dashboard-v2.css` has 4 raw `#050810`/`#080B0F` hits alongside its own `var(--dark-bg, #050810)` fallback — under the 5-line reporting floor, not flagged.
- **Dead/orphaned selector blocks 20+ lines:** none found in the 14 `pages/` files or the 7 top-level files, aside from the news-style.css case above.
- **`nav-premium.css`:** correctly wired via `@import` in `global.css:3` (not a `<link>` tag) — not orphaned, initial naive grep false-positive corrected.
- **`dashboard.css` vs `dashboard-v2.css`:** both live, separately linked from `dashboard.html` and `dashboard-v2.html` respectively — not a duplication issue.
- **Hardcoded nav/footer:** none found.

---

## Next Scan

Next section in checklist rotation: `src-lib` (after this cycle's remaining items — see state file).

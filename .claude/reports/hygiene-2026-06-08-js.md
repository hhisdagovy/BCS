# Code Hygiene Report — JS — 2026-06-08

**Section scanned:** `assets/js/` — all 21 files (trend-strength.js and power-hour-momentum.js were deleted by the 2026-06-07 fix run)
**Files read:** 21 + targeted reads of backend-signals.js (1370 lines)
**Scanned at:** 08:10 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| **1** |

---

## Issues

### [HIGH-001] backend-signals.js — `_buildCarousel` and `_renderCarousel` are confirmed dead code (55 lines)

**File:** `assets/js/backend-signals.js:548` (`_renderCarousel`, 48 lines) and `assets/js/backend-signals.js:749` (`_buildCarousel`, 7 lines)
**Problem:** `_buildCarousel(signals)` is never called from any code path. The main render path is: `renderSignals` → `_applyViewMode` → `_buildCommandCenter`. `_applyViewMode` hardcodes `_viewMode = 'command'` (line 946) and always calls `_buildCommandCenter`, bypassing the carousel path. `_renderCarousel` is only called from within `_buildCarousel`, so both are unreachable.

The developer comment on line 43 acknowledges this: "View mode: Stage 4 command center (legacy carousel/grid helpers retained below)." The toggle button wired in `_wireViewToggle` (line 962–966) sets `_viewMode` to 'grid' or 'carousel' but then calls `_applyViewMode`, which immediately overrides `_viewMode` back to 'command' at line 946.

Dead code protocol results (all four greps):
- HTML files: 0 external references
- JS files: only definition at line 749 and the internal call at line 752 (inside `_buildCarousel` itself)
- CSS files: 0 references
- Python files: 0 references

**Impact:** 55 lines of dead code in a 1370-line file shipped to the dashboard. No runtime impact since the functions are unreachable. Maintenance risk: a future developer might try to resurrect carousel mode without knowing `_applyViewMode` hardcodes 'command', leading to confusion.
**Fix:** Delete lines 548–595 (`_renderCarousel`) and lines 749–755 (`_buildCarousel`). If carousel mode needs to be restored later, `_applyViewMode` must also be updated to stop overriding `_viewMode`. Flag for Hamza review before deleting — the "retained" comment suggests the developer may want to restore carousel mode in a future sprint.

---

## Investigated, Not Flagged

- **`trend-strength.js`** — Confirmed deleted (HIGH-001 from 2026-06-07 fix). No longer present.
- **`power-hour-momentum.js`** — Confirmed deleted (HIGH-002 from 2026-06-07 fix). No longer present.
- **`guide-nav.js:91` and `:120`** — Confirmed fixed (HIGH-003 from 2026-06-07). Lines now read `overflow:clip` and `overflow-x:clip`. Compliant.
- **`signal-chart.js:521` and `:530`** — Confirmed fixed (HIGH-004 from 2026-06-07). Lines now use `overflowY = 'hidden'` / `''`. Compliant.
- **`gauge.js`** — Now loaded by `dashboard.html:4090` before `fear-greed.js` (fix applied on 2026-06-07). Gauge SVG can now animate. Not dead.
- **`config.js`** — All 5 exports are `%%PLACEHOLDER%%` tokens. No real credentials.
- **`stats-period.js`** — `statsPeriodToDates` imported by `signal-history.html:1943`. Not dead.
- **`staff-nav-bootstrap.mjs`** — `syncStaffAdminNav` dynamically imported by `nav-component.js:306`. Not dead.
- **`econ-engine.js`** — `initEconMonitor` imported by `bls-data.js:5`. Not dead.
- **`demo-data.js`** — Loaded by 4 member pages (dashboard, trading-journal, trade-planner, signal-history). Intentional.
- **`tsla-trend.js`** — `renderTrendAnalyzer` imported by `tsla-trend-following.html:534`. Not dead.
- **`market-pulse.js`** — Loaded by `dashboard.html:4089`. Not dead.
- **`earnings-calendar.js`** — Loaded by `dashboard.html:4092`. Not dead.
- **`stock-prices.js`** — Loaded by `index.html:4508`. Not dead.
- **`sr-calculator.js`** — Loaded by `spy-support-resistance.html:443`. Not dead.
- **`backend-signals.js:_updateCarousel`** — Called by `_buildCommandCenter:769` and `_wireCarouselClick`. Not dead (used by command center to sync card/activity row highlight states).
- **`backend-signals.js:_wireCarouselClick`** — Called by `_buildCommandCenter:776`. Not dead.
- **`backend-signals.js:_startAutoplay`** — Called by `_closeDetailPanel:617` (carousel branch only). Retained for the case where `_viewMode === 'carousel'` is somehow set. Not flagged separately.
- **`supabase-auth-check.js:loadAndEvaluateUserProfileSupabase`** — 5-line deprecated function. Below 20-line threshold. Not flagged.
- **`requirePlan`** — Active. Called by `spy-support-resistance.html`, `amzn-prime-day.html`, `amzn-aws-news.html`.
- No real API keys, JWT secrets, or Supabase service role keys in any file. All credential slots use `%%PLACEHOLDER%%` tokens.
- No `overflow: hidden` violations in any JS file (including dynamically injected CSS strings).
- No hardcoded nav or footer HTML.
- No duplicate Supabase client instantiations. All auth files import from `/src/lib/supabase-browser.js`.

---

## Next Scan

Next scheduled section: `crm` (Tuesday, 2026-06-09).

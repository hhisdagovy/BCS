# Code Hygiene Report — JS — 2026-06-07

**Section scanned:** `assets/js/` — all 23 files
**Files read:** 23 (full directory) + targeted reads of gauge.js, trend-strength.js, config.js, demo-data.js, guide-nav.js, supabase-auth-check.js, power-hour-momentum.js (partial)
**Scanned at:** 14:49 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 4 |
| MEDIUM   | 0 |
| **Total**| **4** |

---

## Issues

### [HIGH-001] trend-strength.js — 189-line dead file, never loaded

**File:** `assets/js/trend-strength.js`
**Problem:** The file is a self-executing IIFE that queries DOM elements `trend-arc`, `trend-needle`, `trend-score`, `trend-description`, `ma-status`, `current-spy-price`, `ma20-status`, `ma50-status`, `ma200-status`. None of those element IDs exist in any HTML file. The file itself is never loaded via `<script src>` or `import` in any HTML, JS, CSS, or Python file. All four protocol greps returned zero results.
**Impact:** Dead code of 189 lines shipping in the deployed bundle, consuming a Polygon API quota slot via `%%POLYGON_API_KEY%%` that no page ever triggers.
**Fix:** Delete `assets/js/trend-strength.js`. If a trend meter widget is needed in future, create it as a proper ES module imported by the page that hosts it.

---

### [HIGH-002] power-hour-momentum.js — 345-line dead file, never loaded

**File:** `assets/js/power-hour-momentum.js`
**Problem:** The file defines a `PowerHourMomentum` class with 345 lines of Polygon API fetch logic targeting DOM IDs `momentum-score`, `momentum-label`, `momentum-description`, `momentum-factors`, `trend-strength`, `volume-pattern`, `vwap-position`, `session-performance`, `current-price`. None of those element IDs exist in any HTML. The file is never loaded via `<script src>`, `import`, or any dynamic `import()` in any HTML, JS, CSS, or Python file.
**Impact:** 345 lines of dead code. `new PowerHourMomentum()` is never called; the constructor calls `this.init()` which fires Polygon API requests — but this is moot since the class is instantiated nowhere.
**Fix:** Delete `assets/js/power-hour-momentum.js`. The file appears to be a prototype for a Power Hour dashboard widget that was never shipped.

---

### [HIGH-003] guide-nav.js injects `overflow:hidden` on modal and text elements

**File:** `assets/js/guide-nav.js:91` and `:120`
**Problem:** `injectStyles()` writes two CSS rules that use `overflow: hidden`:
- Line 91: `.gn-modal { ... overflow:hidden; }` — applied to the guide-switcher modal card
- Line 120: `.gn-info span { ... overflow:hidden; text-overflow:ellipsis; }` — applied to guide description text

CLAUDE.md rule 8 prohibits `overflow: hidden` anywhere; the correct replacement is `overflow-x: clip` (which does not suppress `position: sticky` propagation in descendants).
**Impact:** The `.gn-modal` rule can suppress sticky positioning on any element inside the guide-switcher modal. The `.gn-info span` rule is lower risk (text-only node) but still violates the project rule.
**Fix:**
- Line 91: replace `overflow:hidden` with `overflow:clip` (equivalent containment for a bordered card)
- Line 120: replace `overflow:hidden` with `overflow-x:clip` — text-overflow ellipsis still works with `overflow-x:clip; overflow-y:visible`

---

### [HIGH-004] signal-chart.js sets `document.body.style.overflow = 'hidden'` as modal scroll-lock

**File:** `assets/js/signal-chart.js:521` and `:530`
**Problem:** Opening the signal-chart modal sets `document.body.style.overflow = 'hidden'` (line 521) and clears it on close (line 530). This is the same `overflow: hidden` scroll-lock pattern that was fixed in `crm/styles.css` on 2026-05-26 and flagged in MEMORY.md. CLAUDE.md rule 8 prohibits this.
**Impact:** While `document.body.style.overflow = 'hidden'` on the body element itself is less likely to break a sticky descendant inside the modal (since the modal is a separate stacking context), the established project fix for scroll-lock is `overflow-x: clip` or `overscroll-behavior: none`. More importantly it violates the explicit rule and sets an inconsistent precedent.
**Fix:** Replace `document.body.style.overflow = 'hidden'` with `document.body.style.overflowY = 'hidden'` is still `overflow: hidden` semantically. The correct BCS pattern for modal scroll-lock is to add a class to `<body>` via CSS: `body.modal-open { overflow-x: clip; overflow-y: hidden; }`. Alternatively use `document.body.style.overscroll-behavior = 'none'` combined with a body class. Whichever approach, remove the direct `overflow = 'hidden'` assignment.

---

## Investigated, Not Flagged

- `gauge.js` (62 lines) — File is never loaded via `<script src>` or `import`. It exposes `window.updateFearGreed`, which `fear-greed.js:160` calls with a guard (`if (window.updateFearGreed)`). The guard means its absence is intentional or tolerated. The file itself is 62 lines but does not meet the dead-code threshold as a flaggable issue under the signal filter because the global-variable bridge pattern makes it optionally injectable. Logged here for awareness — if the gauge SVG markup (`fg-arc`, `fg-needle`) in `dashboard.html` is ever expected to animate, `gauge.js` must be added as a `<script src>` before `fear-greed.js`. Currently the gauge does not animate on load.

- `config.js` — All 5 exports are `%%PLACEHOLDER%%` tokens. Correct per CLAUDE.md. No real credentials.

- `trend-strength.js` — API key on line 3 is `%%POLYGON_API_KEY%%`. Placeholder is correct; the file is dead for other reasons (HIGH-001 above).

- `power-hour-momentum.js` — API key on line 3 is `%%POLYGON_API_KEY%%`. Placeholder is correct; the file is dead for other reasons (HIGH-002 above).

- `demo-data.js` — Loaded on 4 member pages (dashboard, trading-journal, trade-planner, signal-history). Intentional per file comment: "Loaded as a plain (non-module) script on dashboard, journal, planner, and signal-history pages so the data is available before module scripts run." Not a live-data concern.

- `stats-period.js` — `statsPeriodToDates` is imported and called in `signal-history.html:1943`. Not dead.

- `staff-nav-bootstrap.mjs` — `syncStaffAdminNav` is dynamically imported by `nav-component.js:306` via `import()`. Not dead.

- `econ-engine.js` — `initEconMonitor` is imported by `bls-data.js:5`. Not dead.

- `supabase-auth-check.js:loadAndEvaluateUserProfileSupabase` — 5-line function marked `@deprecated`. Zero external callers but only 5 lines; below the 20-line threshold to flag as dead code.

- `supabase-auth-check.js:buildAuthStatusUrl` — called internally at line 90. Not dead.

- `supabase-auth-check.js:getPageId` — called internally at line 122. Not dead.

- No duplicate Supabase client instantiations found. All auth files import from `/src/lib/supabase-browser.js`.

- No real API keys or JWT secrets found in any file. All credential slots use `%%PLACEHOLDER%%` tokens.

---

## Next Scan

Next scheduled section: `crm` (Tuesday).

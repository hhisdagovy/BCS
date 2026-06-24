# Mobile Performance — Sub-Agent Fix Plan

**Date:** 2026-06-24
**Branch posture:** All mutating work runs on an isolated branch cut from `main` and stops at an open PR. Nothing auto-merges to `main`. Source maps to `reports/mobile-performance-audit.md`.
**Global rules (apply to every agent):** no broad rewrites; no product-behavior changes; do not remove features without documenting why; do not touch Supabase schema; incremental commits by category; comment only where the performance reason is non-obvious; preserve dark-luxury branding; if a fix is risky, document it instead of applying it.

There is **no build system** — validation is parse-level + visual, not `npm run build`. See "Test commands" per agent.

---

## Agent 1 — Bundle & lazy loading
**Maps to:** Audit Problems 2, 4a
**Scope:** Stop eager-loading heavy third-party libraries and non-critical scripts; load them on demand. No rewrite of the chart features themselves.
**Files to inspect:** `trading-journal.html` (lines 15–20 lib loads; chart init code), `dashboard.html` (lines 4136–4146 script loads), `assets/js/signal-chart.js`, `assets/js/market-pulse.js`, `assets/js/earnings-calendar.js`, `assets/js/fear-greed.js`.
**Files allowed to edit:** `trading-journal.html`, `dashboard.html`.
**Files NOT allowed to edit:** any `assets/js/*.js` library wrappers unless strictly required for a load-guard (document if so); `nav-component.js`; `footer-component.js`; `config.js`; `src/lib/supabase-browser.js`; any migration or Edge Function.
**Tasks:**
1. trading-journal: defer-load lightweight-charts / Chart.js / adapter / flatpickr via IntersectionObserver on the chart container (or first date-field focus for flatpickr). Add a guard so chart code waits for the lib (`if (!window.LightweightCharts) await loadChartLibs()`).
2. dashboard: add `defer` to `demo-data.js` (Problem 4a).
**Acceptance criteria:** Charts and date pickers still render and behave identically once triggered; no console error from calling a lib before load; Network tab shows chart libs requested only after the trigger; desktop unchanged.
**Risks:** Calling a charting API before the async load completes → blank chart / TypeError. Mitigate with an explicit ready-guard and a visible loading state.
**Test commands:** `node -e "require('fs').readFileSync('trading-journal.html')"` (sanity); open trading-journal in a browser at 390px and desktop, scroll to chart, confirm render + no console errors; confirm date picker opens.

---

## Agent 2 — Supabase / data loading
**Maps to:** Audit Problems 5, 4c; §3 validation items
**Scope:** Bound the unbounded fetch; trim selected columns; verify no true duplicate fetches. Do NOT change schema or query semantics that the UI depends on.
**Files to inspect:** `admin.html` (line ~1593 entitlements fetch + the render loop it feeds), `dashboard.html` fetch blocks, `assets/js/backend-signals.js` (line ~992 `.select('*')`), `signal-history.html` (already paginated — read only to confirm PAGE_SIZE).
**Files allowed to edit:** `admin.html`, and (only if a real duplicate fetch is proven) the specific dashboard fetch block.
**Files NOT allowed to edit:** `supabase/migrations/*`, `supabase/functions/*`, any schema; `signal-history.html` query logic (it is already correct); `supabase-member-access.js` / `supabase-auth-check.js` (auth path — parks for human review).
**Tasks:**
1. admin entitlements: replace `.select('*')` (no limit) with `.range()` pagination + a "load more" control, and select only the columns the table renders.
2. Validate the §3 "duplicate fetch" suspicion with a request trace before changing anything; if not a true duplicate, document and leave alone.
3. Confirm `demo-data.js` usage; if only used in demo mode, gate its load (coordinate with Agent 1).
**Acceptance criteria:** Admin table shows the same rows (paged), no dropped data; column trim does not break any field the UI reads; no new console errors; member/auth flow untouched.
**Risks:** Pagination dropping rows an admin action depends on; selecting too few columns. Verify against the render code.
**Test commands:** Browser: load admin as staff, confirm table populates and "load more" fetches the next page; check Network for a single (not duplicated) request per data source.

---

## Agent 3 — Render / main-thread performance (vanilla equivalent of "React re-renders")
**Maps to:** §3 client-filter validation; general DOM-write hygiene
**Scope:** This is a vanilla DOM app — there is no React. The equivalent wins are: avoid full `innerHTML` rebuilds where a targeted update suffices, debounce scroll/resize/filter handlers, and move expensive work off the hot path. **Investigation-led:** only change a hot path proven costly; otherwise document.
**Files to inspect:** `signal-history.html` (filter/sort/render loop ~2030–2100, `renderRows`), `dashboard.html` render blocks, `trading-journal.html` table render, any `addEventListener('scroll'|'resize')` without debounce.
**Files allowed to edit:** the specific render/handler functions in `signal-history.html`, `dashboard.html`, `trading-journal.html` that profiling proves hot.
**Files NOT allowed to edit:** shared `assets/js/*` components; auth; data-fetch logic (Agent 2's lane).
**Tasks:**
1. Find scroll/resize/input handlers that do layout work every event; add `requestAnimationFrame` throttle or debounce.
2. Confirm whether any client-side `.filter()` runs over an unbounded set (audit says signal-history is bounded by PAGE_SIZE — verify and document).
3. Where a list re-render replaces the whole `innerHTML` on every filter change, evaluate a cheaper update only if it is a measured cost.
**Acceptance criteria:** Identical rendered output and filter/sort behavior; fewer layout/paint events per scroll (verify in devtools Performance); no functional regression.
**Risks:** Debouncing a handler too aggressively → laggy UI feel; over-optimizing a path that was never hot. Measure first.
**Test commands:** Browser devtools Performance trace while scrolling signal-history at mobile throttle; confirm long-task count drops and behavior is unchanged.

---

## Agent 4 — Mobile UI smoothness (CSS / paint / layout shift)
**Maps to:** Audit Problems 1, 6 (attributes), 7a, 8 — **highest-leverage, lowest-risk; do this first**
**Scope:** Reduce paint/compositor cost on mobile and eliminate layout shift, without changing the desktop look.
**Files to inspect:** `assets/css/global.css`, `assets/css/signal-style.css`, `index.html` + `dashboard.html` inline `<style>` (animation/blur declarations), `#nav-placeholder` usage, image tags on `about.html`/`login.html`/`reset-password.html`/`welcome-setup.html`/`maintenance.html`.
**Files allowed to edit:** `assets/css/global.css`, `assets/css/signal-style.css`, inline `<style>` blocks in `index.html`/`dashboard.html`/`signal-history.html`, the `<img>` tags and placeholder host elements in the listed pages.
**Files NOT allowed to edit:** `nav-component.js`/`footer-component.js` JS (only the page-side placeholder CSS); `config.js`; any data/auth JS.
**Tasks:**
1. Add a `@media (max-width: 768px)` override reducing the largest `backdrop-filter: blur()` radii (e.g. 20px→8px) or swapping decorative blurs for a semi-opaque solid. Keep the desktop values intact.
2. Pause/disable purely-decorative `infinite` background animations on small screens; ensure each animated element is covered by `prefers-reduced-motion` too.
3. Add `content-visibility: auto` + `contain-intrinsic-size` to large below-the-fold sections on index/dashboard.
4. Reserve `min-height` on `#nav-placeholder` (and footer host) to remove injection CLS.
5. Add `loading="lazy"` + `width`/`height` (or `aspect-ratio`) to below-the-fold images.
**Acceptance criteria:** Dark-luxury aesthetic visually preserved on desktop; mobile scroll is measurably smoother (fewer paints in devtools); no layout jump when nav/footer/images load; `overflow-x: clip` rule respected (never `overflow: hidden`).
**Risks:** `content-visibility` mis-sizing → scroll-position jump (set a good `contain-intrinsic-size`); over-reducing blur → off-brand. Confirm visually at 390px and desktop.
**Test commands:** Render index + dashboard at 390px and ≥1280px; devtools "Paint flashing" + Performance trace during scroll; Lighthouse mobile CLS before/after (run 2–3× — GitHub Pages cold-cache TTFB varies, per memory).

---

## Agent 5 — QA & regression
**Maps to:** whole-PR verification
**Scope:** Confirm no desktop, routing, auth, or dashboard regression from Agents 1–4; produce the final change summary.
**Files to inspect:** every file touched by Agents 1–4 (diff), plus the auth guards (`supabase-auth-check.js`, `supabase-member-access.js`) to confirm they were NOT altered.
**Files allowed to edit:** none (QA only) except `reports/` summary docs.
**Files NOT allowed to edit:** all source — read/verify only.
**Tasks:**
1. Desktop pass: index, dashboard, trading-journal, signal-history, admin, about render and behave as before at ≥1280px.
2. Mobile pass at 390px: scroll smoothness, tap targets respond, no layout shift, charts/pickers still load on trigger.
3. Auth/route check: login redirect still works; member gating intact; no nav/footer hardcoded; no second Supabase client introduced.
4. Console check: zero new errors/warnings on each touched page.
5. Write `reports/mobile-performance-results.md`: what changed, expected improvement, anything left for manual review.
**Acceptance criteria:** All preserved behaviors confirmed; new console errors = 0; checklist complete.
**Risks:** Visual confirmation depends on a real browser/device; if unavailable in-environment, mark each item "verified by construction" vs "needs device confirmation" honestly (per the verify-in-a-real-browser lesson).
**Test commands:** parse-sanity each edited HTML; browser at 390px + desktop; `node scripts/test-replay.mjs` if any track-record/replay-adjacent file was touched (54/54 must pass).

---

## Parks-for-human (do NOT auto-fix on this branch)
- **Problem 3** (inline CSS→external de-duplication): high blast radius across every page; separate reviewed project.
- **Image re-encoding** (founder 382 KB / Hamza 115 KB binaries): asset pipeline, not a code edit.
- **Any change to `nav-component.js`/`footer-component.js` internals**, auth JS, `config.js`, or query semantics beyond limits: CLAUDE.md-gated surfaces.

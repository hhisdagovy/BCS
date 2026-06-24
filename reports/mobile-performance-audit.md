# Mobile Performance Audit — Blue Chip Signals

**Date:** 2026-06-24
**Branch:** `claude/mobile-perf-audit-rtbvam`
**Scope:** Mobile loading speed, scroll smoothness, tap responsiveness, route transitions, perceived performance. Desktop behavior, routing, Supabase usage, auth flow, dashboard structure, and branding must be preserved.

---

## 0. Architecture reality check (read this first)

The task brief was written for a React/Vite SPA (bundles, re-renders, hooks, context providers). **BCS is not that.** Per `CLAUDE.md` and confirmed by inspection:

- **No `package.json`, no bundler, no build step.** Static HTML/CSS/vanilla-JS served by GitHub Pages.
- Every route is a **full document load** — there is no client-side router, so "route transitions" = full page reloads. There is no shared JS/CSS bundle cached across navigations except the small files under `assets/`.
- Most pages are **large self-contained HTML files** with page-specific CSS in an inline `<style>` block and page-specific JS in inline `<script>` blocks. This is intentional per CLAUDE.md ("do not extract to shared files unless genuinely reused").

So the React-flavored checks map onto this codebase as follows:

| Brief item | What it actually means here |
|---|---|
| Large initial bundles | Monolithic inline-everything HTML files (150–240 KB each) |
| Unnecessary re-renders | Direct DOM writes / `innerHTML` rebuilds; no virtual DOM |
| Heavy components loading early | Eager `<script>` tags + CDN chart libraries |
| Slow Supabase queries / over-fetch | `.select('*')` without limits; multiple fetches on load |
| Client-side filtering over too much data | Array `.filter()` after fetch (mostly bounded by server `.limit()`) |
| Missing pagination | Mostly present (keyset pagination on signal-history) |
| Blocking JS | Synchronous `<script>` tags mid-document (nav-component) |
| Expensive charts/animations | 64 keyframe/infinite animations on index; backdrop-filter blur stacks |
| Large images/fonts | Founder photo 382 KB; Font Awesome (already async) |

This audit is evidence-driven. Anything not confirmed in code is marked **Needs validation**.

---

## 1. Executive summary

The site is functional and several best practices are already in place (Font Awesome is async-loaded with a `<noscript>` fallback, `prefers-reduced-motion` exists on the animated pages, signal-history uses keyset pagination, index preloads the crest logo and preconnects to the CDN). The mobile lag is **not** caused by missing pagination or runaway queries.

The dominant mobile cost is **front-loaded work on first paint and during scroll**:

1. **Page weight is in the HTML itself.** index.html (240 KB), dashboard.html (182 KB), trading-journal.html (167 KB), admin.html (148 KB), signal-history.html (144 KB) are parsed, style-resolved, and script-compiled on the main thread before the page is interactive. On a mid-range phone this is the single largest first-load cost, and because there is no client router, it is paid again on every navigation.
2. **Compositor/paint pressure during scroll.** index has 64 keyframe/infinite-animation declarations and dashboard has 27, layered with `backdrop-filter: blur()` up to 20px. Blurred, animated surfaces repaint continuously while scrolling — this is the classic "unsmooth / janky" feel on mobile.
3. **Eager loading of heavy third-party libraries.** trading-journal pulls lightweight-charts (standalone build) + Chart.js + the date adapter + flatpickr on every visit, even when the charts are below the fold.

Fixing #2 and #3 is low-risk and high-leverage. Fixing #1 properly is higher-effort and is staged for manual review rather than a blind rewrite (per the staged-sweep lesson and CLAUDE.md's "don't extract inline code without cause").

---

## 2. Top problems, ranked by impact

### Problem 1 — Continuous animations + stacked backdrop-blur cause scroll jank
**Impact:** High (this is the "laggy/unsmooth" symptom directly)
**Files:** `index.html` (64 keyframe/infinite hits), `dashboard.html` (27; `backdrop-filter: blur()` at lines 213, 1200, 1376, 2842, 3255, 3274 — up to blur(20px)), `signal-history.html` (16), `assets/css/signal-style.css`, `assets/css/global.css`
**Root Cause:** Infinite CSS animations keep the compositor awake, and `backdrop-filter: blur()` forces the GPU to re-sample everything behind the element every frame. When such elements are inside or near the scroll area, every scroll frame triggers a repaint. Mobile GPUs are far weaker than desktop, so frames drop below 60fps and scrolling feels sticky.
**Mobile Symptom:** Stuttery scrolling, delayed scroll start, warm device, occasional jank when animated/blurred cards enter the viewport.
**Fix:** (a) Add `content-visibility: auto` + `contain-intrinsic-size` to large below-the-fold sections so off-screen content is not styled/painted. (b) Reduce the largest blur radii on mobile via a `@media (max-width: 768px)` override (e.g. blur(20px)→blur(8px), or drop to a semi-opaque solid where the blur is decorative). (c) Pause purely-decorative `infinite` background animations on small screens. (d) Keep the existing `prefers-reduced-motion` blocks; extend them where animations were added later without the guard.
**Risk:** Low–Medium (visual only; must confirm the dark-luxury look is preserved)
**Difficulty:** Medium
**Recommended Owner/Sub-Agent:** Agent 4 (Mobile UI smoothness)

### Problem 2 — Heavy chart libraries eager-loaded on trading-journal
**Impact:** High (slow load on the second-heaviest member page)
**Files:** `trading-journal.html` lines 15–20: `chart.js`, `chartjs-adapter-date-fns`, `lightweight-charts@5.2.0` (standalone production build, ~250 KB), `flatpickr`
**Root Cause:** All three chart libraries plus the date picker are loaded on initial page load (with `defer`, so not render-blocking, but still fetched, parsed and compiled on the main thread). The journal's equity chart and date pickers are not all above the fold, so a user who never scrolls to or opens them still pays the full download/parse cost on mobile data.
**Mobile Symptom:** trading-journal takes noticeably longer to become interactive; jank as the libraries compile after `defer`.
**Fix:** Lazy-load the chart libraries on demand — inject the `<script>` when the chart container scrolls into view (IntersectionObserver) or when the relevant tab/control is first opened. Keep `flatpickr` lazy-loaded on first focus of a date field. No behavior change once loaded.
**Risk:** Medium (must ensure first chart render still works; needs a "loading" guard so code doesn't call the lib before it arrives)
**Difficulty:** Medium
**Recommended Owner/Sub-Agent:** Agent 1 (Bundle and lazy loading)

### Problem 3 — Monolithic inline HTML pages re-parsed on every navigation
**Impact:** High (first-load and route-transition latency on every page)
**Files:** `index.html` (240 KB), `dashboard.html` (182 KB), `trading-journal.html` (167 KB), `admin.html` (148 KB), `signal-history.html` (144 KB)
**Root Cause:** Each page inlines its full CSS and JS. There is no build step and no shared cached bundle, so the browser cannot reuse a cached stylesheet/script across pages — it downloads and parses the entire document every navigation. Mobile parse/style/compile cost scales with document size.
**Mobile Symptom:** Slow first contentful paint; every internal link feels like a cold load.
**Fix:** Two safe, incremental options (NOT a rewrite): (a) Identify CSS rules duplicated across multiple large pages and move only those into the already-cached external `signal-style.css`/`global.css` so they are downloaded once. (b) Defer non-critical inline `<script>` blocks. A full inline-to-external extraction is explicitly discouraged by CLAUDE.md and should be a separate, reviewed project.
**Risk:** Medium–High (touching shared CSS affects every page; easy to regress layout)
**Difficulty:** High
**Recommended Owner/Sub-Agent:** Manual review / staged project — **do NOT auto-fix now**

### Problem 4 — Dashboard eager-loads ~10 widget scripts, several firing network calls on load
**Impact:** Medium–High
**Files:** `dashboard.html` lines 4136–4146: `market-pulse.js`, `gauge.js`, `fear-greed.js`, `earnings-calendar.js`, `bls-data.js`, `signal-detail.js`, `signal-chart.js`, `backend-signals.js`, `demo-data.js`. `demo-data.js` (18 KB) is loaded with **no `defer`**.
**Root Cause:** All dashboard widgets initialize on page load. Several (`fear-greed`, `earnings-calendar`, `market-pulse`, `econ-engine`) issue their own network requests immediately, competing with the primary signals fetch for the mobile radio and main thread. `demo-data.js` is parsed synchronously.
**Mobile Symptom:** Dashboard is slow to settle; multiple spinners; contention on first paint.
**Fix:** (a) Add `defer` to `demo-data.js`. (b) Lazy-init below-the-fold widgets (fear-greed gauge, earnings calendar, market pulse) with IntersectionObserver so their network calls fire only when scrolled near. (c) Confirm `demo-data.js` is only needed in demo mode and gate its load if so (**Needs validation** — see §3).
**Risk:** Low–Medium
**Difficulty:** Medium
**Recommended Owner/Sub-Agent:** Agent 1 (lazy loading) + Agent 2 (data loading)

### Problem 5 — `admin.html` loads the full entitlements table with no limit
**Impact:** Medium (admin-only, but degrades as the member base grows)
**Files:** `admin.html:1593` — `supabase.from('bcs_entitlements').select('*')` (no `.limit()` / `.range()`)
**Root Cause:** The admin members view fetches every entitlement row and renders client-side. Fine at small scale, linear cost as members grow; the whole set crosses the wire and is held in memory on the device.
**Mobile Symptom:** Admin page slow/heavy on a phone once the table is large.
**Fix:** Add server-side pagination (`.range()`), or at minimum a `.limit()` with a "load more" control, and select only the columns the table renders instead of `*`.
**Risk:** Medium (admin data correctness; must not drop rows the UI depends on)
**Difficulty:** Medium
**Recommended Owner/Sub-Agent:** Agent 2 (Supabase/data loading)

### Problem 6 — Large images shipped at full size with no lazy-loading
**Impact:** Medium (mostly `about.html`)
**Files:** `assets/images/Founder*.{png/jpg}` (382 KB), `assets/images/Hamza*` (115 KB), `assets/images/logo.png` (69 KB), `assets/images/Crest logo.png` (68 KB). Only `about.html` has a single `loading="lazy"`.
**Root Cause:** The founder photo (382 KB) and Hamza image (115 KB) are large and load eagerly. Logos are reused across pages but are reasonably small. No `width`/`height` attributes on several `<img>` (login, reset-password, welcome-setup, maintenance).
**Mobile Symptom:** about page consumes ~400 KB of image bandwidth up front; minor layout shift as logos load without reserved dimensions.
**Fix:** (a) Add `loading="lazy"` + explicit `width`/`height` (or `aspect-ratio`) to below-the-fold images. (b) Compress/resize the founder and Hamza images (a 382 KB hero photo can typically drop to <100 KB at display size). Image re-encoding is a binary asset change — flag for manual handling, but the HTML attribute fixes are safe now.
**Risk:** Low
**Difficulty:** Low (HTML attrs) / Medium (re-encoding assets)
**Recommended Owner/Sub-Agent:** Agent 4 (Mobile UI smoothness) for attributes; manual for re-encoding

### Problem 7 — `nav-component.js` is a render-blocking synchronous script and injects nav after paint
**Impact:** Low–Medium (CLS + a parser stall on every page)
**Files:** `assets/js/nav-component.js` (15 KB), referenced without `defer`/`async` mid-document on every page (e.g. `dashboard.html:3630`, `index.html:3152`, `signal-history.html:1698`)
**Root Cause:** The nav is injected at runtime into `#nav-placeholder`. The script is synchronous, so it pauses HTML parsing, and because the placeholder has no reserved height the nav appears late and pushes content down (layout shift). CLAUDE.md forbids hardcoding nav HTML, so the component must stay — but its loading and the reserved space can be improved.
**Mobile Symptom:** Brief content jump as the nav appears; small parse stall.
**Fix:** (a) Give `#nav-placeholder` a reserved min-height matching the nav so injection causes no shift. (b) Evaluate `defer` on the nav script (it currently runs where it sits; deferring needs verification that nothing above depends on it). Per CLAUDE.md, only edit `nav-component.js` when the task is explicitly about nav — here the change is the placeholder height in pages + optionally the script attribute, coordinated carefully.
**Risk:** Low (reserved height) / Medium (touching the shared nav script)
**Difficulty:** Low
**Recommended Owner/Sub-Agent:** Agent 4 (Mobile UI smoothness)

### Problem 8 — Runtime-injected nav/footer have no reserved space (CLS)
**Impact:** Low
**Files:** all pages using `#nav-placeholder` + `footer-component.js`
**Root Cause:** Same mechanism as #7 for the footer. Footer is below the fold so less impactful, but contributes to cumulative layout shift metrics.
**Mobile Symptom:** Minor shift near page bottom.
**Fix:** Reserve footer height via CSS on the placeholder/host element.
**Risk:** Low
**Difficulty:** Low
**Recommended Owner/Sub-Agent:** Agent 4

---

## 3. Needs validation (suspected, not yet proven in code)

- **`demo-data.js` loaded for all dashboard users.** The `<script>` is unconditional (`dashboard.html:4146`). Whether the 18 KB payload is actually used outside demo mode requires reading the file's guard logic. *Validate before gating its load.*
- **Duplicate/over-fetching across dashboard widgets.** Multiple widgets fetch independently; whether any two fetch the same endpoint (true duplication) vs distinct data sources needs a request-level trace. *Validate with a network capture before "de-duping".*
- **Magnitude of CLS** from nav/footer/image injection. The mechanism is real; the actual CLS score needs a Lighthouse/devtools measurement on a throttled mobile profile. (Note from memory: GitHub Pages cold-cache TTFB variance is a known confound — measure several runs.)
- **Client-side `.filter()` cost in signal-history.** Filtering runs over a server-`.limit()`ed page (PAGE_SIZE), so the working set is bounded; this is likely fine and is **not** flagged as a problem, but worth confirming PAGE_SIZE is modest on mobile.

## 4. Investigated and explicitly NOT flagged (avoid re-deriving)

- **Font Awesome is not render-blocking.** Every page uses `rel="preload" ... onload="this.rel='stylesheet'"` with a `<noscript>` fallback. The grep showing it as "blocking" only matched the `<noscript>` line. Already optimized.
- **signal-history pagination is correct.** Proper keyset pagination (`.order('timestamp').limit(PAGE_SIZE)` + `.lt('timestamp', _lastTsIso)`), server-side filters via `.eq/.ilike/.gte/.lte`. Heatmap uses `.limit(2000)`. No full-table scan.
- **index.html already preloads the crest logo, preconnects to the CDN, and async-loads Font Awesome.** Good baseline.
- **`prefers-reduced-motion` exists** in `global.css`, `signal-style.css`, and on index/dashboard/about/signal-history/track-record. The remaining issue is default (non-reduced-motion) mobile users, addressed in Problem 1.

---

## 5. Fix sequencing (highest impact, lowest risk first)

1. **Problem 1c/1b — mobile blur reduction + pause decorative infinite animations** (CSS-only, `@media` guarded) — safe now.
2. **Problem 4a — `defer` on `demo-data.js`** — one-line, safe now.
3. **Problem 6 (attributes) — `loading="lazy"` + dimensions on below-fold images** — safe now.
4. **Problem 7a/8 — reserved nav/footer placeholder height (CLS)** — safe now.
5. **Problem 1a — `content-visibility: auto` on below-fold sections** — safe, test render.
6. **Problem 2 — lazy-load chart libs** — medium risk, needs a load guard; do with care.
7. **Problem 4b — lazy-init dashboard widgets** — medium risk.
8. **Problem 5 — admin entitlements pagination** — medium risk, admin-only.
9. **Problem 3 — inline CSS de-duplication into cached stylesheets** — high effort, **manual review project, not auto-fixed**.

Image re-encoding (Problem 6 binaries) and the inline-extraction project (Problem 3) are flagged for manual handling, consistent with CLAUDE.md's rules against blind rewrites and the staged-sweep lesson.

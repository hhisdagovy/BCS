# Mobile Performance — QA & Regression Results

**Date:** 2026-06-24
**Branch:** `claude/mobile-perf-audit-rtbvam`
**Agent:** Agent 5 (QA & regression) — read-only verification, no source edits
**Source maps:** `reports/mobile-performance-audit.md`, `reports/mobile-performance-subagent-plan.md`

This is a static-analysis + single-repo-test verification. There is no build system
(static HTML / vanilla JS, GitHub Pages, no npm). No browser was available in this
environment, so every claim below is labelled **static-verified / safe-by-construction**
or **needs device confirmation**. Nothing is asserted as visually confirmed that was not.

---

## 1. Summary of what was found

The five performance commits on this branch are **clean, in-scope, and regression-safe by
static analysis**. Verdict: **GO for the PR**, with the residual gaps in §5 documented (not
blocking) and the visual/device items in §4 flagged for confirmation on a real phone.

Scope was verified against the correct base. `git diff main..HEAD` is misleadingly large
(287 files) because `main` is far behind this branch and the branch carries a large body of
already-merged prior work. The **perf work itself** is the range `57b04f3..HEAD` (57b04f3 is
the merge commit immediately before the audit commit). That range touches **12 files**:
7 source files + 5 docs/memory files. No auth JS, no `config.js`, no `supabase-browser.js`,
no `nav-component.js`/`footer-component.js`, no migration, no edge function, no schema was
touched. Confirmed at both the per-commit level and the aggregate-range level.

Source files changed by the perf commits:
`admin.html`, `dashboard.html`, `trading-journal.html`, `signal-history.html`, `index.html`,
`assets/css/global.css`, `assets/css/signal-style.css`.

Auth guards are intact. `admin.html` still gates on `isStaffUser()` imported from
`supabase-auth-check.js` (line 1517/1552) — that file is **not in the diff**, so the dual
staff/role check it performs is unchanged. No second Supabase client (`createClient` /
`new SupabaseClient`) was introduced. No nav or footer HTML was hardcoded; the only
nav/footer-related change is reserving `#footer-placeholder` height for CLS (correct, since
the footer is normal-flow), with the nav placeholder deliberately left unreserved (the nav is
`position: fixed` and reserving it would *create* a shift).

---

## 2. What was fixed (per commit)

| Commit | Title | What it does | Verified |
|---|---|---|---|
| `739efc4` | perf(mobile): audit + sticky-nav blur cap | Adds the audit + sub-agent plan docs; caps `nav` / `.nav-sub-panel` backdrop-blur on `max-width:768px` only (14/24px → 4/8px). Backgrounds are 92–100% opaque so the blur is barely visible. | static-verified scoped + additive |
| `e001f0e` | perf(admin): paginate entitlements + trim columns | Replaces `bcs_entitlements.select('*')` (unbounded) with an explicit column list + `.range()` pagination (`USERS_PAGE_SIZE = 50`) ordered by `user_id`, plus a "load more" control. | static-verified |
| `51da441` | perf(admin): restore exact total-member count | Adds a `head:true, count:'exact'` query so `statTotal` shows the true total again after pagination (instead of loaded-row count). | static-verified |
| `eecc5bd` | perf(mobile): blur caps + gate decorative loops + footer CLS | Mobile blur caps on `.sp-why-card/.sp-strategy-card/.sp-tool-card` (signal-style), `.clarity-card` (index), `.dmc-panel`/`.sig-fan-panel` (dashboard); freezes decorative infinite loops (chaos-hero set, `.ticker-track`, `.sp-phone-glow`) on mobile **and** in `prefers-reduced-motion`; reserves `#footer-placeholder` min-height on index/dashboard/signal-history. | static-verified scoped + additive |
| `0b75ba7` | perf(lazy): defer chart libs + flatpickr; defer demo-data | trading-journal: removes 4 eager `<script>` libs; adds `loadScriptOnce` + cached `ensureChartLibs()` / `ensureFlatpickr()`; charts render via IntersectionObserver `activateCharts()`; flatpickr attaches on first date-field focus. dashboard: adds `defer` to `demo-data.js`. | static-verified (guards) / chart-on-scroll + picker-on-focus need device confirmation |

(The four `chore(memory)` commits between these touch only `.claude/` memory + think-bank
docs — no source.)

---

## 3. Files changed (perf scope `57b04f3..HEAD`)

Source (7):
- `admin.html` — +120 / pagination + exact-count
- `dashboard.html` — +32 / mobile CSS + `demo-data.js defer`
- `trading-journal.html` — +233 / lazy chart libs + flatpickr
- `signal-history.html` — +7 / footer CLS reserve
- `index.html` — +38 / mobile CSS + footer CLS reserve
- `assets/css/global.css` — +16 / mobile nav blur cap
- `assets/css/signal-style.css` — +16 / mobile card blur cap + phone-glow freeze

Docs / memory (5, non-shipping): `reports/mobile-performance-audit.md`,
`reports/mobile-performance-subagent-plan.md`, `.claude/agents/memory/frontend-builder.md`,
`.claude/self-grades.md`, `.claude/think-bank-context.md`.

**Confirmed NOT touched** (forbidden surfaces): `supabase-auth-check.js`,
`supabase-member-access.js`, `assets/js/config.js`, `src/lib/supabase-browser.js`,
`nav-component.js`, `footer-component.js`, `supabase/migrations/*`, `supabase/functions/*`,
any schema.

---

## 4. Expected performance improvements

All improvements are **expected by construction** from the change; the magnitude
**needs device confirmation** (no browser here, and GitHub Pages cold-cache TTFB varies — run
Lighthouse mobile 2–3×).

- **Scroll smoothness (mobile).** Capping the largest `backdrop-filter: blur()` radii on
  `max-width:768px` reduces per-frame GPU re-sampling on the surfaces that sit in the scroll
  flow (nav, signal cards, dashboard panels, index clarity card). Freezing the decorative
  infinite loops (chaos-hero, ticker track, phone glow) stops keeping the compositor awake.
  Expected: fewer paints/frame and steadier 60fps scroll on weak mobile GPUs. *Device-confirm
  with Paint-flashing + a Performance trace at ~390px.*
- **trading-journal time-to-interactive.** Chart.js + adapter + lightweight-charts (~250 KB)
  and flatpickr are no longer fetched/parsed/compiled on load; they load on first chart
  reveal / first date-field focus. Expected: lower main-thread compile cost on first paint.
  *Device-confirm the chart still renders on scroll and the picker opens on focus at 390px.*
- **dashboard first paint.** `demo-data.js` is now `defer`, so its parse no longer blocks the
  parser mid-document. Small, safe win.
- **admin scalability.** Entitlements load 50 rows/page instead of the entire table, and only
  the columns the UI reads cross the wire. Expected: bounded payload and memory as the member
  base grows. *Device-confirm "load more" paging and that no rendered field went missing.*
- **CLS.** Reserving `#footer-placeholder` height removes the bottom-of-page shift when the
  footer is injected. The nav is `position: fixed` and was correctly left unreserved.
  *Device-confirm CLS delta with Lighthouse mobile.*

Desktop look: **safe-by-construction** — every CSS change is additive (zero removed lines)
and lives inside `@media (max-width: 768px)` or `prefers-reduced-motion`. A diff with no
removed declarations is the proof desktop rules are untouched.

---

## 5. Issues left unresolved (documented, not blocking)

- **Admin breakdown stats count loaded rows only.** `statTotal` is now exact (head-count
  query), but `statBundle` / `statSingle` / `statActive` are computed by iterating
  `allUsers` in `computeStats()` (admin.html ~1687), which holds only the rows loaded so far.
  They grow toward the true totals as the admin clicks "load more" and are exact only once all
  pages are loaded. Trade-off accepted to avoid three extra count queries on load.
- **signal-history holds up to 200 client rows per page** (`PAGE_SIZE = 200`). Confirmed all
  ticker/direction/status/date filters are **server-side** (`.eq/.ilike/.or/.gte/.lte` +
  `.limit(PAGE_SIZE)`); the client `.map`/`.sort` runs only over the ≤200-row page. Bounded
  and acceptable; flagged because 200 is the working-set size on a phone.
- **Image re-encoding (binary assets)** — deferred to manual. Not in this branch's perf
  commits. (Note: the full `main..HEAD` view shows several images already re-encoded by prior
  merged work, e.g. Founder/Hamza/logo, but that is **not** part of this perf scope.)
- **Inline-CSS → external de-duplication (audit Problem 3)** — explicitly parked for a
  separate reviewed project (high blast radius across every page). Not attempted here.
- **`content-visibility: auto` on below-fold sections (audit Problem 1a)** — deferred by
  Agent 4: a wrong `contain-intrinsic-size` causes the exact scroll-jump it is meant to avoid,
  and there was no browser to measure a justified size. Honest deferral, not a miss.
- **Lazy-init of below-fold dashboard widgets (audit Problem 4b)** — not done this round;
  only `demo-data.js` defer landed. Candidate for a follow-up.

---

## 6. Next recommended fixes

1. **Device pass at 390px (highest priority).** Confirm: chart renders on scroll-in, date
   picker opens on first focus (altInput path), mobile scroll is visibly smoother, no footer
   CLS jump, admin "load more" pages correctly. These are the only items not statically
   provable.
2. **Admin breakdown counts** — add three `head:true, count:'exact'` queries (or one grouped
   count) so bundle/single/active match the now-exact total without over-fetching.
3. **Lazy-init dashboard widgets** (fear-greed, earnings-calendar, market-pulse) via
   IntersectionObserver so their network calls fire only near-viewport.
4. **`content-visibility: auto`** on the index/dashboard below-fold sections once a measured
   `contain-intrinsic-size` is available from a real layout.
5. **Image re-encoding** for any remaining oversized assets (asset-pipeline task, not a code
   edit).
6. **Inline-CSS de-dup** as a separate reviewed project (audit Problem 3).

---

## 7. Exact test results

**Replay engine (regression canary):** `node scripts/test-replay.mjs` → **54 passed, 0 failed.**
None of the perf commits touch `assets/js/bcs-replay.mjs`, so this confirms no incidental
regression. (The file appears in the full `main..HEAD` view only because `main` lags this
branch; it is **not** in the perf scope `57b04f3..HEAD`.)

**Inline-JS parse validation** (extract non-`src` `<script>` blocks, strip full multi-line
`import … from …;` statements, `new Function`, retry wrapped in async to allow top-level
await):
- `admin.html` — PASS (3 inline blocks)
- `dashboard.html` — PASS (4 inline blocks)
- `trading-journal.html` — PASS (1 inline block)
- `signal-history.html` — PASS (2 inline blocks)
- `index.html` — PASS (5 inline blocks)

**CSS sanity:**
- `assets/css/global.css` — braces balanced (125 `{` / 125 `}`).
- `assets/css/signal-style.css` — braces balanced (430 `{` / 430 `}`).
- **No `overflow: hidden` introduced** in any changed CSS or inline style (CLAUDE.md requires
  `overflow-x: clip`). Zero added lines match `overflow:\s*hidden`.
- **Mobile scoping confirmed by hunk inspection:** every blur cap and animation freeze is
  inside `@media (max-width: 768px)` or `prefers-reduced-motion`. Both CSS files and all
  inline-style hunks are **additive (zero removed declarations)**, which proves desktop rules
  are untouched. `#footer-placeholder` reservations are the only unconditional rules and they
  affect only a runtime-injected placeholder (cannot shift real content).

**Chart-guard verification (audit Problem 2 risk — "calling a lib before load"):** static
analysis confirms no charting API is reachable before `ensureChartLibs()` resolves:
- `renderCharts()` (3121) awaits `ensureChartLibs()` in a try/catch with a loading state
  before fanning out to the five render functions (3131).
- `renderEquityCurve()` (3155) independently awaits `ensureChartLibs()` (cached promise)
  before `new Chart` (3270), so its two extra callers (period button 2196, 1D picker 2233)
  are guarded.
- The four synchronous `LightweightCharts.*` renderers (renderPnLByTicker 3544, renderWinRate
  3588, renderMonthlyPnL 3683, renderPnLByStrategy 3753) have **no external call sites** — they
  run only inside the post-await `renderCharts()` fan-out.
- `requestChartRender()` (2085) only calls `renderCharts()` when `chartsActivated`; otherwise
  the IntersectionObserver's `activateCharts()` drives the first render — so data-path calls
  before activation are no-ops, not premature API calls.
- `flatpickr(...)` calls (2209–2227) are all inside the block guarded by
  `await ensureFlatpickr()` (2208).

Auth / client / nav-footer integrity:
- No forbidden file in the perf diff (auth JS, config.js, supabase-browser.js, nav/footer
  components, migrations, edge functions) — confirmed by name filter.
- No `createClient` / `new SupabaseClient` added.
- Admin dual staff/role check unchanged (`isStaffUser` from `supabase-auth-check.js`, not in
  diff).
- No hardcoded nav/footer HTML; only the correct footer-placeholder CLS reservation added.

---

**Verdict: GO for the PR.** Five perf commits, in-scope, additive, regression-canary green
(54/54), all inline JS parses, CSS balanced with no `overflow:hidden` and desktop untouched,
chart-guard safe by construction. Open items in §5 are documented trade-offs, not blockers;
the only things not statically provable (mobile scroll feel, chart-on-scroll, picker-on-focus,
CLS magnitude) are flagged for a device pass at 390px before relying on the perf numbers.

# Sector Rotation Flow — Member Page

Member tool at `/sector-flow`. Shows estimated rotation pressure across the
eleven SPDR sector ETFs versus SPY: a heat-ranked sector map, inferred
rotation relationships, and per-sector detail across four timeframes
(5m, 30m, 1h, session).

The data is produced by the `sector_flow/` engine in the
**bluechip-signals** repo (see `sector_flow/README.md` there for the
calculation methodology, env vars, and cron). This document covers the BCS
side: page, schema, RLS, data flow, deployment, and rollback.

## Page architecture

| File | Role |
|---|---|
| `sector-flow.html` | Member page shell. `bcs-auth-pending` head gate, internal nav, noindex. |
| `assets/css/pages/sector-flow.css` | All page styles. V2 command bar, summary strip, three-lane map, persistent detail rail, rank board, mobile sector index, atlas charts, and reduced-motion rules. |
| `assets/js/pages/sector-flow-core.mjs` | Pure logic: snapshot validation, stale-state, heat tiers, rankings, regime label, map geometry. No DOM, no fetch — node-tested. |
| `assets/js/pages/sector-flow-render.mjs` | DOM/SVG builders. No fetch, no auth — drivable with fixtures. |
| `assets/js/pages/sector-flow-app.js` | Wiring: auth gate, Supabase reads, 60s visibility-aware polling (atlas on a 3-minute cadence, today's window only), timeframe/view/range switching with a request-sequence guard + AbortController. |
| `preview-sector-atlas.local.html` | Local-only harness (gitignored via `preview-*.html`). Drives the real core/render modules with an embedded snapshot of live rows so the atlas can be inspected without a logged-in session: `node scripts/serve-local.mjs` then open `/preview-sector-atlas.local.html`. |

These files belong to `sector-flow.html` only. Do not import them from other
pages (the dashboard preview card deliberately re-implements its tiny logic
inline for this reason).

## Version 2 decision hierarchy

The live surface is organized around one member question: where is estimated
sector momentum leaving, where is it building, and is the evidence strong
enough to inspect further?

1. **Command bar** keeps the time horizon, analysis mode, and node comparison
   in one place. The node metric switches between return versus SPY and total
   sector return without changing the underlying pressure model.
2. **Snapshot strip** states the current regime, momentum leader, momentum
   laggard, average model confidence, and route count before the user reads a
   chart.
3. **Capital Rotation Map** places all 11 sectors into explicit Outflow,
   Balanced, and Inflow lanes. Higher rows lead SPY within each lane. Arrow
   width encodes route magnitude. Route opacity carries confidence. The node
   confidence bar, direct percentages, lane labels, and ▲/▼ symbols ensure
   color is never the only encoding.
4. **Sector Focus** stays visible beside the desktop map. It combines the
   selected sector's momentum, return versus SPY, absolute return, price,
   confidence, model inputs, connected routes, and top-holding contribution.
   `Inspect historical trend` carries the selected ETF into History.
5. **Pressure Rankings** presents separate inflow and outflow tables beside a
   directional-route ledger. Members can sort both tables by rotation
   momentum, return versus SPY, or confidence.

The map shows the strongest 3 routes by default. `All routes` reveals every
validated edge. `Selected sector` isolates the chosen ETF. Hover and keyboard
focus temporarily mute unrelated paths, while click selection keeps a gold
outline without permanently suppressing the rest of the market.

Responsive behavior is a deliberate re-composition:

- **Desktop:** map and sticky Sector Focus panel share one row.
- **Tablet:** the full map remains first. Sector Focus moves below it, followed
  by 2 ranking columns and a full-width route ledger.
- **Mobile:** the SVG map is replaced by a complete 11-sector selector. Sector
  Focus and the sortable rankings remain full fidelity with no horizontal
  page overflow.

Auth sequence (same as signal-history): session check → staff bypass →
`fetchMemberState` + `evaluateMemberStateAccess({ requireSetup: true })` →
redirects (`welcome-setup`, `upgrade`, inactive/account-issue logouts) →
page-maintenance check → reveal `bcs-auth-pending`. Any active paid plan
(single or bundle) has access. The page is registered in
`scripts/legal-guards.mjs` `memberPages`, so CI fails if the head gate is
ever removed.

## Supabase tables

Migration: `supabase/migrations/20260712000001_sector_flow.sql` (append-only
history; revert via a new migration).

- `sector_flow_snapshots` — one row per (captured_at, timeframe, etf).
  Heat score −100..+100, confidence 0..1, returns/volume/pressure inputs,
  `data_status`, `methodology_version`, `metadata` jsonb (confidence
  components, fallback flags).
- `sector_flow_edges` — one row per inferred relationship per
  (captured_at, timeframe, source_etf, destination_etf). `rotation_strength`
  0..100, confidence, metadata.

Unique constraints make engine upserts idempotent. Indexes cover latest-
snapshot lookup (timeframe, captured_at desc), per-ETF history, and
market-date history.

### RLS behavior

- RLS enabled on both tables.
- One `select` policy each, `to authenticated using (true)` — the same
  pattern as `bcs_signals`. Anonymous users get nothing.
- No insert/update/delete policies exist, so browser roles cannot write.
  All writes come from the engine's service-role key, which bypasses RLS
  and lives only in the VPS environment.
- Paid-membership enforcement is at the page gate (member-onboarding
  `fetch_state`), matching every other member surface.

## Sector constituents ("Inside the fund")

The atlas explains rotation *between* sectors. The constituents block under the
Sector Detail panel explains it *inside* one: the fund's five largest holdings,
each name's move for the last completed session, and its contribution to the
sector's move in percentage points of the fund.

`contribution_pp = weight% / 100 x price change%`

Contributions are additive, so a mid-weight name with a large move outranks a
heavy name that sat still. Rows are ranked by absolute contribution, because the
question is who moved the sector, not who is biggest.

| Piece | Where |
|---|---|
| Weights dataset | `backend/data/sector_holdings.json` — 11 ETFs x top 5, dated |
| API | `backend/routes/sector.py` — `GET /api/sector/constituents` |
| Pure logic | `sectorConstituents`, `contributionShare`, `formatContribution`, `describeConstituents` in `sector-flow-core.mjs` |
| Rendering | `renderConstituents` in `sector-flow-render.mjs` |
| Container | `#sf-constituents`, shared by the responsive Sector Focus panel |

### Why the API is server-side, and why it is per sector

The panel only ever shows one sector, so `GET /api/sector/constituents?etf=XLK`
prices exactly that one: five holdings plus the fund, six Finnhub calls,
answered inline in about a second. Quotes are cached per symbol for 10 minutes
and shared across sectors and members, so clicking through the map is free after
the first visit to each sector.

It is server-side because the Finnhub key is a shared free-tier key at 60
calls/minute. A browser fetching its own quotes would burn that on one page view
and 429 every other member.

Without `?etf=`, every sector comes back using only quotes already cached, so
the endpoint never fires a burst of upstream calls.

An earlier version swept all 66 symbols up front. That took over a minute, could
not run inside a request, and needed a background thread plus a client retry to
hide the wait. Per-sector removed all of it.

### Diagnosing it

Every response carries `reason` and `key_present`, so open the endpoint in a
browser and read why it is not priced:

| `reason` | Meaning |
|---|---|
| `ok` | Priced. |
| `no_api_key` | Neither `FINNHUB_API` nor `FINNHUB_API_KEY` is set on the backend. |
| `rate_limited` | Finnhub returned 429. Cached sectors still price. |
| `http_4xx` / `http_5xx` / `upstream_error` | Finnhub failed. |
| `no_quotes_returned` | The key works but no symbol in that sector returned a quote. |
| `no_sector_requested` | Called without `?etf=` and nothing was cached yet. |

`key_present` reports only whether a key is set. The key itself never appears in
a response. `/api/health` reports the deployed git sha, which is the fastest way
to tell whether a backend change actually shipped.

### What it is not

- **Not fund flows.** Contribution is weight times price change. It does not
  measure money entering or leaving the fund, and the copy must never say it
  does.
- **Not the same clock as the heat score.** Finnhub quotes are change against
  the prior close, so during market hours this is today's move so far and after
  the bell it is the completed session. The panel labels it from the quote
  timestamp rather than asserting a session; never merge it with the intraday
  heat score, which is a different measurement on a different cadence.
- **Not a live weights feed.** See below.

### Refreshing sector holdings

`backend/data/sector_holdings.json` is a dated snapshot of published fund
holdings, carrying `as_of` and `source`. Weights drift as funds rebalance and
prices move, so refresh it quarterly, or after any large index change.

1. Pull the current top 5 by weight for each of the eleven SPDR sector ETFs
   (issuer holdings files are authoritative; aggregators are close enough for a
   top-5 ordering).
2. Update `weight`, `symbol`, and `name` per sector, then set `as_of` to the
   capture date and `source` to where the numbers came from.
3. Run `node scripts/test-sector-flow.mjs`. The suite checks all eleven sectors
   are present, five names each, unique symbols, plausible weights, and that the
   dataset stays dated and sourced.

The `as_of` date is rendered next to the numbers on the page. If it is stale, a
member can see that it is stale, which is the point of shipping the date.

The route reads `FINNHUB_API` from the Railway environment, falling back to
`FINNHUB_API_KEY`, at call time rather than import time, so a key added after
boot still works. Finnhub wants dotted tickers hyphenated (`BRK.B` -> `BRK-B`),
and answers for an unknown symbol with an all-zero body and a 200 rather than an
error; both are handled.

Degradation, in order: no Finnhub key or an upstream failure returns holdings
and weights with `priced: false` and a `reason`, and the panel shows the names
without contributions. A missing sector renders nothing at all, leaving the detail panel
exactly as it was. Nothing is ever synthesized.

## Frontend data flow

1. On load and every 60 seconds while the tab is visible (polling stops on
   `visibilitychange: hidden`), the app asks for the newest `captured_at`
   for the active timeframe.
2. It then fetches all snapshot rows for exactly that `captured_at` +
   timeframe, and all edge rows for the same capture.
3. `validateSnapshotRows` rejects empty results, mixed timestamps, mixed
   timeframes, and missing required fields — nothing renders unless the
   capture is internally consistent. Edge rows from any other capture are
   dropped.
4. State machine: `live` (market open, data ≤ 10 min old), `stale` (market
   open, older than 10 min — labeled, never presented as live), `closed`
   (market closed — newest session snapshot with its timestamp). Empty
   results, partial captures, Supabase errors, and not-yet-provisioned
   tables each render an explicit state. No synthetic fallback data exists
   in production paths.
5. Rapid timeframe switching is race-safe: every load increments a sequence
   id and aborts the in-flight request; stale responses are discarded.

Edge animation runs only in the `live` state and is disabled under
`prefers-reduced-motion`. All sector nodes and edges are keyboard-focusable
with descriptive labels; status updates go through one `role="status"`
live region.

## Rotation Atlas (windowed views)

The live map answers "what is rotating right now" from a single capture. The
**Rotation Atlas** answers "what has been rotating, for how long, and do the
timeframes agree" by reading a window of captures. Both live on
`sector-flow.html` behind one `Live Map / Rotation Atlas` toggle; the timeframe
bar applies to both (it selects the measurement window), and the atlas adds its
own range bar (`Today`, `5 Days`, `2 Weeks`).

Four views, all fed from the same tables:

| View | Encoding | Reads |
|---|---|---|
| **Sector heat tape** | Diverging ramp (11 rows x one column per capture), neutral gray midpoint | capture rows, or `sector_flow_daily` for 2 Weeks |
| **Rotation persistence matrix** | Sequential gold ramp, 11x11, share of captures the pair was drawn in | edge rows, or `sector_flow_edge_daily` |
| **Timeframe agreement strip** | Same diverging ramp, one lane per timeframe for the selected sector | capture rows for one ETF, capped at 5 days |
| **Alert overlay** | Brand-accent pins on the tape's top lane | `bcs_signals`, mapped ticker to sector ETF |

Under the tape is a dispersion strip: the standard deviation of the eleven heat
scores at each capture, on a **fixed 0 to 50 domain** so a quiet day and a
violent day are comparable. Scaling it to each window's own maximum would make
every day look equally dramatic.

Encoding rules (in `sector-flow-render.mjs`, enforced by the palette choice):

- Heat is polarity, so it uses **one diverging ramp with a neutral gray
  midpoint**. The brightest step on each arm is the page's own `--sf-pos-text` /
  `--sf-neg-text`, so the tape and the map speak the same language.
- Persistence is magnitude, so it uses **one sequential gold ramp**, and
  brighter means more persistent. Do not reword the hint to say "darker".
- Alert pins are **annotation**, so they wear the brand accent and never a heat
  color.
- Nothing is encoded by color alone: every cell carries its numbers in a hover
  tooltip and a focus label, and a `Table view` disclosure mirrors the tape.

### Windowing and row limits

`fetchAllRows()` in the app pages every atlas query with `.range()`. This is not
optional: a five-day window is roughly 4,200 snapshot rows, and a single
PostgREST response would truncate it and silently draw a tape missing its oldest
columns. Page size is 1,000 and the page cap is 12.

Windows are trimmed by trading day, not by calendar day.
`queryFloorDate()` deliberately over-reaches (it cannot know holidays) and
`filterRecentTradingDays()` then keeps only the newest N days actually present.

Growth is roughly 4,400 rows per trading day across both tables, so anything
past about two weeks must read a rollup rather than capture rows. That is what
migration `20260729000001_sector_flow_rollups.sql` provides.

### Rollup views

`supabase/migrations/20260729000001_sector_flow_rollups.sql` adds two read-only
views, both `security_invoker = true` so they inherit the base tables' RLS
(authenticated select only, no writes, nothing for anon):

- `sector_flow_daily` — per sector, per day, per timeframe: open/close/min/max/
  average heat, average confidence, capture count, degraded-capture count.
- `sector_flow_edge_daily` — per pair, per day, per timeframe: captures the pair
  appeared in, average and max strength, average confidence.

**The migration is not applied automatically.** Until `supabase db push` runs,
the `2 Weeks` range degrades to an explicit message naming the migration; the
`Today` and `5 Days` ranges work from the base tables and are unaffected.

### Legal fences on the atlas

Aggregation is exactly where a model estimate starts to look like a
measurement, so the atlas repeats the disclosure verbatim and adds two fences,
all three enforced by `scripts/legal-guards.mjs`:

> Aggregating captures across a window does not turn these estimates into
> measurements.

> Alert markers show what the sector estimate was at the nearest capture before
> an alert fired. They are context only, not a claim that rotation caused the
> alert or that any heat level predicts an outcome. The number of alerts in any
> window is far too small to support a performance conclusion.

The alert overlay is context, never attribution and never evidence. The guard
also fails the build on any `win rate` / `hit rate` / `success rate` phrasing
appearing on this page.

## Dashboard preview

`dashboard.html` carries one `card-sector-flow` bento card (top inflow, top
outflow, rotation state, updated age, link). `loadSectorFlowPreview()` in
`dashboard-app.js` is read-only and never blocks dashboard init; any error
(including tables not yet provisioned) degrades to "Not available yet."

## Methodology disclosure

The page shows this verbatim, enforced by `scripts/legal-guards.mjs`:

> Rotation relationships are model generated estimates based on relative
> performance, volume, liquidity, and directional market pressure. They do
> not represent directly observed transfers of capital between sectors.

Never add copy implying observed dollar transfers between sectors, and
never invent dollar amounts.

## Validation

```bash
node scripts/test-sector-flow.mjs   # core logic, V2 map state, atlas math, gate checks
node scripts/legal-guards.mjs       # member-page gates + disclosure fences
node scripts/build-pages-artifact.mjs && node scripts/build-pages-artifact.mjs --verify-only
node scripts/test-replay.mjs        # unrelated suite, confirms no regression
```

## Deployment steps (manual, in order)

1. Review and apply the migration: `supabase db push` (from a reviewed
   checkout of main after merge). Verify both tables + policies in the
   Supabase dashboard.
2. On the VPS (bluechip-signals repo): pull the engine branch/merge, then
   dry-run `python -m sector_flow.runner --force` and review the printed
   diagnostics.
3. One controlled write test:
   `SECTOR_FLOW_WRITE_ENABLED=true python -m sector_flow.runner --force`,
   then confirm rows in `sector_flow_snapshots` / `sector_flow_edges`.
4. Set `SECTOR_FLOW_WRITE_ENABLED=true` in the VPS env and add the cron
   entry from `sector_flow/README.md`.
5. Merge this repo's PR to main → GitHub Pages deploys the page.
6. Verify as a member: live state during market hours, stale labeling,
   closed state after hours, and the dashboard card.

## Rollback

- Frontend: revert the PR (page, assets, dashboard card, guards) and push
  main — Pages redeploys without the page. The dashboard card fails safe
  even if tables remain.
- Engine: remove the cron entry and/or set `SECTOR_FLOW_WRITE_ENABLED=false`
  — data simply stops updating; the page shows its stale/closed states.
- Schema: write a new migration that drops `sector_flow_edges` then
  `sector_flow_snapshots` (never edit the original migration file).

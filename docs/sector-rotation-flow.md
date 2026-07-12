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
| `assets/css/pages/sector-flow.css` | All page styles. Desktop map + side panels; mobile ranked list; reduced-motion rules. |
| `assets/js/pages/sector-flow-core.mjs` | Pure logic: snapshot validation, stale-state, heat tiers, rankings, regime label, map geometry. No DOM, no fetch — node-tested. |
| `assets/js/pages/sector-flow-render.mjs` | DOM/SVG builders. No fetch, no auth — drivable with fixtures. |
| `assets/js/pages/sector-flow-app.js` | Wiring: auth gate, Supabase reads, 60s visibility-aware polling, timeframe switching with a request-sequence guard + AbortController. |

These files belong to `sector-flow.html` only. Do not import them from other
pages (the dashboard preview card deliberately re-implements its tiny logic
inline for this reason).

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
node scripts/test-sector-flow.mjs   # 89 assertions: core logic + gate checks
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

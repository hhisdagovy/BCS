-- ---------------------------------------------------------------------------
-- Sector Rotation Flow: daily rollup views for the Rotation Atlas.
--
-- Why: sector_flow_snapshots grows by roughly 3,400 rows per trading day and
-- sector_flow_edges by roughly 1,400 (four timeframes x eleven ETFs, every
-- five minutes). Capture-level reads are fine for windows up to about two
-- weeks; anything longer must read a rollup instead of pulling every capture
-- into the browser.
--
-- Both views are declared security_invoker so the caller's RLS applies. The
-- base tables allow select to authenticated only, so these views inherit that
-- exactly: members read, anonymous visitors get nothing, and no role can write
-- through a view because no insert/update/delete policies exist.
--
-- Apply manually after review: supabase db push  (never run automatically)
-- ---------------------------------------------------------------------------

-- Per sector, per trading day, per timeframe: the day's heat envelope.
-- open_heat/close_heat are the first and last captures of that day, so a
-- multi-week tape can be drawn from one row per sector per day.
create or replace view public.sector_flow_daily
with (security_invoker = true) as
select
  market_date,
  timeframe,
  etf,
  sector_name,
  count(*)::int                                                as captures,
  min(captured_at)                                             as first_capture_at,
  max(captured_at)                                             as last_capture_at,
  round(avg(heat_score))::int                                  as avg_heat,
  min(heat_score)                                              as min_heat,
  max(heat_score)                                              as max_heat,
  (array_agg(heat_score order by captured_at))[1]              as open_heat,
  (array_agg(heat_score order by captured_at desc))[1]         as close_heat,
  round(avg(confidence)::numeric, 4)::double precision         as avg_confidence,
  round(avg(relative_return_pct)::numeric, 4)::double precision as avg_relative_return_pct,
  (array_agg(relative_return_pct order by captured_at desc))[1] as close_relative_return_pct,
  count(*) filter (where data_status <> 'ok')::int              as degraded_captures,
  max(methodology_version)                                     as methodology_version
from public.sector_flow_snapshots
group by market_date, timeframe, etf, sector_name;

-- Per rotation pair, per trading day, per timeframe: how persistent the
-- relationship was. captures is the count of captures in which the engine
-- drew that pair at all, which is the honest measure of persistence; strength
-- is averaged only over the captures where the pair appeared.
create or replace view public.sector_flow_edge_daily
with (security_invoker = true) as
select
  market_date,
  timeframe,
  source_sector,
  source_etf,
  destination_sector,
  destination_etf,
  count(*)::int                                        as captures,
  round(avg(rotation_strength))::int                   as avg_strength,
  max(rotation_strength)                               as max_strength,
  round(avg(confidence)::numeric, 4)::double precision as avg_confidence,
  min(captured_at)                                     as first_capture_at,
  max(captured_at)                                     as last_capture_at,
  max(methodology_version)                             as methodology_version
from public.sector_flow_edges
group by market_date, timeframe, source_sector, source_etf, destination_sector, destination_etf;

grant select on public.sector_flow_daily to authenticated;
grant select on public.sector_flow_edge_daily to authenticated;
revoke all on public.sector_flow_daily from anon;
revoke all on public.sector_flow_edge_daily from anon;

comment on view public.sector_flow_daily is
  'Sector Rotation Flow: per-day heat envelope per sector/timeframe. Model-generated estimates, not observed capital transfers. security_invoker: inherits base-table RLS.';
comment on view public.sector_flow_edge_daily is
  'Sector Rotation Flow: per-day rotation-pair persistence per timeframe. captures = number of captures the pair appeared in. Model-generated estimates, not observed capital transfers. security_invoker: inherits base-table RLS.';

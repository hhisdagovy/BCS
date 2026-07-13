-- ---------------------------------------------------------------------------
-- Sector Rotation Flow: model-generated sector snapshots + rotation edges.
--
-- Rows are written exclusively by the sector_flow engine (bluechip-signals
-- repo) using the service role, which bypasses RLS. Browser access is
-- read-only for authenticated users (same pattern as bcs_signals); paid
-- membership is enforced at the page gate via member-onboarding fetch_state.
-- Anonymous users have no read access. No browser write policies exist, so
-- authenticated users cannot insert, update, or delete.
--
-- Apply manually after review: supabase db push  (never run automatically)
-- ---------------------------------------------------------------------------

create table if not exists public.sector_flow_snapshots (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null,
  market_date date not null,
  timeframe text not null check (timeframe in ('5m', '30m', '1h', 'session')),
  sector_name text not null,
  etf text not null,
  price double precision,
  sector_return_pct double precision,
  spy_return_pct double precision,
  relative_return_pct double precision,
  volume_ratio double precision,
  directional_pressure double precision,
  raw_score double precision,
  heat_score integer not null check (heat_score between -100 and 100),
  confidence double precision not null check (confidence >= 0 and confidence <= 1),
  data_source text not null default 'yfinance',
  data_status text not null default 'ok',
  methodology_version text not null default 'sector_rotation_v1',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint sector_flow_snapshots_capture_unique unique (captured_at, timeframe, etf)
);

-- Latest-snapshot + timeframe lookups (order by captured_at desc within a timeframe)
create index if not exists sector_flow_snapshots_tf_captured_idx
  on public.sector_flow_snapshots (timeframe, captured_at desc);

-- Historical lookup by ETF
create index if not exists sector_flow_snapshots_etf_captured_idx
  on public.sector_flow_snapshots (etf, captured_at desc);

-- Historical lookup by market date
create index if not exists sector_flow_snapshots_market_date_idx
  on public.sector_flow_snapshots (market_date, timeframe);

create table if not exists public.sector_flow_edges (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null,
  market_date date not null,
  timeframe text not null check (timeframe in ('5m', '30m', '1h', 'session')),
  source_sector text not null,
  source_etf text not null,
  destination_sector text not null,
  destination_etf text not null,
  rotation_strength integer not null check (rotation_strength between 0 and 100),
  confidence double precision not null check (confidence >= 0 and confidence <= 1),
  methodology_version text not null default 'sector_rotation_v1',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint sector_flow_edges_capture_unique unique (captured_at, timeframe, source_etf, destination_etf)
);

create index if not exists sector_flow_edges_tf_captured_idx
  on public.sector_flow_edges (timeframe, captured_at desc);

create index if not exists sector_flow_edges_market_date_idx
  on public.sector_flow_edges (market_date, timeframe);

alter table public.sector_flow_snapshots enable row level security;
alter table public.sector_flow_edges enable row level security;

drop policy if exists "sector_flow_snapshots_select_authenticated" on public.sector_flow_snapshots;
create policy "sector_flow_snapshots_select_authenticated"
  on public.sector_flow_snapshots for select
  to authenticated
  using (true);

drop policy if exists "sector_flow_edges_select_authenticated" on public.sector_flow_edges;
create policy "sector_flow_edges_select_authenticated"
  on public.sector_flow_edges for select
  to authenticated
  using (true);

comment on table public.sector_flow_snapshots is
  'Sector Rotation Flow: per-sector heat snapshots (sector_rotation_v1). Model-generated estimates; service-role writes only.';
comment on table public.sector_flow_edges is
  'Sector Rotation Flow: inferred rotation relationships between sectors. Model-generated estimates; service-role writes only.';

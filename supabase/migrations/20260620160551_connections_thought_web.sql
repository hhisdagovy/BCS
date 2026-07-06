-- Connections: Daily Thought Web data model.
--
-- Shared staff workspace for pasted daily briefings, canonical graph entities,
-- relationship evidence, and one persisted graph snapshot per day.
--
-- Browser access is authenticated staff-only through public.bcs_is_staff_user().
-- The service role retains full access for future server-side ingestion.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run. Apply with `supabase db push` after
-- resolving the repository's existing migration-history drift.

-- ─────────────────────────────────────────────────────────────────────────────
-- Briefings
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.briefings (
  id             uuid primary key default gen_random_uuid(),
  briefing_date  date not null default current_date,
  title          text not null default 'Daily briefing',
  raw_text       text not null,
  source_type    text not null default 'pasted',
  created_at     timestamptz not null default now(),
  constraint briefings_title_not_blank_ck
    check (char_length(trim(title)) between 1 and 240),
  constraint briefings_raw_text_not_blank_ck
    check (char_length(trim(raw_text)) > 0),
  constraint briefings_source_type_not_blank_ck
    check (char_length(trim(source_type)) between 1 and 64)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Canonical graph nodes
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.nodes (
  id             uuid primary key default gen_random_uuid(),
  canonical_key  text not null,
  label          text not null,
  node_type      text not null,
  topic          text not null,
  sentiment      text not null default 'neutral',
  importance     smallint not null default 3,
  summary        text not null default '',
  first_seen     date not null default current_date,
  last_seen      date not null default current_date,
  mention_count  integer not null default 1,
  ticker         text,
  asset_symbol   text,
  source_system  text,
  source_id      text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint nodes_canonical_key_unique unique (canonical_key),
  constraint nodes_canonical_key_format_ck check (
    canonical_key ~
      '^(asset|company|country|concept|event|sector|macro|person|team|league|strategy):[a-z0-9_]+$'
  ),
  constraint nodes_label_not_blank_ck
    check (char_length(trim(label)) between 1 and 240),
  constraint nodes_node_type_ck check (
    node_type in (
      'asset', 'company', 'country', 'concept', 'event', 'sector',
      'macro', 'person', 'team', 'league', 'strategy'
    )
  ),
  constraint nodes_topic_not_blank_ck
    check (char_length(trim(topic)) between 1 and 64),
  constraint nodes_sentiment_ck check (
    sentiment in ('bullish', 'bearish', 'positive', 'negative', 'neutral', 'mixed')
  ),
  constraint nodes_importance_ck check (importance between 1 and 5),
  constraint nodes_seen_order_ck check (last_seen >= first_seen),
  constraint nodes_mention_count_ck check (mention_count >= 1)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Canonical graph edges
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.edges (
  id                 uuid primary key default gen_random_uuid(),
  source_node_id     uuid not null references public.nodes(id) on delete cascade,
  target_node_id     uuid not null references public.nodes(id) on delete cascade,
  relationship_type  text not null,
  direction          text not null default 'directed',
  strength           smallint not null default 1,
  confidence         numeric(4, 3) not null default 0.500,
  time_horizon       text not null default 'unknown',
  sentiment          text not null default 'neutral',
  summary            text not null default '',
  related_signal_id  text,
  related_alert_id   text,
  related_strategy   text,
  trade_direction    text,
  first_seen         date not null default current_date,
  last_seen          date not null default current_date,
  mention_count      integer not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint edges_distinct_nodes_ck check (source_node_id <> target_node_id),
  constraint edges_relationship_type_format_ck
    check (relationship_type ~ '^[a-z][a-z0-9_]*$'),
  constraint edges_direction_ck
    check (direction in ('directed', 'undirected', 'bidirectional')),
  constraint edges_strength_ck check (strength between 1 and 5),
  constraint edges_confidence_ck check (confidence between 0 and 1),
  constraint edges_time_horizon_ck check (
    time_horizon in ('immediate', 'short_term', 'medium_term', 'long_term', 'unknown')
  ),
  constraint edges_sentiment_ck check (
    sentiment in ('bullish', 'bearish', 'positive', 'negative', 'neutral', 'mixed')
  ),
  constraint edges_seen_order_ck check (last_seen >= first_seen),
  constraint edges_mention_count_ck check (mention_count >= 1)
);

-- One canonical relationship per ordered node pair, type, and direction.
create unique index if not exists edges_merge_key_idx
  on public.edges (
    source_node_id,
    target_node_id,
    relationship_type,
    direction
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- Daily graph snapshots
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.daily_snapshots (
  id             uuid primary key default gen_random_uuid(),
  snapshot_date  date not null,
  briefing_id    uuid not null references public.briefings(id) on delete cascade,
  graph_json     jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,
  top_themes     jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  constraint daily_snapshots_snapshot_date_unique unique (snapshot_date),
  constraint daily_snapshots_graph_json_object_ck
    check (jsonb_typeof(graph_json) = 'object'),
  constraint daily_snapshots_top_themes_array_ck
    check (jsonb_typeof(top_themes) = 'array')
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Briefing evidence
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.node_mentions (
  id            uuid primary key default gen_random_uuid(),
  briefing_id   uuid not null references public.briefings(id) on delete cascade,
  node_id       uuid not null references public.nodes(id) on delete cascade,
  mention_text  text not null,
  importance    smallint not null default 3,
  created_at    timestamptz not null default now(),
  constraint node_mentions_text_not_blank_ck
    check (char_length(trim(mention_text)) > 0),
  constraint node_mentions_importance_ck check (importance between 1 and 5)
);

create table if not exists public.edge_mentions (
  id             uuid primary key default gen_random_uuid(),
  briefing_id    uuid not null references public.briefings(id) on delete cascade,
  edge_id        uuid not null references public.edges(id) on delete cascade,
  evidence_text  text not null,
  created_at     timestamptz not null default now(),
  constraint edge_mentions_text_not_blank_ck
    check (char_length(trim(evidence_text)) > 0)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Required lookup and timeline indexes
-- ─────────────────────────────────────────────────────────────────────────────
create index if not exists briefings_briefing_date_idx
  on public.briefings (briefing_date desc);

create index if not exists nodes_topic_idx
  on public.nodes (topic);

create index if not exists nodes_node_type_idx
  on public.nodes (node_type);

create index if not exists nodes_ticker_idx
  on public.nodes (ticker)
  where ticker is not null;

create index if not exists nodes_asset_symbol_idx
  on public.nodes (asset_symbol)
  where asset_symbol is not null;

create index if not exists nodes_source_system_idx
  on public.nodes (source_system)
  where source_system is not null;

create index if not exists nodes_last_seen_idx
  on public.nodes (last_seen desc);

create index if not exists edges_relationship_type_idx
  on public.edges (relationship_type);

create index if not exists edges_last_seen_idx
  on public.edges (last_seen desc);

create index if not exists daily_snapshots_snapshot_date_idx
  on public.daily_snapshots (snapshot_date desc);

create index if not exists node_mentions_briefing_node_idx
  on public.node_mentions (briefing_id, node_id);

create index if not exists edge_mentions_briefing_edge_idx
  on public.edge_mentions (briefing_id, edge_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at maintenance for mergeable entities
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.thought_web_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_thought_web_nodes_updated_at on public.nodes;
create trigger set_thought_web_nodes_updated_at
before update on public.nodes
for each row
execute function public.thought_web_touch_updated_at();

drop trigger if exists set_thought_web_edges_updated_at on public.edges;
create trigger set_thought_web_edges_updated_at
before update on public.edges
for each row
execute function public.thought_web_touch_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- Data API grants and staff-only RLS
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.briefings      enable row level security;
alter table public.nodes          enable row level security;
alter table public.edges          enable row level security;
alter table public.daily_snapshots enable row level security;
alter table public.node_mentions  enable row level security;
alter table public.edge_mentions  enable row level security;

revoke all on table public.briefings from public, anon;
revoke all on table public.nodes from public, anon;
revoke all on table public.edges from public, anon;
revoke all on table public.daily_snapshots from public, anon;
revoke all on table public.node_mentions from public, anon;
revoke all on table public.edge_mentions from public, anon;

grant select, insert, update, delete on table public.briefings
  to authenticated, service_role;
grant select, insert, update, delete on table public.nodes
  to authenticated, service_role;
grant select, insert, update, delete on table public.edges
  to authenticated, service_role;
grant select, insert, update, delete on table public.daily_snapshots
  to authenticated, service_role;
grant select, insert, update, delete on table public.node_mentions
  to authenticated, service_role;
grant select, insert, update, delete on table public.edge_mentions
  to authenticated, service_role;

drop policy if exists thought_web_briefings_staff_all on public.briefings;
create policy thought_web_briefings_staff_all
  on public.briefings
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

drop policy if exists thought_web_nodes_staff_all on public.nodes;
create policy thought_web_nodes_staff_all
  on public.nodes
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

drop policy if exists thought_web_edges_staff_all on public.edges;
create policy thought_web_edges_staff_all
  on public.edges
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

drop policy if exists thought_web_daily_snapshots_staff_all
  on public.daily_snapshots;
create policy thought_web_daily_snapshots_staff_all
  on public.daily_snapshots
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

drop policy if exists thought_web_node_mentions_staff_all
  on public.node_mentions;
create policy thought_web_node_mentions_staff_all
  on public.node_mentions
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

drop policy if exists thought_web_edge_mentions_staff_all
  on public.edge_mentions;
create policy thought_web_edge_mentions_staff_all
  on public.edge_mentions
  for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

comment on table public.briefings is
  'Pasted Daily Thought Web briefing source documents.';
comment on table public.nodes is
  'Canonical deduplicated entities and concepts used by the Daily Thought Web.';
comment on table public.edges is
  'Canonical deduplicated directed or undirected relationships between thought-web nodes.';
comment on table public.daily_snapshots is
  'One persisted Daily Thought Web graph and top-theme snapshot per calendar date.';
comment on table public.node_mentions is
  'Evidence linking a briefing passage to a canonical thought-web node.';
comment on table public.edge_mentions is
  'Evidence linking a briefing passage to a canonical thought-web edge.';

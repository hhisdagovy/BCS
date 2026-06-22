-- Think Bank: persistent knowledge graph (Supabase source of truth)
-- Local .claude/think-bank.json is a cache; Supabase is the write target.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push  (or Supabase MCP apply_migration)

-- ─────────────────────────────────────────────────────────────────────────────
-- Categories
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.think_bank_categories (
  id     text primary key,
  name   text not null,
  color  text not null default '#b3a17d'
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Nodes
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.think_bank_nodes (
  id          text primary key,
  name        text not null,
  category    text not null references public.think_bank_categories(id),
  tier        integer not null default 3 check (tier between 1 and 3),
  source      text,
  learned     text,
  context     text,
  tags        text[] not null default '{}',
  confidence  text not null default 'high',
  created     text,
  updated     text,
  pos_x       numeric,
  pos_y       numeric,
  pos_z       numeric,
  inserted_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Edges
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.think_bank_edges (
  id        serial primary key,
  from_node text not null references public.think_bank_nodes(id) on delete cascade,
  to_node   text not null references public.think_bank_nodes(id) on delete cascade,
  rel       text not null,
  constraint think_bank_edges_uniq unique (from_node, to_node, rel)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS (staff-only read + write; service role bypasses)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.think_bank_categories enable row level security;
alter table public.think_bank_nodes       enable row level security;
alter table public.think_bank_edges       enable row level security;

create policy "Staff read think_bank_categories"
  on public.think_bank_categories for select
  using (public.bcs_is_staff_user());

create policy "Staff write think_bank_categories"
  on public.think_bank_categories for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

create policy "Staff read think_bank_nodes"
  on public.think_bank_nodes for select
  using (public.bcs_is_staff_user());

create policy "Staff write think_bank_nodes"
  on public.think_bank_nodes for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

create policy "Staff read think_bank_edges"
  on public.think_bank_edges for select
  using (public.bcs_is_staff_user());

create policy "Staff write think_bank_edges"
  on public.think_bank_edges for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

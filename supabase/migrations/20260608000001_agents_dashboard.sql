-- Agents command center (agents.bluechipsignals.online) data layer.
--
-- Three tables, all staff-gated for read via public.bcs_is_staff_user():
--   agent_registry      : the roster of agents shown on the dashboard
--   platform_snapshots  : point-in-time platform health (hygiene score + findings)
--   agent_runs          : activity log of scheduled/agent runs
--
-- Writes are performed by the service role only (the hygiene pipeline via the
-- platform-snapshot edge function). No insert/update/delete policies are granted
-- to authenticated users — the service role bypasses RLS. Seed data for the
-- registry is inserted at the bottom of this migration.
--
-- MANUAL REVIEW REQUIRED — do not auto-run. Apply with `supabase db push`.

-- ─────────────────────────────────────────────────────────────────────────────
-- agent_registry
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_registry (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  role        text not null default '',
  description text not null default '',
  icon        text not null default 'fa-robot',     -- Font Awesome class
  accent      text not null default '#b3a17d',       -- per-agent accent hex
  category    text not null default 'Utility',       -- Pipeline | Builder | Quality | Utility
  tools       text[] not null default '{}',
  sort_order  int not null default 100,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint agent_registry_slug_len check (char_length(trim(slug)) between 1 and 64),
  constraint agent_registry_category_ck check (category in ('Pipeline','Builder','Quality','Utility'))
);

create index if not exists agent_registry_sort_idx
  on public.agent_registry (sort_order asc, name asc);

-- ─────────────────────────────────────────────────────────────────────────────
-- platform_snapshots
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.platform_snapshots (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  hygiene_score   int not null default 100,
  grade           text not null default 'A',
  critical_open   int not null default 0,
  high_open       int not null default 0,
  medium_open     int not null default 0,
  fixed_total     int not null default 0,
  sections_scanned text[] not null default '{}',
  sections_clean   text[] not null default '{}',
  cycle_position  int not null default 0,
  cycle_total     int not null default 12,
  open_findings   jsonb not null default '[]'::jsonb,   -- [{id,severity,file,summary}]
  recently_fixed  jsonb not null default '[]'::jsonb,   -- [{id,summary,date}]
  pr_url          text not null default '',
  source          text not null default 'hygiene-pipeline',
  raw             jsonb not null default '{}'::jsonb,
  constraint platform_snapshots_score_ck check (hygiene_score between 0 and 100)
);

create index if not exists platform_snapshots_created_idx
  on public.platform_snapshots (created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- agent_runs (activity log)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_runs (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  agent_slug   text not null default '',
  run_type     text not null default 'scan',     -- scan | fix | build | review
  status       text not null default 'success',  -- success | failed | flagged
  summary      text not null default '',
  report_path  text not null default '',
  pr_url       text not null default '',
  critical     int not null default 0,
  high         int not null default 0,
  medium       int not null default 0,
  fixed        int not null default 0
);

create index if not exists agent_runs_created_idx
  on public.agent_runs (created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS — staff read-only; service role writes (bypasses RLS)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.agent_registry     enable row level security;
alter table public.platform_snapshots enable row level security;
alter table public.agent_runs         enable row level security;

drop policy if exists agent_registry_staff_select on public.agent_registry;
create policy agent_registry_staff_select
  on public.agent_registry
  for select
  to authenticated
  using (public.bcs_is_staff_user());

drop policy if exists platform_snapshots_staff_select on public.platform_snapshots;
create policy platform_snapshots_staff_select
  on public.platform_snapshots
  for select
  to authenticated
  using (public.bcs_is_staff_user());

drop policy if exists agent_runs_staff_select on public.agent_runs;
create policy agent_runs_staff_select
  on public.agent_runs
  for select
  to authenticated
  using (public.bcs_is_staff_user());

grant select on public.agent_registry     to authenticated;
grant select on public.platform_snapshots to authenticated;
grant select on public.agent_runs         to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at touch for agent_registry
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.agents_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_agent_registry_updated_at on public.agent_registry;
create trigger set_agent_registry_updated_at
before update on public.agent_registry
for each row
execute function public.agents_touch_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- Seed the roster (idempotent upsert by slug)
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.agent_registry (slug, name, role, description, icon, accent, category, tools, sort_order)
values
  ('orchestrator',    'Orchestrator',     'Ships features end-to-end',
   'Runs a full feature from idea to commit-ready. Delegates to researcher, spec-writer, builders, validator and reviewer in sequence.',
   'fa-sitemap',        '#b3a17d', 'Pipeline', array['Task','Read','Write','Bash'], 10),

  ('researcher',      'Researcher',       'Maps context before any change',
   'Reads MEMORY.md and the codebase, finds existing patterns, and produces a context report so the other agents never duplicate code or break conventions.',
   'fa-magnifying-glass','#6ea8fe', 'Pipeline', array['Read','Glob','Grep','LS','Bash'], 20),

  ('spec-writer',     'Spec Writer',      'Turns intent into a precise spec',
   'Converts the task and researcher output into an unambiguous implementation spec the builder agents can execute without guessing.',
   'fa-file-pen',       '#9b8cff', 'Pipeline', array['Read','Write'], 30),

  ('frontend-builder','Frontend Builder', 'Builds the site UI',
   'Builds and modifies HTML pages, sections, CSS and JavaScript for the Blue Chip Signals website.',
   'fa-paintbrush',     '#f0a868', 'Builder',  array['Read','Write','Edit','MultiEdit','Bash','Glob','Grep'], 40),

  ('backend-builder', 'Backend Builder',  'Flask API + Python logic',
   'Adds or modifies Flask API endpoints in backend/main_flask.py and other Python logic. Invoked only when the spec requires backend changes.',
   'fa-server',         '#5cc8a5', 'Builder',  array['Read','Write','Edit','Bash','Grep'], 50),

  ('database-agent',  'Database Agent',   'Migrations + edge scaffolding',
   'Writes Supabase SQL migration files and Edge Function scaffolding. Never runs migrations or deploys functions — that stays manual.',
   'fa-database',       '#56b6c2', 'Builder',  array['Read','Write','Bash','Grep','Glob'], 60),

  ('validator',       'Validator',        'Checks work against the spec',
   'Checks built files against the spec acceptance criteria, CLAUDE.md rules and BCS quality standards. Produces a pass/fail report.',
   'fa-circle-check',   '#7bc96f', 'Quality',  array['Read','Bash','Glob','Grep'], 70),

  ('reviewer',        'Reviewer',         'Final go/no-go before commit',
   'Reviews all changes holistically, checks for regressions and security issues, prepares the PR description and issues a go/no-go.',
   'fa-clipboard-check','#e06c9f', 'Quality',  array['Read','Bash','Glob','Grep'], 80),

  ('fix-orchestrator','Fix Orchestrator', 'Executes hygiene fixes',
   'Reads a hygiene report and executes fixes for CRITICAL and HIGH issues, routing each to the right builder, validating, committing and opening a PR.',
   'fa-screwdriver-wrench','#d19a66','Pipeline', array['Task','Read','Write','Edit','Bash','Grep','Glob'], 90),

  ('codehygiene',     'Code Hygiene',     'Scans for issues + rule breaks',
   'Scans a section of the codebase for security holes, dead code, significant duplication and broken CLAUDE.md rules. Writes findings to a report. Never modifies files.',
   'fa-broom',          '#b3a17d', 'Quality',  array['Read','Write','Bash','Grep','Glob'], 100),

  ('debug',           'Debug',            'Fast fix for broken things',
   'Goes straight to diagnosis and minimal fix when something is broken in prod or dev. Skips research and spec for speed.',
   'fa-bug',            '#ff6b6b', 'Builder',  array['Read','Write','Edit','Bash','Grep','Glob'], 110)
on conflict (slug) do update set
  name        = excluded.name,
  role        = excluded.role,
  description = excluded.description,
  icon        = excluded.icon,
  accent      = excluded.accent,
  category    = excluded.category,
  tools       = excluded.tools,
  sort_order  = excluded.sort_order,
  updated_at  = now();

comment on table public.agent_registry is 'Roster of BCS agents shown on agents.bluechipsignals.online. Staff read-only; seeded via migration.';
comment on table public.platform_snapshots is 'Point-in-time platform health (hygiene score + open/fixed findings). Written by the hygiene pipeline via the platform-snapshot edge function.';
comment on table public.agent_runs is 'Activity log of scheduled/agent runs shown on the agents dashboard.';

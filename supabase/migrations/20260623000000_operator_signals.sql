-- Operator Model: canonical cross-surface store for the user's tendencies.
-- Local .claude/think-bank.json (category=operator) + operator-profile.md are the
-- git mirror; THIS table is the source of truth that every surface (Claude Code,
-- Claude chat, cowork, Codex) reads from and writes to via the operator-model
-- Edge Function. That is how learning compounds across surfaces, not just in this repo.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push  (or Supabase MCP apply_migration)

create table if not exists public.operator_signals (
  id           text primary key,                 -- e.g. operator-reach-on-first-pass
  tendency     text not null,                     -- the one-line learned statement
  evidence     text,                              -- where it came from
  status       text not null default 'hypothesis' -- prediction lifecycle
                 check (status in ('hypothesis', 'confirmed', 'rule')),
  confidence   text not null default 'medium'
                 check (confidence in ('low', 'medium', 'high')),
  tier         integer not null default 3 check (tier between 1 and 3),
  hit_count    integer not null default 0,        -- times the prediction held
  refute_count integer not null default 0,        -- times the user corrected it
  surfaces     text[] not null default '{}',      -- surfaces that observed it
  tags         text[] not null default '{}',
  created      text,
  updated      text,
  last_tested  text,
  inserted_at  timestamptz not null default now()
);

create index if not exists operator_signals_status_idx on public.operator_signals (status);
create index if not exists operator_signals_tier_idx   on public.operator_signals (tier);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS — staff-only direct table access (service role bypasses; the Edge Function
-- uses the service role and gates external callers with its own bearer key).
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_signals enable row level security;

create policy "Staff read operator_signals"
  on public.operator_signals for select
  using (public.bcs_is_staff_user());

create policy "Staff write operator_signals"
  on public.operator_signals for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- Atomic logging: upsert a signal and, when a prediction outcome is reported,
-- increment hit/refute counters and graduate status. Called by the Edge Function.
create or replace function public.operator_log_signal(
  p_id         text,
  p_tendency   text,
  p_evidence   text default null,
  p_surface    text default 'unknown',
  p_outcome    text default null,        -- 'hit' | 'refute' | null (just observed)
  p_confidence text default 'medium',
  p_tags       text[] default '{}'
) returns public.operator_signals
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.operator_signals;
begin
  insert into public.operator_signals as s
    (id, tendency, evidence, confidence, tags, surfaces, created, updated, last_tested,
     hit_count, refute_count)
  values
    (p_id, p_tendency, p_evidence, coalesce(p_confidence, 'medium'), coalesce(p_tags, '{}'),
     array[p_surface], to_char(now(), 'YYYY-MM-DD'), to_char(now(), 'YYYY-MM-DD'),
     case when p_outcome is null then null else to_char(now(), 'YYYY-MM-DD') end,
     case when p_outcome = 'hit' then 1 else 0 end,
     case when p_outcome = 'refute' then 1 else 0 end)
  on conflict (id) do update set
    tendency     = excluded.tendency,
    evidence     = coalesce(excluded.evidence, s.evidence),
    confidence   = excluded.confidence,
    tags         = case when array_length(excluded.tags, 1) is null then s.tags else excluded.tags end,
    surfaces     = (select array(select distinct unnest(s.surfaces || excluded.surfaces))),
    updated      = to_char(now(), 'YYYY-MM-DD'),
    last_tested  = case when p_outcome is null then s.last_tested else to_char(now(), 'YYYY-MM-DD') end,
    hit_count    = s.hit_count + case when p_outcome = 'hit' then 1 else 0 end,
    refute_count = s.refute_count + case when p_outcome = 'refute' then 1 else 0 end,
    -- graduate hypothesis -> confirmed -> rule on repeated hits; never auto-demote on refute
    -- (a refute is recorded but status changes stay a curated /operator-review decision)
    status = case
               when s.status = 'hypothesis' and (s.hit_count + case when p_outcome='hit' then 1 else 0 end) >= 2 then 'confirmed'
               else s.status
             end
  returning * into result;
  return result;
end;
$$;

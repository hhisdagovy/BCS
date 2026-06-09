-- Agents command center — interactivity layer.
--
-- Adds three tables that turn the dashboard from read-only into a control plane:
--   agent_run_requests : a queue of work the staff requests from the browser.
--                        A LOCAL runner (bcs-agent-runner scheduled task) polls
--                        this, executes the job, and writes results back.
--   finding_states     : per-finding workflow state (open/in_progress/resolved/
--                        wont_fix/snoozed) so the hygiene report becomes a backlog.
--   hygiene_reports    : full report bodies for the in-dashboard report viewer.
--
-- Reads are staff-gated via public.bcs_is_staff_user(). Staff may insert/update
-- the queue and finding states; the service role (local runner / pipeline)
-- bypasses RLS for status/result writes.
--
-- MANUAL REVIEW REQUIRED — do not auto-run. Apply with `supabase db push`
-- (or via MCP apply_migration given the existing history drift).

-- ─────────────────────────────────────────────────────────────────────────────
-- agent_run_requests — the work queue
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_run_requests (
  id              uuid primary key default gen_random_uuid(),
  requested_by    uuid references public.profiles(id) on delete set null,
  agent_slug      text not null,
  action          text not null default 'scan',     -- scan | fix | build | review | custom
  target          text not null default '',         -- e.g. a section key like 'css'
  params          jsonb not null default '{}'::jsonb,
  status          text not null default 'queued',   -- queued | running | done | failed | cancelled
  result_summary  text not null default '',
  report_path     text not null default '',
  pr_url          text not null default '',
  error           text not null default '',
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  finished_at     timestamptz,
  updated_at      timestamptz not null default now(),
  constraint agent_run_requests_action_ck check (action in ('scan','fix','build','review','custom')),
  constraint agent_run_requests_status_ck check (status in ('queued','running','done','failed','cancelled')),
  constraint agent_run_requests_slug_len check (char_length(trim(agent_slug)) between 1 and 64)
);

create index if not exists agent_run_requests_status_idx  on public.agent_run_requests (status, created_at desc);
create index if not exists agent_run_requests_created_idx on public.agent_run_requests (created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- finding_states — backlog workflow per finding
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.finding_states (
  id            uuid primary key default gen_random_uuid(),
  finding_key   text not null unique,                 -- e.g. 'MEDIUM-001'
  status        text not null default 'open',         -- open | in_progress | resolved | wont_fix | snoozed
  note          text not null default '',
  snooze_until  timestamptz,
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz not null default now(),
  constraint finding_states_status_ck check (status in ('open','in_progress','resolved','wont_fix','snoozed')),
  constraint finding_states_key_len check (char_length(trim(finding_key)) between 1 and 120)
);

create index if not exists finding_states_status_idx on public.finding_states (status);

-- ─────────────────────────────────────────────────────────────────────────────
-- hygiene_reports — full report bodies for the in-dashboard viewer
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.hygiene_reports (
  id            uuid primary key default gen_random_uuid(),
  report_date   date not null default current_date,
  section       text not null default '',
  critical      int not null default 0,
  high          int not null default 0,
  medium        int not null default 0,
  body_markdown text not null default '',
  created_at    timestamptz not null default now()
);

create index if not exists hygiene_reports_created_idx on public.hygiene_reports (created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at touch (reuse the helper from the dashboard migration)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.agents_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_agent_run_requests_updated_at on public.agent_run_requests;
create trigger set_agent_run_requests_updated_at
before update on public.agent_run_requests
for each row execute function public.agents_touch_updated_at();

drop trigger if exists set_finding_states_updated_at on public.finding_states;
create trigger set_finding_states_updated_at
before update on public.finding_states
for each row execute function public.agents_touch_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.agent_run_requests enable row level security;
alter table public.finding_states     enable row level security;
alter table public.hygiene_reports    enable row level security;

-- agent_run_requests: staff can see all, enqueue their own, and update (e.g. cancel)
drop policy if exists arr_staff_select on public.agent_run_requests;
create policy arr_staff_select on public.agent_run_requests
  for select to authenticated using (public.bcs_is_staff_user());

drop policy if exists arr_staff_insert on public.agent_run_requests;
create policy arr_staff_insert on public.agent_run_requests
  for insert to authenticated
  with check (public.bcs_is_staff_user() and requested_by = auth.uid());

drop policy if exists arr_staff_update on public.agent_run_requests;
create policy arr_staff_update on public.agent_run_requests
  for update to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- finding_states: staff full read/write (internal tool)
drop policy if exists fs_staff_select on public.finding_states;
create policy fs_staff_select on public.finding_states
  for select to authenticated using (public.bcs_is_staff_user());

drop policy if exists fs_staff_insert on public.finding_states;
create policy fs_staff_insert on public.finding_states
  for insert to authenticated with check (public.bcs_is_staff_user());

drop policy if exists fs_staff_update on public.finding_states;
create policy fs_staff_update on public.finding_states
  for update to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- hygiene_reports: staff read-only (service role writes the bodies)
drop policy if exists hr_staff_select on public.hygiene_reports;
create policy hr_staff_select on public.hygiene_reports
  for select to authenticated using (public.bcs_is_staff_user());

grant select, insert, update on public.agent_run_requests to authenticated;
grant select, insert, update on public.finding_states     to authenticated;
grant select on public.hygiene_reports to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Realtime — let the dashboard subscribe to queue changes (idempotent)
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agent_run_requests'
  ) then
    alter publication supabase_realtime add table public.agent_run_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'finding_states'
  ) then
    alter publication supabase_realtime add table public.finding_states;
  end if;
end $$;

comment on table public.agent_run_requests is 'Work queue for the agents command center. Staff enqueue from the browser; the local bcs-agent-runner executes and writes results back.';
comment on table public.finding_states is 'Per-finding workflow state so the hygiene report acts as a managed backlog.';
comment on table public.hygiene_reports is 'Full hygiene report bodies for the in-dashboard report viewer.';

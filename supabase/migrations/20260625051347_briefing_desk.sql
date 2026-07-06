-- The Briefing Desk: DB-backed daily market briefings (blog) + email subscribers.
-- Two editions per trading day: 'morning' (9:00 AM ET) and 'postmarket' (4:35 PM ET).
-- Public pages read published rows; staff author/publish via admin.html.
--
-- Supersedes 20260624000000_briefing_desk.sql, which used the bare `briefings`
-- name already owned by the thought-web feature (20260620160551). Tables here are
-- namespaced `briefing_desk` / `briefing_desk_subscribers`. This file matches the
-- migration already applied to the live project (recorded version 20260625051347).
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push  (or Supabase MCP apply_migration)

-- ─────────────────────────────────────────────────────────────────────────────
-- briefing_desk — one row per published (or draft) issue
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.briefing_desk (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  edition       text not null check (edition in ('morning', 'postmarket')),
  issue_no      integer,
  title         text not null,
  dek           text,                                  -- one-line standfirst / excerpt
  body          text,                                  -- staff-authored HTML
  tickers       text[] not null default '{}',
  read_minutes  integer,
  status        text not null default 'draft' check (status in ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists briefing_desk_published_idx
  on public.briefing_desk (published_at desc) where status = 'published';
create index if not exists briefing_desk_edition_idx on public.briefing_desk (edition);

alter table public.briefing_desk enable row level security;

-- Anyone (incl. anon) may read published issues; drafts stay staff-only.
create policy "Public read published briefing_desk"
  on public.briefing_desk for select
  using (status = 'published');

create policy "Staff manage briefing_desk"
  on public.briefing_desk for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- ─────────────────────────────────────────────────────────────────────────────
-- briefing_desk_subscribers — daily-email signups
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.briefing_desk_subscribers (
  id              uuid primary key default gen_random_uuid(),
  email           text not null unique,
  editions        text[] not null default '{morning,postmarket}',
  status          text not null default 'active' check (status in ('active', 'unsubscribed')),
  source          text not null default 'briefings_page',
  confirm_token   uuid not null default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create index if not exists briefing_desk_subscribers_status_idx
  on public.briefing_desk_subscribers (status);

alter table public.briefing_desk_subscribers enable row level security;

-- Public signup: anon/authenticated may INSERT an active subscription only.
-- No public SELECT (prevents email-list enumeration); staff read/manage fully.
create policy "Public subscribe to briefing_desk"
  on public.briefing_desk_subscribers for insert
  to anon, authenticated
  with check (status = 'active' and email is not null);

create policy "Staff manage briefing_desk_subscribers"
  on public.briefing_desk_subscribers for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- ─────────────────────────────────────────────────────────────────────────────
-- keep updated_at fresh on briefing_desk
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.briefing_desk_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists briefing_desk_set_updated_at on public.briefing_desk;
create trigger briefing_desk_set_updated_at
  before update on public.briefing_desk
  for each row execute function public.briefing_desk_touch_updated_at();

-- The Briefing Desk: DB-backed daily market briefings (blog) + email subscribers.
-- Two editions per trading day: 'morning' (9:00 AM ET) and 'postmarket' (4:35 PM ET).
-- Public pages read published rows; staff author/publish via admin.html.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push  (or Supabase MCP apply_migration)

-- ─────────────────────────────────────────────────────────────────────────────
-- briefings — one row per published (or draft) issue
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.briefings (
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

create index if not exists briefings_published_idx
  on public.briefings (published_at desc) where status = 'published';
create index if not exists briefings_edition_idx on public.briefings (edition);

alter table public.briefings enable row level security;

-- Anyone (incl. anon) may read published issues; drafts stay staff-only.
create policy "Public read published briefings"
  on public.briefings for select
  using (status = 'published');

create policy "Staff manage briefings"
  on public.briefings for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- ─────────────────────────────────────────────────────────────────────────────
-- briefing_subscribers — daily-email signups
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.briefing_subscribers (
  id              uuid primary key default gen_random_uuid(),
  email           text not null unique,
  editions        text[] not null default '{morning,postmarket}',
  status          text not null default 'active' check (status in ('active', 'unsubscribed')),
  source          text not null default 'briefings_page',
  confirm_token   uuid not null default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create index if not exists briefing_subscribers_status_idx
  on public.briefing_subscribers (status);

alter table public.briefing_subscribers enable row level security;

-- Public signup: anon/authenticated may INSERT an active subscription only.
-- No public SELECT (prevents email-list enumeration); staff read/manage fully.
create policy "Public subscribe to briefings"
  on public.briefing_subscribers for insert
  to anon, authenticated
  with check (status = 'active' and email is not null);

create policy "Staff manage briefing_subscribers"
  on public.briefing_subscribers for all
  to authenticated
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- ─────────────────────────────────────────────────────────────────────────────
-- keep updated_at fresh on briefings
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.briefings_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists briefings_set_updated_at on public.briefings;
create trigger briefings_set_updated_at
  before update on public.briefings
  for each row execute function public.briefings_touch_updated_at();

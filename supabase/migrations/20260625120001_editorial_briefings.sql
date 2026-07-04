-- editorial_briefings — curated daily briefings for the /briefings hub page.
--
-- Kept intentionally separate from the thought-web `briefings` table
-- (briefing_date + raw_text) which the Connections graph pipeline owns.
-- The ingest endpoint dual-writes: thought-web briefings for the graph,
-- editorial_briefings for the public /briefings page.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push

create table if not exists public.editorial_briefings (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  edition       text not null check (edition in ('morning', 'postmarket')),
  issue_no      integer,
  title         text not null,
  dek           text,
  body          text,
  tickers       text[] not null default '{}',
  read_minutes  integer,
  status        text not null default 'draft' check (status in ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists editorial_briefings_published_idx
  on public.editorial_briefings (published_at desc)
  where status = 'published';

create index if not exists editorial_briefings_edition_idx
  on public.editorial_briefings (edition);

alter table public.editorial_briefings enable row level security;

create policy "Public read published editorial_briefings"
  on public.editorial_briefings for select
  using (status = 'published');

create policy "Staff manage editorial_briefings"
  on public.editorial_briefings for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

create or replace function public.editorial_briefings_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists editorial_briefings_set_updated_at on public.editorial_briefings;
create trigger editorial_briefings_set_updated_at
  before update on public.editorial_briefings
  for each row execute function public.editorial_briefings_touch_updated_at();

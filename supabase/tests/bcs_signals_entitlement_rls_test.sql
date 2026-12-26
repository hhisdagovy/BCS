-- Attacker proof for 20261219000000_bcs_signals_entitlement_rls.sql.
--
-- LOCAL POSTGRES ONLY. This file creates stub auth, tables, and fixtures
-- from nothing, then applies the real migration on top of the old open
-- policies. Never run it against production or staging.
--
--   createdb bcs_rls_test
--   psql -v ON_ERROR_STOP=1 -d bcs_rls_test \
--     -f supabase/tests/bcs_signals_entitlement_rls_test.sql
--
-- Run from the repo root, because the \i below reads the migration by
-- relative path. Any failed expectation raises and stops the run.

\set ON_ERROR_STOP on

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

-- Supabase's auth helpers, stubbed the way PostgREST drives them: the
-- JWT claims arrive in a setting, and nothing else is trusted.
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create table public.bcs_signals (
  id uuid primary key default gen_random_uuid(),
  stock text not null,
  status text default 'Open',
  strike numeric,
  premium numeric
);
create table public.bcs_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text,
  plan text,
  plan_key text,
  entitlement_status text,
  allowed_ticker text,
  allowed_tickers text[]
);
create table public.bcs_site_staff (user_id uuid primary key);
create table public.profiles (id uuid primary key, role text);

-- The staff gate exactly as 20260327120000 defines it.
create or replace function public.bcs_is_staff_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bcs_site_staff s where s.user_id = auth.uid())
  or coalesce((
    select lower(coalesce(p.role::text, '')) in ('admin','staff','owner','super_admin','superadmin')
    from public.profiles p where p.id = auth.uid()
  ), false);
$$;
grant execute on function public.bcs_is_staff_user() to authenticated, anon;

-- The policies as production carried them before this change.
alter table public.bcs_signals enable row level security;
alter table public.bcs_entitlements enable row level security;
create policy "bcs_signals_select_authenticated" on public.bcs_signals
  for select to authenticated using (true);
create policy "bcs_signals_select_closed_anon" on public.bcs_signals
  for select to anon using (status = 'Closed');
create policy "bcs_signals_write_staff" on public.bcs_signals
  for all using (public.bcs_is_staff_user()) with check (public.bcs_is_staff_user());
grant select on public.bcs_signals to anon, authenticated;
grant usage on schema public, auth to anon, authenticated;

-- Fixtures. Live rows across the line: Signum names, live names outside
-- Signum, a shadow name, and a TP1 row, because TP1 is still live money.
insert into public.bcs_signals (stock, status, strike, premium) values
  ('SPY','Open',600,2.10), ('TSLA','Open',410,9.15), ('MSFT','TP1',500,4.00),
  ('AMD','Open',150,3.20), ('CRM','Open',300,5.00), ('NVDA','Open',180,4.40),
  ('AMD','Closed',148,3.00), ('SPY','Closed',598,2.00);

insert into public.bcs_entitlements
  (user_id, email, plan, plan_key, entitlement_status, allowed_ticker, allowed_tickers) values
  -- Vigil, SPY pick, both fields written the way selection writes them.
  ('11111111-1111-1111-1111-111111111111','vigil@example.test','single','single','active','SPY',array['SPY']),
  -- Signum on the pre-swap stored six. The plan must win over the row.
  ('22222222-2222-2222-2222-222222222222','signum@example.test','bundle','bundle','active',null,array['SPY','TSLA','META','AAPL','NVDA','AMZN']),
  -- Signum with an empty stored list, a real production shape.
  ('33333333-3333-3333-3333-333333333333','empty@example.test','bundle','bundle','active',null,'{}'),
  -- Oculus granted by hand.
  ('44444444-4444-4444-4444-444444444444','oculus@example.test','full','full','active',null,'{}'),
  -- Refunded Signum. Telegram already kicked them; now the data does too.
  ('55555555-5555-5555-5555-555555555555','revoked@example.test','bundle','bundle','revoked',null,array['SPY','TSLA','META','AAPL','MSFT','AMZN']),
  -- Pending selection, paid but no pick yet.
  ('66666666-6666-6666-6666-666666666666','pending@example.test','single','single','pending_channel_selection',null,'{}'),
  -- Legacy NVDA Vigil pick.
  ('77777777-7777-7777-7777-777777777777','legacy@example.test','single','single','active','NVDA',array['NVDA']),
  -- A single list that grew, with a stale allowed_ticker beside it.
  ('88888888-8888-8888-8888-888888888888','grown@example.test','single','single','active','SPY',array['AMD','SPY','TSLA']),
  -- Email-linked bundle, null user_id and null plan, as production holds.
  (null,'Linked@Example.test',null,'bundle','active',null,array['SPY','TSLA','META','AAPL','NVDA','AMZN']);
insert into public.bcs_site_staff values ('99999999-9999-9999-9999-999999999999');

\i supabase/migrations/20261219000000_bcs_signals_entitlement_rls.sql

create function pg_temp.live() returns text[] language sql stable as $$
  select coalesce(array_agg(stock order by stock), '{}')
  from public.bcs_signals where status <> 'Closed'
$$;
create function pg_temp.expect(label text, got text[], want text[]) returns void
language plpgsql as $$
begin
  if got is distinct from want then
    raise exception '%: got %, want %', label, got, want;
  end if;
  raise notice 'ok  %  %', label, got;
end $$;
create function pg_temp.as_user(uid text, email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', uid, 'email', email)::text, false)::void
$$;

-- No credentials at all: the public track record, and nothing live.
set role anon;
select pg_temp.expect('anon live', pg_temp.live(), '{}');
select pg_temp.expect('anon closed',
  (select array_agg(stock order by stock) from public.bcs_signals where status='Closed'),
  array['AMD','SPY']);
reset role;

set role authenticated;

select pg_temp.as_user('11111111-1111-1111-1111-111111111111','vigil@example.test');
select pg_temp.expect('vigil SPY live', pg_temp.live(), array['SPY']);
-- Asking directly for another engine changes nothing.
select pg_temp.expect('vigil asks AMD',
  (select coalesce(array_agg(stock),'{}') from public.bcs_signals where stock='AMD' and status<>'Closed'), '{}');
select pg_temp.expect('vigil rpc', public.bcs_my_signal_tickers(), array['SPY']);

select pg_temp.as_user('22222222-2222-2222-2222-222222222222','signum@example.test');
select pg_temp.expect('signum old row live', pg_temp.live(), array['MSFT','SPY','TSLA']);
select pg_temp.expect('signum asks AMD',
  (select coalesce(array_agg(stock),'{}') from public.bcs_signals where stock in ('AMD','CRM','NVDA') and status<>'Closed'), '{}');

select pg_temp.as_user('33333333-3333-3333-3333-333333333333','empty@example.test');
select pg_temp.expect('signum empty list live', pg_temp.live(), array['MSFT','SPY','TSLA']);

select pg_temp.as_user('44444444-4444-4444-4444-444444444444','oculus@example.test');
select pg_temp.expect('oculus live', pg_temp.live(), array['AMD','CRM','MSFT','SPY','TSLA']);

select pg_temp.as_user('55555555-5555-5555-5555-555555555555','revoked@example.test');
select pg_temp.expect('revoked live', pg_temp.live(), '{}');
select pg_temp.expect('revoked rpc', public.bcs_my_signal_tickers(), '{}');

select pg_temp.as_user('66666666-6666-6666-6666-666666666666','pending@example.test');
select pg_temp.expect('pending live', pg_temp.live(), '{}');

select pg_temp.as_user('77777777-7777-7777-7777-777777777777','legacy@example.test');
-- A legacy shadow pick grants no live rows (20261226010000).
select pg_temp.expect('legacy NVDA live', pg_temp.live(), '{}');

select pg_temp.as_user('88888888-8888-8888-8888-888888888888','grown@example.test');
select pg_temp.expect('grown single live', pg_temp.live(), array['AMD']);

-- The email-linked member signs in with a fresh auth id and mixed-case
-- email. They keep Signum, and a stranger cannot borrow the row.
select pg_temp.as_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','linked@example.test');
select pg_temp.expect('email-linked signum live', pg_temp.live(), array['MSFT','SPY','TSLA']);
select pg_temp.as_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','stranger@example.test');
select pg_temp.expect('no entitlement live', pg_temp.live(), '{}');

-- Closed stays the public ledger for everyone signed in, revoked included.
select pg_temp.as_user('55555555-5555-5555-5555-555555555555','revoked@example.test');
select pg_temp.expect('revoked closed ledger',
  (select array_agg(stock order by stock) from public.bcs_signals where status='Closed'),
  array['AMD','SPY']);

select pg_temp.as_user('99999999-9999-9999-9999-999999999999','staff@example.test');
select pg_temp.expect('staff live', pg_temp.live(), array['AMD','CRM','MSFT','NVDA','SPY','TSLA']);

reset role;
select 'all RLS expectations passed' as result;

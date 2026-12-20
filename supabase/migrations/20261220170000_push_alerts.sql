-- Push alerts: a second opt-in channel beside Telegram. December 20th, 2026.
--
-- Telegram stays the signal channel. This gives a member who wants only
-- specific engines on their phone a quieter option, and per-engine
-- choice is the whole point, so the design center is "what may this
-- person receive right now" rather than the push mechanics.
--
-- Three decisions carry the file:
--
--   * The dispatcher can't reuse bcs_my_signal_tickers(). That function
--     reads auth.uid(), so a service-role process with no member token
--     gets an empty list for everyone. Section 3 adds a service-role-only
--     twin that takes a user id and email, email included because member
--     onboarding can leave an entitlement whose user_id is null.
--   * Entitlement alone doesn't keep shadow off a lock screen. Staff get
--     the channel set, NVDA included, and a legacy Vigil NVDA pick still
--     resolves to NVDA. The twin therefore intersects with the live
--     eleven before it answers, and the Python sender intersects again.
--   * Alerts queue through triggers, copied from the MCP webhook pilot
--     (20261208115754) instead of polling. bcs_signals has no updated_at,
--     and trailing-stop writes touch open rows many times in a trade's
--     life, so "the row changed" was never news. Entries queue on a
--     fresh insert, closes queue on the transition into Closed, and
--     TP milestones and stop moves queue nothing in v1.
--
-- Trials: main doesn't have them yet, and the trial branch writes them
-- as plan 'full', status 'active', with access closing on trial_ends_at.
-- The twin reads that column through to_jsonb, so this file works
-- whether the trial migration lands first or this one does, and an
-- expired trial stops receiving push on the date itself even if the
-- expiry cron dies. Conversion has to clear trial_ends_at, which the
-- trial branch's own RLS check already requires.
--
-- Nothing here sends anything. The dispatcher is a separate process
-- behind BCS_PUSH_DISPATCHER_ENABLED, off by default, so running this
-- migration queues outbox rows nobody drains and the freshness window
-- expires them instead of buzzing anyone at flip time.
--
-- Run manually after review, alone, in one transaction. Never auto-run,
-- and migration history stops in July, so a normal db push isn't safe.
-- The rosters copy supabase/functions/_shared/tickers.ts;
-- backend/tests/test_push_backend.py parses both and fails on drift.

begin;

-- Section 1, read-only: the entitlement shapes about to be trusted.
-- Every row should read active, pending_channel_selection, or a blocked
-- status you recognize. Anything else grants no push, which is safe,
-- but it's worth seeing before you run the rest.
select coalesce(nullif(trim(plan), ''), plan_key) as plan,
       entitlement_status,
       (user_id is null) as email_linked,
       count(*) as rows
from public.bcs_entitlements
group by 1, 2, 3
order by 1, 2, 3;

-- Section 2: tables. All four are service-role only, RLS on with no
-- policies at all, the same shape as bcs_mcp_signal_alerts. Endpoints
-- and keys never ride a browser-readable table, and the dashboard talks
-- to Flask, which scopes every read and write to the verified token.
create table public.bcs_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- From the verified token at subscribe time, never the request body.
  -- The dispatcher needs it for the email-linked entitlement fallback.
  email text,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bcs_push_subscriptions_user_idx
  on public.bcs_push_subscriptions (user_id);

-- No row means the member hasn't narrowed anything, so every entitled
-- engine is on. A row with an empty list means they turned it all off.
-- Engines here are a preference, never authority: every send intersects
-- them with the entitlement answer for that moment.
create table public.bcs_push_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  engines text[] not null default '{}'::text[],
  detail_level text not null default 'minimal'
    check (detail_level in ('full', 'minimal')),
  updated_at timestamptz not null default now()
);

create table public.bcs_push_outbox (
  event_id uuid primary key default gen_random_uuid(),
  signal_id uuid not null references public.bcs_signals (id) on delete cascade,
  event_kind text not null check (event_kind in ('entry', 'close')),
  stock text not null,
  created_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0,
  finished_at timestamptz,
  unique (signal_id, event_kind)
);
create index bcs_push_outbox_ready_idx
  on public.bcs_push_outbox (next_attempt_at) where finished_at is null;

-- One row per phone per event, keyed by the endpoint's hash rather than
-- the subscription, so pruning a dead phone can't erase the proof that
-- we already tried it. The row lands before the HTTP call.
create table public.bcs_push_deliveries (
  event_id uuid not null references public.bcs_push_outbox (event_id) on delete cascade,
  endpoint_hash text not null,
  user_id uuid not null,
  status text not null check (status in ('sending', 'sent', 'pruned', 'failed')),
  http_status integer,
  attempts integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (event_id, endpoint_hash)
);

-- Test-button rate limit, in the database because gunicorn workers
-- don't share memory and a per-worker limit isn't a limit.
create table public.bcs_push_test_sends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now()
);
create index bcs_push_test_sends_user_idx
  on public.bcs_push_test_sends (user_id, sent_at desc);

do $$
declare t text;
begin
  foreach t in array array['bcs_push_subscriptions', 'bcs_push_preferences',
                           'bcs_push_outbox', 'bcs_push_deliveries',
                           'bcs_push_test_sends'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end;
$$;

-- Section 3: which live engines may this person receive right now.
-- Plan logic mirrors bcs_my_signal_tickers() from 20261219000000, staff
-- check mirrors bcs_is_staff_user() from 20261219120000 with the user id
-- as a parameter instead of auth.uid(). Copies, knowingly: redefining
-- the live RLS function inside a push migration would put the dashboard
-- at risk to save forty lines. The drift test holds the rosters together,
-- and a change to plan rules has to land in both functions.
create or replace function public.bcs_push_tickers_for_user(p_user_id uuid, p_email text default null)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  live text[] := array['SPY','TSLA','META','AAPL','AMZN','CRM','SPCX','MSFT','GOOGL','TSM','AMD']::text[];
  signum text[] := array['SPY','TSLA','META','AAPL','MSFT','AMZN']::text[];
  channel text[] := array['SPY','TSLA','META','AAPL','AMZN','CRM','SPCX','MSFT','GOOGL','TSM','AMD','NVDA']::text[];
  is_staff boolean;
  mine public.bcs_entitlements%rowtype;
  granted text[];
  trial_ends timestamptz;
begin
  if p_user_id is null then
    return '{}'::text[];
  end if;

  is_staff := not exists (
      select 1 from public.profiles p
      where p.id = p_user_id and p.active is distinct from true
    ) and (
      exists (select 1 from public.bcs_site_staff s where s.user_id = p_user_id)
      or exists (
        select 1 from public.profiles p
        where p.id = p_user_id
          and lower(coalesce(p.role::text, '')) in
              ('admin', 'staff', 'owner', 'super_admin', 'superadmin')
      )
    );
  if is_staff then
    -- Staff read shadow on the dashboard as a working tool. Shadow on a
    -- lock screen is how a screenshot leaks it, so staff push live only.
    return live;
  end if;

  select e.* into mine
  from public.bcs_entitlements e
  where lower(trim(coalesce(e.entitlement_status, ''))) = 'active'
    and (
      e.user_id = p_user_id
      or (
        e.user_id is null
        and coalesce(p_email, '') <> ''
        and lower(trim(coalesce(e.email, ''))) = lower(trim(p_email))
      )
    )
  order by (e.user_id = p_user_id) desc
  limit 1;
  if not found then
    return '{}'::text[];
  end if;

  -- Trial expiry, read defensively: the column may not exist yet.
  trial_ends := nullif(to_jsonb(mine) ->> 'trial_ends_at', '')::timestamptz;
  if trial_ends is not null and trial_ends <= now() then
    return '{}'::text[];
  end if;

  granted := case lower(trim(coalesce(nullif(trim(mine.plan), ''), mine.plan_key, '')))
    when 'bundle' then signum
    when 'full' then live
    when 'oculus' then live
    when 'single' then coalesce(
      (
        select array[upper(trim(t.ticker))]
        from unnest(coalesce(mine.allowed_tickers, '{}'::text[]))
          with ordinality as t(ticker, ord)
        where upper(trim(t.ticker)) = any (channel)
        order by t.ord
        limit 1
      ),
      case
        when upper(trim(coalesce(mine.allowed_ticker, ''))) = any (channel)
          then array[upper(trim(mine.allowed_ticker))]
      end,
      '{}'::text[]
    )
    else '{}'::text[]
  end;

  -- The shadow guard. A legacy NVDA pick resolves above and dies here.
  return coalesce(
    (select array_agg(t order by array_position(live, t))
     from unnest(granted) as t where t = any (live)),
    '{}'::text[]);
end;
$$;

revoke all on function public.bcs_push_tickers_for_user(uuid, text) from public, anon, authenticated;
grant execute on function public.bcs_push_tickers_for_user(uuid, text) to service_role;

comment on function public.bcs_push_tickers_for_user(uuid, text) is
  'Live engines this user may receive by push right now: staff and Oculus eleven, Signum six, Vigil one live pick, otherwise empty. Active status and trial date both gate it, and shadow never appears. Service role only.';

-- Section 4: the outbox triggers. Freshness matters as much as dedupe,
-- because without it a backfill buzzes phones about last week's trade.
-- Symbol isn't checked here on purpose: the sender drops non-live rows,
-- and keeping the roster out of the trigger means a demotion doesn't
-- need a trigger rewrite.
create schema if not exists bcs_push_private;
revoke all on schema bcs_push_private from public, anon, authenticated;

create function bcs_push_private.bcs_queue_push_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if lower(coalesce(new.status, '')) = 'open'
     and new.timestamp between statement_timestamp() - interval '15 minutes'
                           and statement_timestamp() + interval '1 minute' then
    insert into public.bcs_push_outbox (signal_id, event_kind, stock)
    values (new.id, 'entry', new.stock)
    on conflict (signal_id, event_kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function bcs_push_private.bcs_queue_push_entry() from public, anon, authenticated;
create trigger bcs_queue_push_entry after insert on public.bcs_signals
  for each row execute function bcs_push_private.bcs_queue_push_entry();

create function bcs_push_private.bcs_queue_push_close() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Only the transition, and only with a fresh closed_at. The live close
  -- route always stamps it, so a backfill that flips status without one
  -- stays quiet. Trailing-stop and TP writes never reach this branch.
  if lower(coalesce(old.status, '')) <> 'closed'
     and lower(coalesce(new.status, '')) = 'closed'
     and new.closed_at is not null
     and new.closed_at between statement_timestamp() - interval '15 minutes'
                           and statement_timestamp() + interval '1 minute' then
    insert into public.bcs_push_outbox (signal_id, event_kind, stock)
    values (new.id, 'close', new.stock)
    on conflict (signal_id, event_kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function bcs_push_private.bcs_queue_push_close() from public, anon, authenticated;
create trigger bcs_queue_push_close after update of status on public.bcs_signals
  for each row execute function bcs_push_private.bcs_queue_push_close();

-- Section 5: claims. Skip locked, so two dispatcher instances can't
-- send the same event, and the freshness window runs again here so a
-- dispatcher that was down comes back quiet. Stale unfinished rows just
-- sit; they're small, and a cleanup can delete them on any schedule.
create function public.bcs_claim_push_events(p_limit integer default 8)
returns setof public.bcs_push_outbox
language sql security invoker set search_path = '' as $$
  with ready as (
    select event_id from public.bcs_push_outbox
    where finished_at is null and attempts < 5
      and created_at > statement_timestamp() - interval '15 minutes'
      and next_attempt_at <= statement_timestamp()
    order by next_attempt_at, event_id
    limit greatest(1, least(coalesce(p_limit, 8), 50))
    for update skip locked
  )
  update public.bcs_push_outbox q
  set attempts = q.attempts + 1,
      next_attempt_at = statement_timestamp() + interval '1 minute'
  from ready where q.event_id = ready.event_id
  returning q.*;
$$;
revoke all on function public.bcs_claim_push_events(integer) from public, anon, authenticated;
grant execute on function public.bcs_claim_push_events(integer) to service_role;

-- Section 6, read-only: what now governs these tables. Expect row
-- security on and no policies at all for all five.
select c.relname as table_name, c.relrowsecurity as rls_on,
       (select count(*) from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.relname) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname like 'bcs_push_%'
order by c.relname;

commit;

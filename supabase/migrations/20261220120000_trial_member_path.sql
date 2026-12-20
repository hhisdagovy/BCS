-- The no-card 7-day trial. December 20th, 2026.
--
-- A trial is not a plan. The entitlement row says plan "full" at the
-- eleven live engines, exactly like Oculus, and two dates beside it
-- make it a trial. A plan value of "trial" would fail the plan check
-- and every reader that already understands full, from the dashboard to
-- the signal policy below.
--
-- bcs_trials is the ledger, and it outlives the entitlement's shape.
-- Its unique email is the one-trial rule, its unique telegram_user_id
-- is the other half (claimed in the bot before any invite mints), and
-- its granted_tickers snapshot is the only record of the eleven
-- channels once a Vigil purchase overwrites the entitlement row.
-- Without that snapshot, nothing could name the ten that have to close.
--
-- The date is the gate, not the cron job. Section 4 teaches the signal
-- function to refuse an ended trial, and entitledTickers does the same
-- in TypeScript, so a dead scheduler delays the Telegram kick and the
-- goodbye email. It never keeps live signals open.
--
-- Run manually after review, alone, in one transaction, BEFORE
-- deploying trial-signup, trial-lifecycle, member-onboarding, or
-- stripe-checkout-fulfillment. Fulfillment now clears the trial columns
-- on every purchase, so shipping it first would break the money path on
-- columns that don't exist yet. Never a normal db push: migration
-- history stops in July.
--
--   Section 1  read-only. Read the output before running the rest.
--   Section 2  columns, ledger, attempts, bot onboarding state.
--   Section 3  widen product_key to allow 'trial', inspect-then-widen,
--              the same pattern Oculus needed on December 19th, 2026.
--              bcs_entitlements wasn't created by a migration, so the
--              repo honestly doesn't know if a check exists. Trial
--              stays readable in admin rather than hiding in 'oculus'.
--   Section 4  the signal function learns the end date.
--   Section 5  verification, fails loudly.
--
-- Safe to re-run.

-- 1. The check (read-only) --------------------------------------------------

select c.relname as table_name, con.conname as constraint_name,
       pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'bcs_entitlements' and con.contype = 'c'
order by con.conname;

select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'bcs_entitlements'
order by ordinal_position;

-- 2. Columns and tables -----------------------------------------------------

alter table public.bcs_entitlements
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz;

comment on column public.bcs_entitlements.trial_ends_at is
  'Set only while the row is a trial. Conversion clears it, expiry keeps it so the dashboard can say why the door closed. Access checks refuse a past date on their own.';

create table if not exists public.bcs_trials (
  id                   uuid primary key default gen_random_uuid(),
  email                text unique not null,
  user_id              uuid,
  telegram_user_id     bigint unique,
  first_name           text,
  last_name            text,
  status               text not null default 'active'
    check (status = any (array['active'::text, 'expired'::text, 'converted'::text])),
  started_at           timestamptz not null,
  ends_at              timestamptz not null,
  warning_sent_at      timestamptz,
  -- Null until the welcome email actually left. The welcome carries the
  -- only password link and the bot link, so a provider outage at signup
  -- used to strand a live trial behind "already used". Null here is what
  -- lets a retry of the same form send it again, and the stamp on the
  -- first successful send is what stops every retry after that.
  welcome_sent_at      timestamptz,
  expired_at           timestamptz,
  converted_at         timestamptz,
  converted_plan       text,
  converted_session_id text,
  granted_tickers      text[] not null default '{}'::text[],
  kick_result          jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table public.bcs_trials
  add column if not exists welcome_sent_at timestamptz;

create index if not exists bcs_trials_status_ends_idx
  on public.bcs_trials (status, ends_at);
create index if not exists bcs_trials_user_id_idx
  on public.bcs_trials (user_id);

-- Service role only. The dashboard learns trial state from its own
-- entitlement row through member-onboarding, never from this ledger,
-- and a browser that could read it could enumerate every trial email.
alter table public.bcs_trials enable row level security;
drop policy if exists "bcs_trials_staff_all" on public.bcs_trials;
create policy "bcs_trials_staff_all"
  on public.bcs_trials for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- Durable signup limits. Edge isolates come and go, so an in-memory
-- limiter can't guard an endpoint that creates accounts. The address
-- is hashed with the service key as salt: this table counts people,
-- it doesn't know them.
create table if not exists public.bcs_trial_signup_attempts (
  id         uuid primary key default gen_random_uuid(),
  ip_hash    text not null,
  email      text not null,
  created_at timestamptz not null default now()
);
create index if not exists bcs_trial_attempts_ip_idx
  on public.bcs_trial_signup_attempts (ip_hash, created_at);
create index if not exists bcs_trial_attempts_email_idx
  on public.bcs_trial_signup_attempts (email, created_at);
alter table public.bcs_trial_signup_attempts enable row level security;

-- Where the bot's one-channel-at-a-time walkthrough left off:
-- {"joined": [], "skipped": [], "current": "SPY", "updated_at": "..."}
alter table public.bcs_telegram_links
  add column if not exists onboarding_state jsonb;

-- 3. product_key learns 'trial' ---------------------------------------------
-- Copied from 20261219210000 on purpose, narrowed to the one value.
-- It does nothing when there's no constraint or the value already
-- fits, keeps every value already allowed, and stops with an error on
-- anything it doesn't recognize rather than guessing at the schema.

do $$
declare
  target        record;
  col           record;
  con           record;
  con_count     integer;
  allowed       text[];
  stripped      text;
  allows_null   boolean;
  literal_list  text;
begin
  for target in
    select * from (values
      ('bcs_entitlements', 'product_key', 'trial')
    ) as t(table_name, column_name, new_value)
  loop
    select a.attnum, t.typtype, c.oid as table_oid
      into col
    from pg_attribute a
    join pg_class c     on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_type t      on t.oid = a.atttypid
    where n.nspname = 'public'
      and c.relname = target.table_name
      and a.attname = target.column_name
      and a.attnum > 0
      and not a.attisdropped;

    if not found then
      raise notice '%.% does not exist here. Skipping it; fulfillment writes it, so confirm you are on the right project.',
        target.table_name, target.column_name;
      continue;
    end if;

    if col.typtype = 'e' then
      raise exception '%.% is an enum. Add % with ALTER TYPE ... ADD VALUE by hand, outside a transaction, then re-run this file.',
        target.table_name, target.column_name, target.new_value;
    end if;

    select count(*) into con_count
    from pg_constraint c
    where c.conrelid = col.table_oid
      and c.contype = 'c'
      and col.attnum = any (c.conkey);

    if con_count = 0 then
      raise notice '%.% has no CHECK constraint. % already fits; nothing to do.',
        target.table_name, target.column_name, target.new_value;
      continue;
    end if;

    if con_count > 1 then
      raise exception '%.% sits behind % CHECK constraints. This file only widens the simple one-constraint case, so read section 1 and adjust them by hand.',
        target.table_name, target.column_name, con_count;
    end if;

    select c.conname,
           c.convalidated,
           c.conkey,
           pg_get_constraintdef(c.oid) as definition
      into con
    from pg_constraint c
    where c.conrelid = col.table_oid
      and c.contype = 'c'
      and col.attnum = any (c.conkey);

    if cardinality(con.conkey) > 1 then
      raise exception 'Constraint % on % covers more than one column (%). Widen it by hand so the other column keeps its rules.',
        con.conname, target.table_name, con.definition;
    end if;

    if con.definition like '%''' || target.new_value || '''%' then
      raise notice '%.% already allows % (%). Nothing to do.',
        target.table_name, target.column_name, target.new_value, con.conname;
      continue;
    end if;

    -- Postgres normalizes IN (...) to = ANY (ARRAY[...]), and the plan
    -- check from December 19th shows the other common shape here, a
    -- null guard in front of the list. That guard is fine and gets kept.
    -- Anything else (a range, a regex, a real AND or OR, a <>) isn't a
    -- value list this file understands, and rewriting it from its string
    -- literals would quietly drop rules. Stop instead.
    allows_null := con.definition ilike '%is null%';
    stripped := regexp_replace(
      con.definition,
      '\(?\s*' || target.column_name || '\s+IS NULL\s*\)?\s+OR\s+',
      '', 'i');
    if stripped like '% AND %'
       or stripped like '% OR %'
       or stripped not like '%= ANY %ARRAY[%' then
      raise exception 'Constraint % on %.% is not a plain value list (%). Add % to it by hand.',
        con.conname, target.table_name, target.column_name, con.definition, target.new_value;
    end if;

    select array_agg(distinct m[1]) into allowed
    from regexp_matches(con.definition, $re$'([^']+)'$re$, 'g') as m;

    if allowed is null or cardinality(allowed) = 0 then
      raise exception 'Could not read the allowed values out of constraint % (%). Adjust it by hand.',
        con.conname, con.definition;
    end if;

    select string_agg(quote_literal(s), ', ' order by s) into literal_list
    from (select distinct unnest(allowed || array[target.new_value]) as s) as all_values;

    execute format('alter table public.%I drop constraint %I',
                   target.table_name, con.conname);
    execute format(
      'alter table public.%I add constraint %I check (%s%I = any (array[%s]))%s',
      target.table_name, con.conname,
      case when allows_null then target.column_name || ' is null or ' else '' end,
      target.column_name, literal_list,
      -- Keep an unvalidated constraint unvalidated. Validating it here
      -- could fail on old rows nobody asked this file to judge.
      case when con.convalidated then '' else ' not valid' end);

    raise notice '%.%: widened % to add %. It now allows: %',
      target.table_name, target.column_name, con.conname, target.new_value, literal_list;
  end loop;
end $$;

-- 4. Live signals refuse an ended trial --------------------------------------
-- The December 19th function, word for word, plus one line in the mine
-- CTE. Rosters still copy _shared/tickers.ts, and
-- backend/tests/test_signals_auth.py still parses the older file, so a
-- roster change has to land in both places until that test moves here.

create or replace function public.bcs_my_signal_tickers()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  with roster as (
    select
      array['SPY','TSLA','META','AAPL','AMZN','CRM','SPCX','MSFT','GOOGL','TSM','AMD']::text[] as live,
      array['SPY','TSLA','META','AAPL','MSFT','AMZN']::text[] as signum,
      array['SPY','TSLA','META','AAPL','AMZN','CRM','SPCX','MSFT','GOOGL','TSM','AMD','NVDA']::text[] as channel
  ),
  mine as (
    select e.*
    from public.bcs_entitlements e
    where auth.uid() is not null
      and lower(trim(coalesce(e.entitlement_status, ''))) = 'active'
      -- An ended trial reads no live rows, cron or no cron.
      and (e.trial_ends_at is null or e.trial_ends_at > now())
      and (
        e.user_id = auth.uid()
        or (
          e.user_id is null
          and coalesce(auth.jwt() ->> 'email', '') <> ''
          and lower(trim(coalesce(e.email, ''))) = lower(trim(auth.jwt() ->> 'email'))
        )
      )
    -- A row linked by user_id beats an email-linked leftover.
    order by (e.user_id = auth.uid()) desc
    limit 1
  )
  select case
    when public.bcs_is_staff_user() then (select channel from roster)
    else coalesce(
      (
        select case lower(trim(coalesce(nullif(trim(m.plan), ''), m.plan_key, '')))
          when 'bundle' then r.signum
          when 'full' then r.live
          when 'oculus' then r.live
          when 'single' then coalesce(
            (
              select array[upper(trim(t.ticker))]
              from unnest(coalesce(m.allowed_tickers, '{}'::text[]))
                with ordinality as t(ticker, ord)
              where upper(trim(t.ticker)) = any (r.channel)
              order by t.ord
              limit 1
            ),
            case
              when upper(trim(coalesce(m.allowed_ticker, ''))) = any (r.channel)
                then array[upper(trim(m.allowed_ticker))]
            end,
            '{}'::text[]
          )
          else '{}'::text[]
        end
        from mine m, roster r
      ),
      '{}'::text[]
    )
  end;
$$;

revoke all on function public.bcs_my_signal_tickers() from public, anon;
grant execute on function public.bcs_my_signal_tickers() to authenticated, service_role;

comment on function public.bcs_my_signal_tickers() is
  'Engines whose live signal rows the caller may read: staff channel set, Signum six, Oculus or live trial eleven, Vigil one pick, otherwise empty. Only active entitlements grant, and an ended trial grants nothing.';

-- 5. Verification ------------------------------------------------------------

do $$
declare definition text;
begin
  if not exists (select 1 from information_schema.columns
    where table_schema='public' and table_name='bcs_entitlements'
      and column_name in ('trial_started_at','trial_ends_at')
    group by table_name having count(*) = 2) then
    raise exception 'trial columns missing on bcs_entitlements';
  end if;
  if to_regclass('public.bcs_trials') is null
     or to_regclass('public.bcs_trial_signup_attempts') is null then
    raise exception 'trial tables missing';
  end if;
  if not exists (select 1 from information_schema.columns
    where table_schema='public' and table_name='bcs_trials'
      and column_name='welcome_sent_at') then
    raise exception 'bcs_trials.welcome_sent_at missing, so a failed welcome email has no retry';
  end if;
  if not exists (select 1 from pg_constraint
    where conrelid='public.bcs_trials'::regclass and contype='u'
      and pg_get_constraintdef(oid) ilike '%email%') then
    raise exception 'bcs_trials has no unique email, so one trial per email is not enforced';
  end if;
  if not exists (select 1 from pg_constraint
    where conrelid='public.bcs_trials'::regclass and contype='u'
      and pg_get_constraintdef(oid) ilike '%telegram_user_id%') then
    raise exception 'bcs_trials has no unique telegram_user_id';
  end if;
  select pg_get_constraintdef(con.oid) into definition
  from pg_constraint con
  join pg_class c on c.oid = con.conrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'product_key'
  where n.nspname='public' and c.relname='bcs_entitlements'
    and con.contype='c' and a.attnum = any (con.conkey);
  if definition is not null and definition not like '%''trial''%' then
    raise exception 'bcs_entitlements.product_key would still reject trial. Constraint: %', definition;
  end if;
  if position('trial_ends_at' in pg_get_functiondef('public.bcs_my_signal_tickers()'::regprocedure)) = 0 then
    raise exception 'bcs_my_signal_tickers does not check trial_ends_at';
  end if;
  raise notice 'trial migration verified';
end $$;

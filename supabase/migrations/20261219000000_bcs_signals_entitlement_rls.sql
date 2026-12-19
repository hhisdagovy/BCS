-- Close the signal paywall at the data layer. December 19th, 2026.
--
-- Until now bcs_signals_select_authenticated said using (true): any
-- signed-in account could pull every open position on every engine with
-- one direct API call, and revoking a member removed their Telegram
-- seats while leaving their data access untouched. The dashboard locks
-- were honest rendering over data the browser could already reach.
--
-- This file makes row-level security the one enforcement point, because
-- the dashboard, history, sector, and workspace reads all query this
-- table directly. The open Flask /api/signals/latest route retires in
-- the same change rather than growing a second copy of these rules.
--
-- The line this draws:
--   * Closed rows stay public. The anon policy has published them for
--     the track record since May 2026, so pretending a signed-in member
--     cannot see a closed AMD trade would only break the ledger for
--     people who happen to be logged in. What a plan buys is the live
--     rows, and those are what this policy scopes.
--   * Staff read everything, shadow names included.
--   * Signum (bundle) reads live rows for the six, from the plan rather
--     than the stored list, so a row written before the MSFT swap cannot
--     keep granting NVDA and an empty stored list cannot lock a member
--     out. Production holds both shapes today.
--   * Oculus (full or oculus, granted by hand only) reads all eleven
--     live engines.
--   * Vigil (single) reads their one pick. The stored list wins over a
--     stale allowed_ticker, the same call entitledTickers makes, and
--     only the first recognized ticker counts, so a list that somehow
--     grew cannot turn one engine into several. A legacy NVDA pick
--     keeps working.
--   * Anything else reads no live rows: no entitlement, a demo account,
--     pending selection, provisioning_failed, inactive, and revoked.
--     Only entitlement_status = 'active' grants, which is what makes a
--     refund reach the data the moment stripe-lifecycle flips the row.
--
-- One production shape needs care. member-onboarding trusts an
-- entitlement row whose user_id is null when the email matches, and it
-- never relinks that row, so a strict auth.uid() match here would lock
-- out a member the dashboard happily signs in. The email fallback below
-- mirrors that existing trust exactly: null user_id only, and the email
-- comes from the server-issued JWT, never from the request. Production
-- held one such row on December 19th, 2026, a bundle on the old six.
--
-- Run manually after review, in the SQL editor or through
-- `supabase db push`. Never auto-run (CLAUDE.md rule 7). Deploy order
-- matters and the PR body spells it out: this migration can land before
-- the client and backend, because the dashboard already queries only
-- the engines a member paid for.
--
-- The rosters below copy supabase/functions/_shared/tickers.ts. SQL
-- cannot import TypeScript, so backend/tests/test_signals_auth.py parses
-- both files and fails when they drift.

-- Section 1, read-only: the entitlement shapes about to be enforced.
-- Every row should read active, pending_channel_selection, or a blocked
-- status you recognize. A status outside that set grants nothing here,
-- so stop and look before running section 2 if one appears.
select coalesce(nullif(trim(plan), ''), plan_key) as plan,
       entitlement_status,
       (user_id is null) as email_linked,
       count(*) as rows
from public.bcs_entitlements
group by 1, 2, 3
order by 1, 2, 3;

-- Section 2: the one function that answers "which engines are mine".
-- The RLS policy reads it, and the Flask quote route calls it as an RPC
-- with the member's own token, so entitlement logic exists once.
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
  'Engines whose live signal rows the caller may read: staff channel set, Signum six, Oculus eleven, Vigil one pick, otherwise empty. Only active entitlements grant.';

-- Section 3: replace the open authenticated policy. The anon
-- closed-only policy and the staff write policy stay exactly as they are.
-- The (select ...) wrappers make Postgres evaluate staff and tickers
-- once per query instead of once per row.
drop policy if exists "bcs_signals_select_authenticated" on public.bcs_signals;
drop policy if exists "bcs_signals_select_entitled" on public.bcs_signals;
create policy "bcs_signals_select_entitled"
  on public.bcs_signals for select
  to authenticated
  using (
    status = 'Closed'
    or (select public.bcs_is_staff_user())
    or upper(trim(stock)) = any ((select public.bcs_my_signal_tickers())::text[])
  );

comment on policy "bcs_signals_select_entitled" on public.bcs_signals is
  'Closed rows are the public track record. Live rows go to staff and to active members for the engines their plan covers, nothing wider.';

-- Section 4, read-only: what now governs the table. Expect the anon
-- closed policy, the entitled policy, and the staff write policy. If a
-- fourth select policy appears here, it was created outside the repo
-- and this file has not closed the table until someone reads it.
select policyname, roles, cmd, qual
from pg_policies
where schemaname = 'public' and tablename = 'bcs_signals'
order by policyname;

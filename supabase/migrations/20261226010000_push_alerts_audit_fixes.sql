-- Push/alerts audit fixes. December 26th, 2026.
--
-- Two function redefinitions, nothing else:
--
--   * bcs_my_signal_tickers(): a Vigil (single) pick now resolves only
--     against the live eleven. A legacy NVDA pick used to return NVDA,
--     so the alerts app could read live shadow rows even though push
--     correctly refused them. Staff keep the channel set, NVDA
--     included, as their working tool.
--   * bcs_claim_push_events(): claims no longer burn a five-attempt
--     cap on no-send retries. An entitlement outage used to abandon an
--     entry after about five one-minute reclaims, well inside the
--     fifteen-minute freshness window that is the real bound. Attempts
--     still increment for observability; freshness decides. Claims
--     also order by created_at, so an entry is claimed before the
--     close that followed it instead of by random event id.
--
-- Run manually after review, alone, in one transaction. Never auto-run,
-- and migration history stops in July, so a normal db push isn't safe.

begin;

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
              where upper(trim(t.ticker)) = any (r.live)
              order by t.ord
              limit 1
            ),
            case
              when upper(trim(coalesce(m.allowed_ticker, ''))) = any (r.live)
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
  'Engines whose live signal rows the caller may read: staff channel set, Signum six, Oculus eleven, Vigil one live pick, otherwise empty. Only active entitlements grant, and a legacy shadow pick grants nothing.';

create or replace function public.bcs_claim_push_events(p_limit integer default 8)
returns setof public.bcs_push_outbox
language sql security invoker set search_path = '' as $$
  with ready as (
    select event_id from public.bcs_push_outbox
    where finished_at is null
      and created_at > statement_timestamp() - interval '15 minutes'
      and next_attempt_at <= statement_timestamp()
    order by created_at, event_id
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

commit;

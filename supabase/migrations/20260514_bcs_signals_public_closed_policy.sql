-- Allow anonymous users to read CLOSED signals only.
--
-- Existing policy `bcs_signals_select_authenticated` continues to grant full
-- read access to authenticated members. Open positions remain member-only.
--
-- This enables the public homepage + track-record page to show real closed
-- trade history (stats, P&L, ticker tape) for marketing + verification,
-- without ever exposing currently-open positions.

drop policy if exists "bcs_signals_select_closed_anon" on public.bcs_signals;
create policy "bcs_signals_select_closed_anon"
  on public.bcs_signals for select
  to anon
  using (status = 'Closed');

comment on policy "bcs_signals_select_closed_anon" on public.bcs_signals is
  'Public read access for closed signals only. Open positions remain restricted to the authenticated select policy.';

-- Anonymous total-count function. The anon role cannot count open rows directly
-- (RLS filters them out), so this security-definer function exposes the total
-- alert count for the homepage headline. Returns a single integer — no row data,
-- no metadata. Safe to expose publicly.
create or replace function public.bcs_signals_total_count()
returns bigint
language sql
security definer
set search_path = public
stable
as $$
  select count(*)::bigint from public.bcs_signals;
$$;

revoke all on function public.bcs_signals_total_count() from public;
grant execute on function public.bcs_signals_total_count() to anon, authenticated;

comment on function public.bcs_signals_total_count() is
  'Returns the total count of signals ever delivered. Used by the public homepage headline. Does not expose any row content.';

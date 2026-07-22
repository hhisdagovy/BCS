-- First-signal date for the public homepage.
--
-- The homepage scoreboard headline counts every signal ever delivered
-- (open + closed) via bcs_signals_total_count(), but anonymous callers can
-- only select CLOSED rows under the "bcs_signals_select_closed_anon" policy.
-- A browser-side min(timestamp) would therefore return the first *closed*
-- signal, which is months later than the first signal delivered and would
-- understate the record on the page.
--
-- This security-definer function exposes the single date that pairs with the
-- headline count, so the "Since <month year>" label on the homepage is derived
-- from the data instead of being written into the markup as a literal.
-- Returns one timestamp — no row content, no metadata.
create or replace function public.bcs_signals_first_at()
returns timestamptz
language sql
security definer
set search_path = public
stable
as $$
  select min("timestamp") from public.bcs_signals;
$$;

revoke all on function public.bcs_signals_first_at() from public;
grant execute on function public.bcs_signals_first_at() to anon, authenticated;

comment on function public.bcs_signals_first_at() is
  'Returns the timestamp of the earliest signal ever delivered. Used by the public homepage to date the scoreboard. Does not expose any row content.';

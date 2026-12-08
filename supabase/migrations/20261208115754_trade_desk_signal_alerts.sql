-- Outbox for the opt-in, single-recipient MCP webhook pilot.
alter table public.bcs_mcp_member_keys add column alerts_opted_in_at timestamptz;

create table public.bcs_mcp_signal_alerts (
  event_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.bcs_mcp_member_keys(user_id) on delete cascade,
  signal_id uuid not null references public.bcs_signals(id) on delete cascade,
  stock text not null,
  opted_in_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0,
  finished_at timestamptz,
  unique (user_id, signal_id)
);
alter table public.bcs_mcp_signal_alerts enable row level security;
revoke all on public.bcs_mcp_signal_alerts from public, anon, authenticated;
grant select, update, delete on public.bcs_mcp_signal_alerts to service_role;
create index bcs_mcp_signal_alert_ready_idx on public.bcs_mcp_signal_alerts(next_attempt_at) where finished_at is null;

create schema if not exists bcs_mcp_private;
revoke all on schema bcs_mcp_private from public, anon, authenticated;
create function bcs_mcp_private.bcs_queue_mcp_signal_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if lower(new.status) = 'open' and new.timestamp between statement_timestamp() - interval '15 minutes' and statement_timestamp() + interval '1 minute' then
    insert into public.bcs_mcp_signal_alerts (user_id, signal_id, stock, opted_in_at)
    select user_id, new.id, new.stock, alerts_opted_in_at
    from public.bcs_mcp_member_keys
    where alerts_opted_in_at <= new.timestamp and revoked_at is null and expires_at > statement_timestamp()
    on conflict (user_id, signal_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function bcs_mcp_private.bcs_queue_mcp_signal_alert() from public, anon, authenticated;
create trigger bcs_queue_mcp_signal_alert after insert on public.bcs_signals
  for each row execute function bcs_mcp_private.bcs_queue_mcp_signal_alert();

create function public.bcs_claim_mcp_signal_alerts(p_user_id uuid)
returns setof public.bcs_mcp_signal_alerts language sql security invoker set search_path = '' as $$
  with ready as (
    select event_id from public.bcs_mcp_signal_alerts
    where user_id=p_user_id and finished_at is null and attempts < 5
      and created_at > statement_timestamp() - interval '15 minutes'
      and next_attempt_at <= statement_timestamp()
    order by next_attempt_at, event_id limit 8 for update skip locked
  )
  update public.bcs_mcp_signal_alerts q
  set attempts=q.attempts+1, next_attempt_at=statement_timestamp()+interval '1 minute'
  from ready where q.event_id=ready.event_id returning q.*;
$$;
revoke all on function public.bcs_claim_mcp_signal_alerts(uuid) from public, anon, authenticated;
grant execute on function public.bcs_claim_mcp_signal_alerts(uuid) to service_role;

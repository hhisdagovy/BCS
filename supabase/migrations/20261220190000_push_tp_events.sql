-- Push TP1 and TP2 events, plus full as the default. December 20th, 2026.
--
-- The owner approved the full notification set on his real iPhone that
-- evening, targets included, so v1's "entries and closes only" is
-- settled the other way. This migration does two things and nothing
-- else: the outbox learns 'tp1' and 'tp2', with triggers in exactly
-- the shape of the entry and close ones, and the preferences default
-- becomes 'full' to match the backend constant.
--
-- Freshness is the whole safety story, same as before. A target queues
-- only on the null to set transition of its own timestamp, and only
-- when that timestamp is inside the same 15 minute window the entry
-- and close triggers use. A backfill that stamps tp1_at with last
-- week's touch time stays quiet, and one that leaves the timestamp
-- null never reaches the branch at all. The claim function already
-- re-applies the window, so a dispatcher that was down still comes
-- back quiet, and unique (signal_id, event_kind) still dedupes.
--
-- The dispatcher owns the ordering judgment, not the trigger. One
-- update can set tp2_at and close the row together, which queues both
-- events here; the sender drops a target banner whose trade is no
-- longer open, because "Still open" after the close would be a lie.
--
-- Existing preference rows are not touched. A member who already
-- chose minimal chose it, and a default change shouldn't overrule
-- them. The one real row today is the owner's own; flip it by hand or
-- in the dashboard if he wants the new default.
--
-- Nothing here sends anything. The dispatcher flag stays off until
-- someone flips it during market hours.
--
-- Run manually after review, alone, in one transaction, after
-- 20261220170000_push_alerts.sql and before the backend that knows
-- the new kinds. Never auto-run, and migration history stops in July,
-- so a normal db push isn't safe.

begin;

-- Section 1, read-only: what the outbox and preferences hold now.
-- Expect only entry and close kinds, and a preferences count small
-- enough to recognize.
select event_kind, count(*) as rows, count(finished_at) as finished
from public.bcs_push_outbox
group by event_kind
order by event_kind;

select detail_level, count(*) as members
from public.bcs_push_preferences
group by detail_level
order by detail_level;

-- Section 2: the outbox learns the targets. The check was created
-- inline with the table, so find it by shape rather than trusting a
-- generated name.
do $$
declare c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.bcs_push_outbox'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%event_kind%';
  if c is not null then
    execute format('alter table public.bcs_push_outbox drop constraint %I', c);
  end if;
end;
$$;

alter table public.bcs_push_outbox
  add constraint bcs_push_outbox_event_kind_check
  check (event_kind in ('entry', 'tp1', 'tp2', 'close'));

-- Section 3: target triggers. One function per target, each watching
-- only its own column, so a trailing-stop write that touches neither
-- timestamp can't even wake them up. Symbol isn't checked here on
-- purpose, same as entry and close: the sender drops non-live rows,
-- and keeping the roster out of the trigger means a demotion doesn't
-- need a trigger rewrite.
create function bcs_push_private.bcs_queue_push_tp1() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.tp1_at is null
     and new.tp1_at is not null
     and new.tp1_at between statement_timestamp() - interval '15 minutes'
                        and statement_timestamp() + interval '1 minute' then
    insert into public.bcs_push_outbox (signal_id, event_kind, stock)
    values (new.id, 'tp1', new.stock)
    on conflict (signal_id, event_kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function bcs_push_private.bcs_queue_push_tp1() from public, anon, authenticated;
create trigger bcs_queue_push_tp1 after update of tp1_at on public.bcs_signals
  for each row execute function bcs_push_private.bcs_queue_push_tp1();

create function bcs_push_private.bcs_queue_push_tp2() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.tp2_at is null
     and new.tp2_at is not null
     and new.tp2_at between statement_timestamp() - interval '15 minutes'
                        and statement_timestamp() + interval '1 minute' then
    insert into public.bcs_push_outbox (signal_id, event_kind, stock)
    values (new.id, 'tp2', new.stock)
    on conflict (signal_id, event_kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function bcs_push_private.bcs_queue_push_tp2() from public, anon, authenticated;
create trigger bcs_queue_push_tp2 after update of tp2_at on public.bcs_signals
  for each row execute function bcs_push_private.bcs_queue_push_tp2();

-- Section 4: full is the default for members who haven't chosen.
-- Existing rows keep whatever they chose.
alter table public.bcs_push_preferences
  alter column detail_level set default 'full';

-- Section 5, read-only: expect four push triggers on bcs_signals, the
-- four-kind check, and a 'full' default.
select tgname as trigger_name
from pg_trigger
where tgrelid = 'public.bcs_signals'::regclass and not tgisinternal
  and tgname like 'bcs_queue_push_%'
order by tgname;

select pg_get_constraintdef(oid) as event_kind_check
from pg_constraint
where conrelid = 'public.bcs_push_outbox'::regclass and contype = 'c';

select column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'bcs_push_preferences'
  and column_name = 'detail_level';

commit;

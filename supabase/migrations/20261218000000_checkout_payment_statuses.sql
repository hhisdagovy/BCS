-- Let bcs_orders and bcs_provisioning_events record money that hasn't
-- arrived yet.
--
-- The new stripe-checkout-fulfillment waits for payment before it grants
-- anything. A completed checkout whose bank debit is still settling gets a
-- bcs_orders row with fulfillment_status = 'payment_pending', and a debit
-- that bounces gets 'payment_failed'. The same two strings land in
-- bcs_provisioning_events.status. If either column sits behind a CHECK
-- constraint that predates those statuses, every unpaid webhook throws,
-- Stripe redelivers it for days, and the order leaves no row at all. That
-- exact shape of bug already bit us once with the missing provisioning_error
-- column (20260717), and again with 'revoked' on bcs_entitlements
-- (20260626120000).
--
-- Neither table was created by a migration, so this repo honestly doesn't
-- know whether a constraint exists, what it's called, or what it allows.
-- This file therefore checks before it touches anything:
--
--   Section 1  read-only. Run it in the Supabase SQL editor and read the
--              output. It changes nothing.
--   Section 2  conditional. It widens a simple status CHECK to include the
--              two new statuses and keeps every value the constraint already
--              allowed. It does nothing when there's no constraint, and
--              nothing when the statuses are already allowed. Anything it
--              doesn't recognize stops the whole block with an error that
--              says what to do by hand, rather than guessing at your schema.
--   Section 3  verification. Fails loudly if the end state isn't right.
--
-- bcs_entitlements is deliberately not widened. Payment states belong to
-- orders and events; an entitlement still only ever says active,
-- pending_channel_selection, provisioning_failed, or revoked, and the
-- checkout code never writes payment_pending there. Section 1 shows its
-- constraints anyway so the reviewer can confirm that in one glance.
--
-- Safe to re-run. Run manually after review, in the SQL editor or through
-- `supabase db push`. Never auto-run (CLAUDE.md rule 7). Do this BEFORE
-- deploying the new fulfillment function;
-- scripts/deploy-checkout-functions.sh asks for --constraint-checked for
-- exactly that reason.


-- 1. The check (read-only) --------------------------------------------------

-- 1a. What are these columns, exactly? A status column could be plain text,
-- text behind a CHECK, or a real enum, and each one wants different handling.
select
  n.nspname                       as schema_name,
  c.relname                       as table_name,
  a.attname                       as column_name,
  format_type(a.atttypid, a.atttypmod) as data_type,
  case when t.typtype = 'e' then 'enum' else 'not an enum' end as column_kind,
  a.attnotnull                    as is_not_null
from pg_attribute a
join pg_class c     on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_type t      on t.oid = a.atttypid
where n.nspname = 'public'
  and (c.relname, a.attname) in (
    ('bcs_orders', 'fulfillment_status'),
    ('bcs_provisioning_events', 'status'),
    ('bcs_entitlements', 'entitlement_status'),
    ('bcs_entitlements', 'fulfillment_status')
  )
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attname;

-- 1b. Every CHECK constraint on those three tables, in full. No rows for a
-- table means nothing is constraining its statuses and section 2 will leave
-- it alone. A row whose definition doesn't mention payment_pending is the
-- one section 2 exists for.
select
  c.relname            as table_name,
  con.conname          as constraint_name,
  con.convalidated     as is_validated,
  pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c     on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('bcs_orders', 'bcs_provisioning_events', 'bcs_entitlements')
  and con.contype = 'c'
order by c.relname, con.conname;

-- 1c. Optional, and worth the ten seconds: what statuses do real rows carry
-- right now? Uncomment and run. Section 2 preserves whatever the constraint
-- allows, so existing rows can't break, but a value here that the code
-- doesn't know about is something the reviewer should see before shipping.
--
-- select 'bcs_orders.fulfillment_status' as column_name,
--        fulfillment_status as status, count(*) as rows
-- from public.bcs_orders group by fulfillment_status
-- union all
-- select 'bcs_provisioning_events.status', status, count(*)
-- from public.bcs_provisioning_events group by status
-- order by 1, 2;


-- 2. The conditional migration ----------------------------------------------
-- One DO block, so it's atomic: if the second table surprises us, the first
-- table's change rolls back with it and you're back where you started.

do $$
declare
  target        record;
  col           record;
  con           record;
  con_count     integer;
  allowed       text[];
  new_statuses  constant text[] := array['payment_pending', 'payment_failed'];
  missing       text[];
  literal_list  text;
begin
  for target in
    select * from (values
      ('bcs_orders', 'fulfillment_status'),
      ('bcs_provisioning_events', 'status')
    ) as t(table_name, column_name)
  loop
    select a.attnum,
           t.typtype,
           t.typname,
           n.nspname as type_schema,
           c.oid     as table_oid
      into col
    from pg_attribute a
    join pg_class c     on c.oid = a.attrelid
    join pg_namespace cn on cn.oid = c.relnamespace
    join pg_type t      on t.oid = a.atttypid
    join pg_namespace n on n.oid = t.typnamespace
    where cn.nspname = 'public'
      and c.relname = target.table_name
      and a.attname = target.column_name
      and a.attnum > 0
      and not a.attisdropped;

    if not found then
      raise notice '%.% does not exist here. Skipping it; the checkout code writes it, so confirm you are on the right project.',
        target.table_name, target.column_name;
      continue;
    end if;

    -- An enum is a different job. ALTER TYPE ... ADD VALUE can't run inside
    -- a function, so this block can't do it for you and won't pretend to.
    if col.typtype = 'e' then
      select array_agg(s) into missing
      from unnest(new_statuses) as s
      where s not in (
        select e.enumlabel
        from pg_enum e
        join pg_type t on t.oid = e.enumtypid
        join pg_namespace n on n.oid = t.typnamespace
        where t.typname = col.typname and n.nspname = col.type_schema
      );
      if missing is null then
        raise notice '%.% is the enum %.% and it already allows both new statuses. Nothing to do.',
          target.table_name, target.column_name, col.type_schema, col.typname;
        continue;
      end if;
      raise exception
        '%.% is the enum %.%, which is missing %. Run these by hand, outside a transaction, then re-run this file: ALTER TYPE %.% ADD VALUE IF NOT EXISTS ''payment_pending''; ALTER TYPE %.% ADD VALUE IF NOT EXISTS ''payment_failed'';',
        target.table_name, target.column_name, col.type_schema, col.typname,
        missing, col.type_schema, col.typname, col.type_schema, col.typname;
    end if;

    -- Constraints that mention this column at all.
    select count(*) into con_count
    from pg_constraint c
    where c.conrelid = col.table_oid
      and c.contype = 'c'
      and col.attnum = any (c.conkey);

    if con_count = 0 then
      raise notice '%.% has no CHECK constraint. The new statuses already fit; nothing to do.',
        target.table_name, target.column_name;
      continue;
    end if;

    if con_count > 1 then
      raise exception
        '%.% sits behind % CHECK constraints. This file only widens the simple one-constraint case, so read section 1b and adjust them by hand.',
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
      raise exception
        'Constraint % on % covers more than one column (%). Widen it by hand so the other column keeps its rules.',
        con.conname, target.table_name, con.definition;
    end if;

    -- Postgres normalizes IN (...) to = ANY (ARRAY[...]), with an extra
    -- parenthesis and cast when the column is varchar, and a one-value list
    -- collapses to a plain equality. Those two shapes are status lists.
    -- Anything else (a range, a regex, an AND or an OR, a <>) isn't one this
    -- file understands, and rewriting it from its string literals would
    -- quietly drop rules. Stop instead.
    if con.definition like '% AND %'
       or con.definition like '% OR %'
       or not (
         con.definition like '%= ANY %ARRAY[%'
         or con.definition ~ ('^CHECK \([()]*' || target.column_name
                              || '[()]* *(::text)? *= ''[^'']+''(::[a-z ]+)?[()]+( NOT VALID)?$')
       ) then
      raise exception
        'Constraint % on %.% is not a plain status list (%). Add payment_pending and payment_failed to it by hand.',
        con.conname, target.table_name, target.column_name, con.definition;
    end if;

    select array_agg(distinct m[1]) into allowed
    from regexp_matches(con.definition, $re$'([^']+)'$re$, 'g') as m;

    if allowed is null or cardinality(allowed) = 0 then
      raise exception
        'Could not read the allowed statuses out of constraint % (%). Adjust it by hand.',
        con.conname, con.definition;
    end if;

    select array_agg(s) into missing
    from unnest(new_statuses) as s
    where not (s = any (allowed));

    if missing is null then
      raise notice '%.% already allows payment_pending and payment_failed (%). Nothing to do.',
        target.table_name, target.column_name, con.conname;
      continue;
    end if;

    -- Every value it allowed before, plus the two new ones. Nothing is
    -- dropped, nothing else is invented, and the constraint keeps its name.
    select string_agg(quote_literal(s), ', ' order by s) into literal_list
    from (select distinct unnest(allowed || new_statuses) as s) as all_statuses;

    execute format('alter table public.%I drop constraint %I',
                   target.table_name, con.conname);
    execute format(
      'alter table public.%I add constraint %I check (%I = any (array[%s]))%s',
      target.table_name, con.conname, target.column_name, literal_list,
      -- Keep an unvalidated constraint unvalidated. Validating it here
      -- could fail on old rows nobody asked this file to judge.
      case when con.convalidated then '' else ' not valid' end);

    raise notice '%.%: widened % to add %. It now allows: %',
      target.table_name, target.column_name, con.conname, missing, literal_list;
  end loop;
end $$;


-- 3. Verification ------------------------------------------------------------
-- No fake rows, no test insert into a money table. This just reads the
-- catalog back and refuses to pass if a constraint would still reject the
-- new statuses.

do $$
declare
  target     record;
  definition text;
  kind       text;
begin
  for target in
    select * from (values
      ('bcs_orders', 'fulfillment_status'),
      ('bcs_provisioning_events', 'status')
    ) as t(table_name, column_name)
  loop
    select t.typtype into kind
    from pg_attribute a
    join pg_class c     on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_type t      on t.oid = a.atttypid
    where n.nspname = 'public'
      and c.relname = target.table_name
      and a.attname = target.column_name;

    if not found then
      raise notice '%.% still does not exist here.', target.table_name, target.column_name;
      continue;
    end if;

    if kind = 'e' then
      raise notice '%.% is an enum; section 2 already confirmed its labels.',
        target.table_name, target.column_name;
      continue;
    end if;

    select pg_get_constraintdef(con.oid) into definition
    from pg_constraint con
    join pg_class c     on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = target.column_name
    where n.nspname = 'public'
      and c.relname = target.table_name
      and con.contype = 'c'
      and a.attnum = any (con.conkey);

    if definition is null then
      raise notice '%.%: unconstrained, so the new statuses fit.',
        target.table_name, target.column_name;
    elsif definition like '%''payment_pending''%'
      and definition like '%''payment_failed''%' then
      raise notice '%.%: constraint now reads %',
        target.table_name, target.column_name, definition;
    else
      raise exception '%.% would still reject a new status. Constraint: %',
        target.table_name, target.column_name, definition;
    end if;
  end loop;
end $$;

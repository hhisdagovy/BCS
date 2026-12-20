-- Let a paid Oculus purchase store what an admin grant already can.
--
-- Checkout now sells Oculus (his call, December 19th, 2026: $7,995
-- founding lifetime, eleven live engines). Fulfillment writes plan and
-- plan_key 'full', exactly like the admin grant, plus product_key
-- 'oculus' on both bcs_entitlements and bcs_orders, and plan_key 'full'
-- on bcs_orders. The December 19th migration (20261219100000) widened
-- the entitlement plan check after production turned out to carry a
-- constraint the repo never knew about, so this file assumes the same
-- could be true of product_key and of bcs_orders. Neither table was
-- created by a migration; the repo honestly doesn't know.
--
--   Section 1  read-only. Run it and read the output. It changes nothing.
--   Section 2  conditional. It widens a simple value-list CHECK to
--              include the one new value and keeps every value already
--              allowed, nullability included. It does nothing when
--              there's no constraint or the value already fits, and it
--              stops with an error on anything it doesn't recognize
--              rather than guessing at the schema.
--   Section 3  verification. Fails loudly if the end state isn't right.
--
-- Safe to re-run. Run manually after review, in one transaction, BEFORE
-- deploying stripe-checkout-fulfillment. Never a normal db push:
-- migration history stops in July, and a push would drag everything
-- since along with it. If a constraint here would reject 'oculus', the
-- first Oculus webhook throws after Stripe has taken the money; Stripe
-- redelivers, so it's recoverable, but there's no reason to ship into it.


-- 1. The check (read-only) --------------------------------------------------

select
  c.relname                       as table_name,
  con.conname                     as constraint_name,
  con.convalidated                as is_validated,
  pg_get_constraintdef(con.oid)   as definition
from pg_constraint con
join pg_class c     on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('bcs_orders', 'bcs_entitlements')
  and con.contype = 'c'
order by c.relname, con.conname;


-- 2. The conditional migration ----------------------------------------------
-- One DO block, so it's atomic: if a later column surprises us, the
-- earlier changes roll back with it.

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
      ('bcs_entitlements', 'product_key', 'oculus'),
      ('bcs_orders',       'product_key', 'oculus'),
      ('bcs_orders',       'plan_key',    'full')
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


-- 3. Verification ------------------------------------------------------------
-- No fake rows, no test insert into a money table. This reads the catalog
-- back and refuses to pass if a constraint would still reject a paid
-- Oculus purchase. The entitlement plan columns ride along, because
-- fulfillment depends on the December 19th migration having landed.

do $$
declare
  target     record;
  definition text;
begin
  for target in
    select * from (values
      ('bcs_entitlements', 'product_key', 'oculus'),
      ('bcs_entitlements', 'plan',        'full'),
      ('bcs_entitlements', 'plan_key',    'full'),
      ('bcs_orders',       'product_key', 'oculus'),
      ('bcs_orders',       'plan_key',    'full')
    ) as t(table_name, column_name, new_value)
  loop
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
      raise notice '%.%: unconstrained, so % fits.',
        target.table_name, target.column_name, target.new_value;
    elsif definition like '%''' || target.new_value || '''%' then
      raise notice '%.%: constraint now reads %',
        target.table_name, target.column_name, definition;
    else
      raise exception '%.% would still reject %. Constraint: %',
        target.table_name, target.column_name, target.new_value, definition;
    end if;
  end loop;
end $$;

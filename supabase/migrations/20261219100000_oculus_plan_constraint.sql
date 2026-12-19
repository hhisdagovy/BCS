-- Oculus becomes a real plan value, December 19th, 2026.
--
-- Admin can grant Oculus (plan 'full', the eleven live engines) as of
-- today, but production carries a check constraint the repo never knew
-- about: bcs_entitlements_plan_check only allows the two checkout plans,
-- so the first Oculus grant died in the database with the dropdown
-- looking fine. The constraint was created outside migrations, which is
-- how the code and the table drifted apart.
--
-- Checkout still sells Vigil and Signum alone. Widening the table does
-- not put Oculus on sale; it lets an admin grant store what the
-- entitlement code already understands.

alter table public.bcs_entitlements
  drop constraint if exists bcs_entitlements_plan_check;

alter table public.bcs_entitlements
  add constraint bcs_entitlements_plan_check
  check (plan is null or plan in ('single', 'bundle', 'full'));

-- plan_key mirrors plan on every write path. If production carries a
-- matching check there too, widen it in the same breath rather than
-- discovering it on the next grant.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'bcs_entitlements_plan_key_check'
      and conrelid = 'public.bcs_entitlements'::regclass
  ) then
    alter table public.bcs_entitlements
      drop constraint bcs_entitlements_plan_key_check;
    alter table public.bcs_entitlements
      add constraint bcs_entitlements_plan_key_check
      check (plan_key is null or plan_key in ('single', 'bundle', 'full'));
  end if;
end $$;

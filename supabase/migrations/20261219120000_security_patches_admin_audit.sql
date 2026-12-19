-- Security patches from the December 19th, 2026 admin panel audit.
--
-- Most of this file records production exactly as a read-only catalog dump
-- found it that day, because profiles, channel access, orders, and the CRM
-- catalogs had no policies in the repo at all and every audit had to guess.
-- Three things actually change:
--
--   1. bcs_is_staff_user() honors profiles.active, so deactivating somebody
--      revokes staff everywhere, including a leftover bcs_site_staff row.
--   2. bcs_channel_access gains the staff policy the admin UI always needed.
--      With only a select-own policy, the browser upsert behind "Save
--      Changes" failed row-level security every time, the code logged a
--      warning, and the form still said the changes saved.
--   3. tags and dispositions lose their any-authenticated write policies.
--      Permissive policies OR together, so the admin-only versions sitting
--      beside them restricted nothing and any member account could have
--      wiped the CRM catalogs. Tags keep an insert for active CRM profiles,
--      because a rep saving a lead with a new label creates the tag.
--
-- operator_log_signal also loses public execute. It's a security definer
-- write with no check inside, called only by the operator-model function
-- under the service role.

-- ── Helper functions, as dumped ──────────────────────────────────────────────

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and active = true
  );
$$;

create or replace function public.is_active_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.active = true
  );
$$;

-- The one changed helper. An inactive profiles row ends the question;
-- otherwise staff is a bcs_site_staff row or an active staff role. A
-- site-staff user with no CRM profile still passes, since that table was
-- built for people outside the CRM. _shared/staff.ts and
-- backend/routes/auth.py carry the same rule.
create or replace function public.bcs_is_staff_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.active is distinct from true
  )
  and (
    exists (
      select 1
      from public.bcs_site_staff s
      where s.user_id = auth.uid()
    )
    or exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and lower(coalesce(p.role::text, '')) in (
          'admin', 'staff', 'owner', 'super_admin', 'superadmin'
        )
    )
  );
$$;

grant execute on function public.bcs_is_staff_user() to authenticated, anon;

-- ── profiles, exactly as dumped ──────────────────────────────────────────────
-- Four policies, all authenticated, and no insert policy at all. That's why
-- a member can't make themselves admin even though the table grants are
-- broad: grants don't bypass row-level security.

alter table public.profiles enable row level security;

drop policy if exists "users can read own profile" on public.profiles;
create policy "users can read own profile"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "admins can read all profiles" on public.profiles;
create policy "admins can read all profiles"
  on public.profiles for select
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "active admins can update profiles" on public.profiles;
create policy "active admins can update profiles"
  on public.profiles for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "active admins can delete profiles" on public.profiles;
create policy "active admins can delete profiles"
  on public.profiles for delete
  to authenticated
  using (public.is_active_admin());

-- ── Money and access tables ──────────────────────────────────────────────────

alter table public.bcs_channel_access enable row level security;

drop policy if exists "bcs_channel_access_select_own" on public.bcs_channel_access;
create policy "bcs_channel_access_select_own"
  on public.bcs_channel_access for select
  to authenticated
  using (user_id = auth.uid());

-- New, and the fix for the silently failing admin save. It mirrors
-- bcs_entitlements_staff_all, since the same form writes both tables.
drop policy if exists "bcs_channel_access_staff_all" on public.bcs_channel_access;
create policy "bcs_channel_access_staff_all"
  on public.bcs_channel_access for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

alter table public.bcs_orders enable row level security;

drop policy if exists "bcs_orders_select_own" on public.bcs_orders;
create policy "bcs_orders_select_own"
  on public.bcs_orders for select
  to authenticated
  using (user_id = auth.uid());

-- Provisioning events stay service-role only. Row-level security on, zero
-- policies, exactly as dumped. Don't add one without a reader that needs it.
alter table public.bcs_provisioning_events enable row level security;

-- ── operator_log_signal: service role only ───────────────────────────────────

revoke execute on function public.operator_log_signal(text, text, text, text, text, text, text[])
  from public, anon, authenticated;
grant execute on function public.operator_log_signal(text, text, text, text, text, text, text[])
  to service_role;

-- ── CRM catalogs: drop the loose policies, keep the real ones ────────────────
-- The *_admin write policies below are recorded as dumped. Reads move from
-- any authenticated account to active CRM profiles, because the CRM is the
-- only reader and member accounts have no profiles row.

alter table public.tags enable row level security;
alter table public.dispositions enable row level security;

drop policy if exists "authenticated can read tags" on public.tags;
drop policy if exists "tags_select" on public.tags;
drop policy if exists "tags_select_authenticated" on public.tags;
drop policy if exists "tags_insert" on public.tags;
drop policy if exists "tags_update" on public.tags;
drop policy if exists "tags_delete" on public.tags;

drop policy if exists "authenticated can read dispositions" on public.dispositions;
drop policy if exists "dispositions_select" on public.dispositions;
drop policy if exists "dispositions_select_authenticated" on public.dispositions;
drop policy if exists "dispositions_insert" on public.dispositions;
drop policy if exists "dispositions_update" on public.dispositions;
drop policy if exists "dispositions_delete" on public.dispositions;

drop policy if exists "tags_select_crm" on public.tags;
create policy "tags_select_crm"
  on public.tags for select
  to authenticated
  using (public.crm_current_active_profile_role() is not null);

-- A rep tagging a lead with a label that doesn't exist yet inserts the tag
-- (insertMissingTags), so insert belongs to active CRM profiles, not admins
-- alone. Renaming and deleting stay admin work.
drop policy if exists "tags_insert_crm" on public.tags;
create policy "tags_insert_crm"
  on public.tags for insert
  to authenticated
  with check (public.crm_current_active_profile_role() is not null);

drop policy if exists "dispositions_select_crm" on public.dispositions;
create policy "dispositions_select_crm"
  on public.dispositions for select
  to authenticated
  using (public.crm_current_active_profile_role() is not null);

-- Admin writes, as dumped. Recreated here so the repo owns them.
drop policy if exists "tags_insert_admin" on public.tags;
create policy "tags_insert_admin"
  on public.tags for insert
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

drop policy if exists "tags_update_admin" on public.tags;
create policy "tags_update_admin"
  on public.tags for update
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

drop policy if exists "tags_delete_admin" on public.tags;
create policy "tags_delete_admin"
  on public.tags for delete
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

drop policy if exists "dispositions_insert_admin" on public.dispositions;
create policy "dispositions_insert_admin"
  on public.dispositions for insert
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

drop policy if exists "dispositions_update_admin" on public.dispositions;
create policy "dispositions_update_admin"
  on public.dispositions for update
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ))
  with check (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

drop policy if exists "dispositions_delete_admin" on public.dispositions;
create policy "dispositions_delete_admin"
  on public.dispositions for delete
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active = true
  ));

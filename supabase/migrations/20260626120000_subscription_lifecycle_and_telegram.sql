-- Subscription lifecycle + Telegram channel management
-- Adds the schema needed to (a) revoke access when a subscription lapses,
-- and (b) link a member's Telegram identity so the bot can auto-kick them.
--
-- Safe to re-run: every statement is guarded with IF [NOT] EXISTS or a
-- drop-then-create on the constraint. Run manually after review:
--   supabase db push   (never auto-run per CLAUDE.md rule 7)

-- 1. Allow the 'revoked' entitlement status -------------------------------
-- The existing CHECK constraint only permits active / pending / failed.
-- Recreate it with 'revoked' added so the lifecycle function can write it.
alter table public.bcs_entitlements
  drop constraint if exists bcs_entitlements_entitlement_status_check;

alter table public.bcs_entitlements
  add constraint bcs_entitlements_entitlement_status_check
  check (entitlement_status = any (array[
    'active'::text,
    'pending_channel_selection'::text,
    'provisioning_failed'::text,
    'revoked'::text
  ]));

-- 2. Subscription tracking + revocation audit on the entitlement ----------
alter table public.bcs_entitlements
  add column if not exists stripe_customer_id     text,
  add column if not exists stripe_subscription_id text,
  add column if not exists revoked_at             timestamptz,
  add column if not exists revocation_reason      text;

-- Reverse-lookup indexes: Stripe lifecycle events carry the customer /
-- payment_intent, and we map those back to a user.
create index if not exists bcs_entitlements_stripe_customer_id_idx
  on public.bcs_entitlements (stripe_customer_id);
create index if not exists bcs_entitlements_stripe_subscription_id_idx
  on public.bcs_entitlements (stripe_subscription_id);
create index if not exists bcs_orders_stripe_customer_id_idx
  on public.bcs_orders (stripe_customer_id);
create index if not exists bcs_orders_payment_intent_id_idx
  on public.bcs_orders (payment_intent_id);

-- 3. Telegram identity links ---------------------------------------------
-- One row per member. link_token is the deep-link secret the member opens
-- (t.me/<bot>?start=<token>); pressing Start lets the bot record their
-- telegram_user_id, which is what we later ban on revocation.
create table if not exists public.bcs_telegram_links (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users (id) on delete cascade,
  email            text,
  link_token       text unique not null,
  telegram_user_id bigint unique,
  telegram_username text,
  status           text not null default 'pending'
    check (status = any (array['pending'::text, 'linked'::text])),
  linked_at        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists bcs_telegram_links_user_id_idx
  on public.bcs_telegram_links (user_id);

alter table public.bcs_telegram_links enable row level security;

drop policy if exists "bcs_telegram_links_select_own" on public.bcs_telegram_links;
create policy "bcs_telegram_links_select_own"
  on public.bcs_telegram_links for select
  using (user_id is not null and auth.uid() = user_id);

drop policy if exists "bcs_telegram_links_staff_all" on public.bcs_telegram_links;
create policy "bcs_telegram_links_staff_all"
  on public.bcs_telegram_links for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

-- 4. Telegram action audit log -------------------------------------------
-- Records every kick / approve / invite the bot performs, for support and
-- so a kick is idempotent (we can see it already ran).
create table if not exists public.bcs_telegram_actions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid,
  telegram_user_id bigint,
  ticker           text,
  action           text not null
    check (action = any (array['kick'::text, 'approve'::text, 'invite'::text, 'link'::text])),
  status           text not null default 'ok',
  reason           text,
  detail           jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);

create index if not exists bcs_telegram_actions_user_id_idx
  on public.bcs_telegram_actions (user_id);

alter table public.bcs_telegram_actions enable row level security;

drop policy if exists "bcs_telegram_actions_staff_all" on public.bcs_telegram_actions;
create policy "bcs_telegram_actions_staff_all"
  on public.bcs_telegram_actions for all
  using (public.bcs_is_staff_user())
  with check (public.bcs_is_staff_user());

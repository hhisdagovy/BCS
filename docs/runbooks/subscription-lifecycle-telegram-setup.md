# Subscription lifecycle + Telegram auto-kick — setup runbook

This feature makes access self-enforcing: when a member cancels, fails to renew,
is refunded, or files a chargeback, their dashboard access is revoked and the bot
kicks them from every Telegram channel automatically.

## What was built (code, in the repo)

- `supabase/migrations/20260626120000_subscription_lifecycle_and_telegram.sql`
  - adds `revoked` to the `bcs_entitlements` status constraint
  - adds `stripe_customer_id`, `stripe_subscription_id`, `revoked_at`, `revocation_reason`
  - new tables: `bcs_telegram_links` (identity), `bcs_telegram_actions` (audit)
- `supabase/functions/stripe-lifecycle/` — revokes access on lifecycle events
- `supabase/functions/telegram-bot/` — links identity (`/start <token>`), kicks, approves join requests
- `supabase/functions/_shared/telegram.ts` — Telegram Bot API helpers
- `member-onboarding` — gates `revoked` members (no Telegram links), adds `get_telegram_link` action

## What you must do (external — none of this is in code)

### 1. Database
- [ ] Review the migration, then run it: `supabase db push` (rule 7 — manual only)

### 2. Telegram bot
- [ ] Create a bot via @BotFather, get the token and the bot username
- [ ] Add the bot as an **administrator with "Ban users" permission** to all 9 live channels (SPY, TSLA, META, AAPL, AMZN, CRM, SPCX, MSFT, GOOGL), plus TSM and AMD, which went live after this list was written, and keep it in NVDA so old grants stay removable
- [ ] Get each channel's numeric chat id (e.g. `-1001234567890`) — forward a channel
      post to @userinfobot or use getChat
- [ ] (Optional, for join-request auto-approval) set each channel's invite link to
      "request admin approval"

### 3. Deploy the functions (manual — rule 11)
- [ ] `supabase functions deploy stripe-lifecycle`
- [ ] `supabase functions deploy telegram-bot`
- [ ] `supabase functions deploy member-onboarding` (updated)

### 4. Secrets (Supabase dashboard or `supabase secrets set`)
- [ ] `STRIPE_LIFECYCLE_WEBHOOK_SECRET` — from the new Stripe webhook endpoint (step 5)
- [ ] `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (any random string)
- [ ] `TELEGRAM_CHAT_ID_<TICKER>` for every channel the kick loop walks
      (SPY, TSLA, META, AAPL, AMZN, CRM, SPCX, MSFT, GOOGL, TSM, AMD, and
      legacy NVDA). A missing id is skipped silently at kick time, so an
      unset channel is a channel nobody can be removed from.
- [ ] `TELEGRAM_INVITE_<TICKER>` for the same list. Signum grants MSFT
      since December 18th, 2026, and a member whose invite secret is
      missing simply gets one link fewer, with nothing in the logs.
- [ ] confirm existing: `STRIPE_SECRET_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
      `TELEGRAM_INVITE_<TICKER>`

### 5. Stripe webhook (new endpoint, separate from checkout)
- [ ] Add endpoint → `https://<project-ref>.supabase.co/functions/v1/stripe-lifecycle`
- [ ] Subscribe events: `customer.subscription.deleted`, `customer.subscription.updated`,
      `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`
- [ ] Copy its signing secret into `STRIPE_LIFECYCLE_WEBHOOK_SECRET`

### 6. Register the Telegram webhook
- [ ] `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://<ref>.supabase.co/functions/v1/telegram-bot -d secret_token=<TELEGRAM_WEBHOOK_SECRET>`

### 7. Frontend (still to build)
- [ ] Add a "Connect Telegram" button on the dashboard that calls
      `member-onboarding` action `get_telegram_link` and opens `deepLink`, plus a
      revoked-access banner. (Backend is ready; this is the only remaining code.)

## Test before relying on it
1. Buy → connect Telegram → confirm you can join channels.
2. Cancel the subscription in Stripe → confirm entitlement flips to `revoked` and you
   are removed from the channels (check `bcs_telegram_actions`).

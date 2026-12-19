# Telegram access follows the purchase: state and setup

Audited December 18th, 2026, against the live Bot API, the Supabase secret
names, and the audit tables. The short version: the support bot linked
identities and handed out static links somebody pasted into secrets by hand.
It never minted an invite, because it was not an admin in any channel, so it
also could not have kicked anybody or approved a join request. The code now
does all three properly, and it stays switched off in practice until the bot
gets admin rights. Do not deploy these functions before step 1, or invites
will fail loudly instead of falling back to shared links. That is the design,
but there is no reason to walk into it.

## The four Telegram identities

- `@BlueChip_Signals_Support_Bot` is the member bot. Its token and username
  live in Supabase secrets, its webhook is the `telegram-bot` function, and
  the dashboard Connect button deep-links to it. It was an admin in zero of
  the eleven live channels and zero test channels when this was checked.
- `@bcs_signal_sender_bot` posts signals. It is an admin in all eleven live
  channels with post and manage-chat rights only: `can_invite_users` and
  `can_restrict_members` are both false everywhere. A bot that can post
  cannot invite.
- `@BCSSupport` is a human account, not a bot. It is an admin with full
  rights in CRM, SPCX, MSFT, and GOOGL, and absent from the rest.
- `@Bluechip_Testing_Bot` posts to BCS TESTING. The engine env points both
  `TELEGRAM_CHAT_ID_NVDA` and `TELEGRAM_CHAT_ID_TEST` at that test channel,
  which is fine for a shadow engine and must never be copied into Supabase,
  where the NVDA id is the real channel.

## What the code does now

- A member connects from the dashboard, and the bot mints them a single-use
  invite link per channel their purchase covers, good for a day. Vigil gets
  the one live ticker they chose. Signum gets today's six, MSFT included,
  NVDA not, whatever an older row still stores. A plan checkout does not
  sell yet, Oculus included, falls through to the stored row; nothing here
  invents a roster for it.
- A mint the bot cannot make lands in the function logs and in
  `bcs_telegram_actions` as an error with the ticker on it, and the member
  is told which channel is missing. The shared `TELEGRAM_INVITE_<TICKER>`
  links are gone from the code entirely, including the copy that used to
  ride along in every dashboard state response as an availability flag.
- Join requests are judged per channel. The old check approved anybody who
  held anything, so one Vigil channel bought approval into every channel
  whose link the member could find. It also logged Telegram's refusals as
  "ok", which is where the five phantom approvals in the audit table came
  from.
- A full refund, a cancellation, a final failed payment, a chargeback, or
  an admin deletion removes the member from exactly the channels they were
  granted: today's plan, plus whatever the entitlement and channel-access
  rows remember, so a pre-swap Signum member still comes out of NVDA. A
  missing chat id is a named error row, never a silent skip, and a
  redelivered Stripe event retries the kick instead of returning early.

One limit worth knowing: kicking exactly the granted channels means a seat
somebody got some other way, a forwarded static link from before this
change, is not cleaned up by a refund. Revoking the old static links in
step 4 is what closes that door going forward.

## 1. Give the bot its rights (the blocker, by hand in Telegram)

For each of SPY, TSLA, META, AAPL, AMZN, CRM, SPCX, MSFT, GOOGL, TSM, AMD,
and NVDA, plus BCS TESTING if you want a live test:

- [ ] Channel settings, then Administrators, then Add Admin, then
      `@BlueChip_Signals_Support_Bot`
- [ ] Turn on "Add subscribers" (the Bot API calls it `can_invite_users`;
      minting invite links and approving join requests both need it)
- [ ] Turn on "Ban users", which some clients label "Remove subscribers"
      (`can_restrict_members`; the kick needs it)
- [ ] Leave posting, editing, deleting, and adding admins off. This bot
      handles seats, and the signal sender handles messages.

Verify with `getChatAdministrators` before deploying. Every channel should
list the support bot with both rights true.

Done December 18th, 2026, verified through the live Bot API as the support
bot itself rather than taken on anyone's word: all twelve signal channels
plus BCS TESTING list the bot as administrator with `can_invite_users` and
`can_restrict_members` true and posting, editing, deleting, and promoting
false. It took three rounds. The first check found the bot missing from CRM,
SPCX, MSFT, GOOGL, AMD, and BCS TESTING, with TSLA's invite right and both
of TSM's rights off, so a single check at the end would have missed real
gaps. The live-safe proof then ran in BCS TESTING only: Telegram accepted a
single-use expiring link from the bot, then accepted the revoke and
confirmed the link dead.

## 2. Secrets (done December 18th, 2026)

- [x] `TELEGRAM_CHAT_ID_<TICKER>` for all eleven live channels plus NVDA.
      CRM, SPCX, MSFT, GOOGL, TSM, and AMD were copied from the engine env
      on the VPS without printing them, and each Supabase digest was
      checked against the engine value. NVDA kept its existing real id.
- [x] `TELEGRAM_SUPPORT_BOT_TOKEN`, `TELEGRAM_SUPPORT_BOT_USERNAME`,
      `TELEGRAM_WEBHOOK_SECRET` (all set since June 26th, 2026)
- [ ] After the deploy, delete the six `TELEGRAM_INVITE_<TICKER>` secrets.
      Nothing reads them anymore.

## 3. Deploy the functions (manual, after step 1)

This branch stacks on the Signum MSFT roster swap. The swap landed first
(PR #885, main a3dfc365, migration run and its functions deployed), because
deploying the Telegram versions of the three overlapping functions first
would have let the swap deploy overwrite them. Deploy `telegram-bot`, `stripe-lifecycle`,
`member-onboarding`, and `admin-delete-member`. The versions live on
December 18th, 2026 predated all of this: telegram-bot and stripe-lifecycle
were from September 24th, member-onboarding from December 2nd.

The webhook does not need re-registering. Eight link starts and six join
requests reached the function, so Telegram is already delivering both update
types, and the function still refuses a request without the secret header.

## 4. Retire the static links

- [ ] In each of the old six channels, open the invite links list and revoke
      the shared link that was pasted into secrets. Until that happens the
      link still works for whoever holds it, whatever the code does.
- [ ] Optional, for join-request approval to matter: set channels to
      request admin approval. Single-use links do not need it.

## Test before relying on it

The integration tests in `supabase/functions/tests/telegram_integration_test.ts`
run the real functions against a mock Bot API and a mock PostgREST, so the
mapping is proven without touching a client. The live check that remains is
yours, with your own account:

1. Add the bot to BCS TESTING with both rights, point a test member at a
   channel, connect, and confirm a single-use link arrives and dies after
   one join.
2. Connect as a Signum test member and confirm six links, MSFT among them.
3. Refund that test purchase and confirm the seats are gone and
   `bcs_telegram_actions` shows one kick row per granted channel.

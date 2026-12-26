# Push alerts backend

A second opt-in channel beside Telegram. Telegram stays the signal channel; push is for a member who wants only specific engines on their phone. Nothing here sends until `BCS_PUSH_DISPATCHER_ENABLED` is set, and rollback is that flag.

## How an alert travels

The engine posts its Telegram alert from another repo, then the signal lands in `bcs_signals`. A trigger queues one outbox row for a fresh entry, a TP1 or TP2 touch, or a transition into Closed, and `push_dispatcher.py`, a separate process, claims ready events with skip-locked, asks the database what each subscribed member may receive right now, intersects that with the live eleven and the member's toggles, and sends. Trailing-stop writes queue nothing. A target that only reaches the dispatcher after the row closed finishes unsent, because its banner says "Still open" and the close banner already carries the story. If the dispatcher dies, Telegram members never know and push members get silence.

Entitlement runs fresh on every send through `bcs_push_tickers_for_user()`, a service-role-only twin of `bcs_my_signal_tickers()` that takes a user id and email, because the member function reads `auth.uid()` and a dispatcher has no member token. Nothing cached on a subscription counts. A refund, a demotion, or an expired trial stops pushes on the next event without touching a single subscription row.

## Choices worth knowing

- Default lock screen is the full alert. He designed the set on his real iPhone on December 20th, 2026 and approved it ("Nah keep the first emoji, okay I think we're good to ship"): 🚨 entry, 💸 TP1 and TP2, 💰 TP3, 🛑 every other close, emoji on both sides of a short title. Minimal ("New SPY alert") stays one tap away.
- No preferences row means every entitled engine is on. An empty list means the member turned it all off.
- Push stays subscribable on both the dashboard and the app, but one event buzzes one subscription per member, newest first. The server can't tell two installs are the same phone, so a member with both installed gets one banner instead of two, on the surface they touched last. A dead or exhausted newest falls through to the next; a transient failure holds the rest for the retry. The test button buzzes that same newest surface, so it proves the phone a real alert would reach. A healed rotated endpoint keeps its old rank instead of stealing the slot.
- Entries, TP1, TP2, and closes. The TP triggers watch only their own timestamp column and reuse the same 15 minute freshness window, so a backfill stays quiet.
- Full mode shows the premium move and its per-contract dollars ("$15.55 → $22.75 · +$720") whenever the row carries both premiums. That's the premium difference times 100, the same figure the dashboard shows. When a leg is missing, and old force-close records prove that happens, the banner falls back to the contract and the entry premium and invents nothing. Minimal shows none of it.
- `GET /api/push/config` and the preferences payload carry an extra `sending` boolean, so the dashboard can say alerts aren't sending yet instead of letting someone opt into silence.
- The tap target is `/dashboard.html?alert=<signal id>&symbol=<symbol>`. That deep link didn't exist before this work. The symbol lets the dashboard filter the tape when the alert sits outside the six newest. Keep it relative; the service worker keeps only the path either way.

## Trial dependency

Main has no trials yet. The trial branch writes them as plan `full`, status `active`, with access closing on `trial_ends_at`, so the entitlement function reads that column through `to_jsonb` and works whichever migration lands first. Conversion has to clear `trial_ends_at`, which the trial branch's own RLS check already requires. Trial members are eligible for all eleven, softened by per-engine opt-in. That pick was named to him with the other defaults on December 20th and his answer was "what are we waiting on", so it ships in, and it stays flip-able in the entitlement function if he changes his mind.

## Dispatcher in production, verified December 26th, 2026

The dispatcher is not in Procfile or railway.toml because it does not run on Railway. It runs on the VPS as the systemd unit `bcs-push-dispatcher.service` (`/opt/bcs/backend/push_dispatcher.py --loop`, active since December 21st, claiming every five seconds), and `GET https://api.bcs.ad/api/push/config` answers `configured: true, sending: true`. The unit description still says flag off until phone proof; that text is stale, the process and the flag are live. Audit migration `20261226010000_push_alerts_audit_fixes.sql` (legacy shadow pick grants nothing, claims bounded by freshness not attempt count, claim order by creation) still needs its manual run.

## Deploy, in order

He gave the go on December 20th ("what are we waiting on?" about dashboard.bcs.ad). Handoff: ~/workspace/agents/goldberg/push-alerts-2026-12-20/handoff.md

1. Migrations alone, one transaction each, manual review: `20261220170000_push_alerts.sql` (applied December 20th), then `20261220190000_push_tp_events.sql` for the target kinds and the full default. The second one doesn't touch existing preference rows, so a member who already chose minimal keeps it. Migration history stops in July, so a normal db push isn't safe. The file opens and closes with read-only checks.
2. VAPID keys into backend env. Read the systemd unit (`systemctl cat`), find its `EnvironmentFile`, run `python -m services.webpush --generate-keys` there or paste the pair in by hand, mode 600. Generate once. A new pair orphans every subscription members already made. Leave the dispatcher flag off in the same edit.
3. Backend deploy with the flag off. Production `/opt/bcs/backend/main_flask.py` is missing the `public_snapshot` import main carries, and push adds an import to that same file, so patch the imports surgically or settle public snapshot first. Don't let this deploy answer that question by accident. Install `cryptography` with the rest of `requirements.txt`.
4. Frontend after the backend answers.
5. Test-account proof with the flag still off for real alerts: subscribe, test push, then synthetic rows for entitled live, shadow, unentitled, revoked, and expired-trial shapes. Clean the synthetic rows out after.
6. Flip the flag during market hours with someone watching, and measure the lag against the Telegram alert. That measured number is the only timing claim Canon should ever see.

Env: `BCS_PUSH_VAPID_PUBLIC_KEY`, `BCS_PUSH_VAPID_PRIVATE_KEY`, `BCS_PUSH_VAPID_SUBJECT` (optional), `BCS_PUSH_DISPATCHER_ENABLED`, `BCS_PUSH_POLL_SECONDS` (default 5), `BCS_PUSH_DASHBOARD_URL` (optional, keep relative).

## What's proven and what isn't

`tests/test_push_backend.py` covers the RFC 8291 vector byte for byte, the endpoint allowlist, payload shapes, auth refusal, engine filtering, device caps, test rate limits, dedupe, pruning, retries, and entitlement re-checks at send time. The SQL hasn't run against a real Postgres in this build, since the VM doesn't have one, so the triggers, claims, and entitlement twin need that proof before anyone trusts them. The iPhone legs belong to a real phone: Add to Home Screen, the permission prompt, an Apple push arriving, how full and minimal read on the lock screen, and the tap landing on the alert signed in.

## Canon's wording (ruled December 20th, 2026)

The opt-in screen already carries Canon's exact timing line and disclaimer, and the notification itself stays clean. Canon leaned minimal as the default; the owner's phone verdict on December 20th went full, with dollars on the banner, and that call is his to make. Canon's timing wording didn't change, and the notification still makes no timing claim.

Ship-time lines, not yet on any page:

- Terms: "Dashboard push notifications, where you turn them on, are a secondary convenience channel and don't replace Telegram."
- Refund: "We don't guarantee that an alert on any channel will arrive by a particular time, or that every notification will be delivered, and a late or missed notification doesn't by itself create a right to a refund."
- Pricing and FAQ get a push mention only once it's live and proven. A trial line goes in only if trial members turn out to be eligible.

Don't edit the legal pages ahead of shipping. These lines land with the ship, through Canon's judgment and Goldberg's merge.

# Checkout Functions Deploy

How the pricing sheet's two Edge Functions reach Supabase, and the order the
steps have to happen in. The general rules in `edge-functions-deploy.md` still
apply: deploys are manual, reviewed, and never automatic.

| Function | State before this deploy |
| --- | --- |
| `stripe-checkout-fulfillment` | Live, older version. The new one waits for money to arrive before it grants anything. |
| `create-checkout-session` | New. Nothing answers at its URL yet. |

## The short version

1. Run the SQL constraint check in the Supabase dashboard.
2. Put a fresh token on the VPS.
3. Copy the reviewed `supabase/` tree and the script to the VPS.
4. Dry run, read it, then deploy.
5. Check the Stripe webhook's event list by hand.
6. Do a real purchase deliberately, not by swapping secrets to test mode.

## 1. The SQL first

Open `supabase/migrations/20261218000000_checkout_payment_statuses.sql` in the
Supabase SQL editor. Section 1 only reads. It tells you whether
`bcs_orders.fulfillment_status` and `bcs_provisioning_events.status` sit
behind CHECK constraints, and what those constraints allow.

Section 2 widens a plain status constraint to include `payment_pending` and
`payment_failed`, keeping every value it already allowed. No constraint means
no change. Statuses already allowed means no change. Anything unusual, an
enum or a constraint with an AND in it, stops the block and tells you what to
run by hand instead of guessing.

This goes before the deploy because the new fulfillment writes those two
statuses on every unpaid bank debit. A constraint that rejects them makes the
webhook throw. Stripe redelivers for days, so you could recover, but there's
no prize for shipping into a known failure.

## 2. A fresh token on the VPS

The token at `/root/.supabase_access_token` expired December 9th. Create a new
one scoped to functions, then place it yourself. It should never travel
through chat, a commit, or a shell command that lands in history.

On the VPS, as root, the file wants mode 600:

```bash
chmod 600 /root/.supabase_access_token
```

A functions-scoped token can't run `supabase link`, which is fine. The script
passes `--project-ref loseeckvcgpwdkoasvbu` to every CLI call. That same scope
may stop the Management API from listing secrets. The script handles the 403,
says the names are unknown, and lists what you need to eyeball in the
dashboard instead.

## 3. Copy the code over

The script deploys whatever tree it sits in, so make the copy match the
reviewed commit. From a checkout of that commit:

```bash
ssh bcs-backend 'mkdir -p /home/opc/bcs-checkout/scripts'
rsync -a --delete supabase/ bcs-backend:/home/opc/bcs-checkout/supabase/
scp scripts/deploy-checkout-functions.sh bcs-backend:/home/opc/bcs-checkout/scripts/
```

Nothing in that copy holds a secret. Prices, keys, and the webhook secret live
only in Supabase function secrets.

## 4. Dry run, then deploy

```bash
ssh bcs-backend 'sudo -n bash /home/opc/bcs-checkout/scripts/deploy-checkout-functions.sh'
```

Dry run is the default. It checks the CLI, proves the token works by listing
the project's functions, lists secret names if the token allows it, builds the
throwaway deploy copy, prints the exact deploy commands, and probes the
endpoints as they stand. A 404 from `create-checkout-session` at this stage is
expected. The function isn't live yet.

Read the whole report. When it's clean, or when you understand every warning:

```bash
ssh bcs-backend 'sudo -n bash /home/opc/bcs-checkout/scripts/deploy-checkout-functions.sh --deploy --constraint-checked'
```

`--constraint-checked` is your word that step 1 happened. The script won't
deploy without it, and it won't deploy at all while preflight has failures.

Fulfillment deploys first and the script stops if it fails. That order means
no session the new function creates can land on a webhook that doesn't know
about unpaid debits yet. If you're ever stuck halfway, you're stuck in the
safe half, and re-running is harmless.

Two quirks the script absorbs so you don't have to remember them. The repo's
`config.toml` still has a legacy `[inbucket]` section that CLI 3.5.0 rejects,
so the script renames it to `[local_smtp]` in a throwaway copy and leaves the
repo alone. Fixing the repo file is its own small reviewed change. And when
Docker isn't on the VPS, the script adds `--use-api` if the CLI offers it, so
Supabase does the bundling.

After deploying, the script re-lists the functions and probes both endpoints
strictly:

- `OPTIONS` on `create-checkout-session` with `Origin: https://bcs.ad` should
  return 204 and echo the origin back.
- A bogus session id should return our 404, which proves `STRIPE_SECRET_KEY`
  is present. A 503 names the missing secret.
- `OPTIONS` on fulfillment should return 200.
- An unsigned POST to fulfillment should return 400. If a Stripe secret is
  missing, the error names it, and the script reports the name.

No probe creates a Stripe session or sends a signed event. The probes also
can't prove a key is valid or live-mode, and they can't see a missing
publishable key or price id. Only a real purchase proves those.

## 5. The Stripe webhook event list

The code handles three events. Stripe only sends what the endpoint subscribes
to, and the script can't read your Stripe account, so check the endpoint for
`stripe-checkout-fulfillment` in the Stripe dashboard by hand:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`

Without the async pair, a bank debit that settles two days later grants
nothing. The member paid, the order says `payment_pending` forever, and nobody
gets told. This is the easiest step to skip and the most expensive one to miss.

## 6. The end-to-end purchase

**Don't swap the project's secrets to Stripe test mode.** Function secrets
belong to the whole Supabase project. There's no per-function split and no
staging copy hiding in there. The moment `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, and the price ids point at test mode, the live
`stripe-checkout-fulfillment` and `stripe-lifecycle` webhooks point there too.
Real events fail signature checks or go looking for sessions that don't exist
in test mode, and real money sits unfulfilled until somebody notices. Members
are effectively zero today, which makes this feel safe. It stops being safe
the day the first member exists, and habits formed now are the ones that run
then.

Two shapes are safe:

- **A separate Supabase project** with test-mode secrets and its own Stripe
  test webhook endpoint. More setup, and it's the only place you can honestly
  exercise a declined card, a bouncing debit, and the async pair on demand.
- **A small live purchase you refund**, with the Stripe webhook log and the
  Supabase function logs open while you do it. This proves the real keys, the
  real prices, the real webhook, the welcome email, and the entitlement rows
  in one pass. It can't prove the failure paths.

Whichever you pick, confirm the whole chain, not just the thank-you screen:
the `bcs_orders` row, the `bcs_entitlements` row with the right tickers, the
provisioning event, the welcome email with a working password link, and the
return page's own read of the session.

## Rolling back

Fulfillment is the one that matters. Deploy the previous reviewed commit's
`supabase/` tree with the same script and you're back on the old webhook.
Orders written as `payment_pending` in the meantime stay readable; the old
code just won't act on the async events, so check for those rows by hand
before you walk away.

`create-checkout-session` doesn't need a rollback plan of its own. Take the
pricing sheet off the page and nothing calls it. It also fails closed with a
503 that names the missing secret if the project is ever half-configured.

## December 19th, 2026: Oculus

Oculus went on sale at $7,995 founding lifetime for every live engine. The
order that worked: STRIPE_PRICE_OCULUS first, then migration
20261219210000 alone in one transaction, then the deploy script, then
server proof, then the site. Section 1 of the migration found the one real
gap, bcs_orders.product_key only allowed single_channel and full_bundle,
so shipping the functions first would have made the first paid Oculus
webhook throw after Stripe took the money.

The server proof created a live Oculus session through the deployed
backend at 799500 USD, a $0 session with the 100% promotion code on the
Oculus price, and 400s for full, full_bundle, and hacked price and amount
fields. No session was completed. The $0 promo purchase on the real site
is still the only end-to-end proof, and a real card charge, a decline, 3D
Secure, and bank settlement stay unproven.

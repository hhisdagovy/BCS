# Threat model

One page. Read this before changing auth, checkout, entitlement, signal
data, admin surfaces, or anything that decides who sees what. It names
what we protect, where the trust lines sit, and which existing checks
guard each line. It claims only controls that exist in this repo.
Anything not proven is named as unproven at the bottom.

## Assets

- Member entitlement: which plan a member holds, and which Signal
  Engines that plan covers.
- Telegram access: the private channels entitlement grants.
- The Stripe money path: checkout sessions, webhooks, fulfillment.
- Signal data: live and shadow engine rows, entries, exits, premiums.
- Admin surfaces: staff tools that grant plans and manage members.
- Secrets: service keys, API keys, webhook secrets, database access.

## Trust lines

- The server decides price. The browser sends a plan id and terms
  acceptance, never a price or a product key.
- Entitlement is checked server-side. Row-level security scopes live
  signal rows to the engines a plan covers, and the quote route asks
  the database before it answers. The dashboard lock display is the UI
  half only; calling the API directly gets the same answer.
- The client is never trusted for plan or price. Plan state read in
  the browser decides what renders, not what is served.
- Staff view-as only ever narrows access, and only for staff.
- Admin needs the dual check: a row in the staff table, or an admin
  role on the profile. Edge Functions enforce it server-side. Never
  gate admin logic on one path alone.
- Secrets never live in the repo or the client. Source carries
  `%%PLACEHOLDER%%` tokens, filled at deploy. Service keys stay in
  server environment only. The publishable key in the browser is the
  one intended exception, and it grants nothing by itself.
- Preview picker code never enters source. It lives only in the
  served preview copy. This is enforced by preview tooling outside
  the repo, not by CI. That is a known gap, named below.

## Never reachable

- Another member's data: account, plan, journal, or activity.
- Locked engine numbers, even blurred. A blur over a real number
  still ships the number. A locked engine shows its name, its public
  price chart, and the honest way to get it, nothing more.
- Shadow engine history for members. It is work product, staff only.
- Service keys, webhook secrets, or database credentials from any
  client, page source, or network response.
- Admin actions without the dual check, whatever the client claims.
- Public pages leaking per-symbol signal detail. Public counters are
  aggregate only: no symbol, direction, strike, or premium.

## Attacker shapes

- Scraper: harvests public pages and APIs for signal detail to
  resell or reconstruct the track record.
- Free rider: shares one paid account or Telegram access with people
  who never paid.
- Credential stuffer: replays leaked passwords against member login.
- Price tamperer: edits the checkout request to pay less, or to get
  a higher plan than the one paid for.

## Checks that guard each line

- Secrets: `scripts/check-secrets.sh`, plus the placeholder rule in
  `CLAUDE.md`. Run it before any push that touches config.
- Price and plan tampering: `scripts/test-checkout-contract.mjs`
  proves from source that the browser sends a plan id and the server
  decides price and product. `scripts/smoke-e2e.mjs` runs the flow
  with Stripe stubbed: terms gate the session, no card fields of our
  own. Shared money logic is tested in
  `supabase/functions/_shared/checkout_test.ts`, run in CI.
- Entitlement: `supabase/migrations/20261219000000_bcs_signals_entitlement_rls.sql`
  scopes live rows by plan, tested by
  `supabase/tests/bcs_signals_entitlement_rls_test.sql` and
  `supabase/functions/_shared/entitlements_test.ts`. The dashboard
  half is `assets/js/channel-access.js`; a roster change moves the
  ticker list and the SQL function together.
- Auth gate: `scripts/smoke-e2e.mjs` proves an unauthenticated visit
  to the dashboard redirects to login.
- Copy and proof claims: `scripts/legal-guards.mjs` scans tracked
  files for return guarantees, fake proof, and member page fences.
- Money path design and history: `docs/payment-fulfillment-audit.md`.
  Deploy steps and rollback: `docs/runbooks/checkout-functions-deploy.md`.

## Unproven and gaps

- A real card charge, a decline, 3D Secure, and settlement are
  unproven. Proof so far is test level: stubbed Stripe, contract
  tests, and a zero-dollar promo. Do not cite any check above as
  proof money moved.
- Credential stuffing: no rate limit or lockout policy is recorded
  in this repo. Login relies on the auth provider. Unverified here.
- Account sharing: no concurrent session limit or sharing detection
  is recorded in this repo. Telegram access follows entitlement,
  and removal on non-payment is process, not a proven automation.
- Picker code staying out of source is guarded outside the repo,
  not in CI. A source tree injected by hand would not be caught by
  a repo check.
- This page is the first single threat doc. Before it, these rules
  lived scattered across `CLAUDE.md`, runbooks, and test headers.
  If a control is not named here with a path, treat it as not
  existing until someone proves otherwise and adds it.

# Trade Desk read-only MCP pilot

This is a manually provisioned pilot for active, set-up Bundle members on an
explicit user-ID allowlist. Both the Edge Function and the migration require a
separate deployment. Merging the PR does not turn the pilot on. There is no
broker, trading, journal write, or agent-triggered draft capability.

## Staging rollout

1. Use an isolated Supabase project with a synthetic active Bundle account and
   two test signals. Apply the key-table migration there first. Confirm browser
   and anonymous roles cannot read the table, even for their own user ID.
2. Deploy `trade-desk-mcp` in staging. JWT verification is disabled in the
   gateway because this endpoint accepts two distinct credential types. The
   management path checks a BCS Auth session server-side. The agent path
   checks only an issued, expiring agent key and rechecks membership and ticker
   access for each request. Never use a Supabase service credential with an MCP client.
3. Set `BCS_MCP_UI_ORIGINS` to the exact staging site origin, set
   `BCS_MCP_PILOT_USER_IDS` to the staging account's Auth UUID, then set
   `BCS_MCP_ENABLED=true`. An absent flag or empty allowlist denies all MCP access.
4. Sign into staging, open Settings → Connections and create a key.
   In an MCP client that supports custom Authorization headers, use the shown
   endpoint with Streamable HTTP and header `Authorization: Bearer <key>`.
   Test both tools, then disconnect and confirm the same key receives HTTP 401.
   Test a disabled entitlement, an excluded ticker, and a different member.
   Do not send the key to an agent chat or put it in a URL.
5. Before expanding beyond staging, verify edge rate limits, audit records,
   the broker-free policy, and the supported client list. OAuth discovery and
   browser consent are a later integration, not supported by this pilot.

Keys are only shown at issuance, are stored as a SHA-256 digest, expire after
seven days, and are replaced when a new key is issued. The kill switch is
`BCS_MCP_ENABLED=false`. Removing a user from the allowlist cuts off their
access; reconnecting after a deliberate key revocation requires a new key.

## Local proof

```sh
deno check --node-modules-dir=none supabase/functions/trade-desk-mcp/index.ts
deno test --node-modules-dir=none --allow-env supabase/functions/_shared/trade-desk-mcp_test.ts
```

The local test runs the real MCP client and web-standard Streamable HTTP
handler against an in-memory fixture. It does not verify a hosted project or
apply any migrations.

## New-signal alerts (separate staged rollout)

Agent key and alert controls live in **Settings → Connections**. Trade Desk
links there. The key still grants reads only: alerts never submit orders and
are not MCP tool calls. This pilot supports one operator-approved HTTPS relay
for one allowlisted member. No member-supplied destinations or redirects.
The existing MCP enable switch remains off by default.

1. In isolated staging, apply the key migration and the alert migration before
   deploying the updated Edge Function. Use a synthetic account and data only.
2. In addition to the existing MCP config, set `BCS_ALERT_USER_ID` to the
   pilot member's Auth UUID and `BCS_ALERT_WEBHOOK_URL` to their approved relay
   endpoint. Use a separate, random secret of at least 32 characters for each
   of `BCS_ALERT_SIGNING_SECRET` and `BCS_ALERT_DISPATCH_TOKEN`. Only the
   operator sets the relay address, after verifying control and recipient.
3. Set up a once-a-minute scheduler to POST to the same Edge Function's
   `/dispatch` subpath with the dispatch token as its Bearer credential. Use
   a staging scheduler secret store. Do not put any token in URLs or source
   control. A member must create a key and explicitly enable **New signal
   alerts**. Without that opt-in, inserts never create deliveries.
4. Insert a fresh open synthetic signal after opting in. Verify the relay gets
   a signed notification for the allowed ticker, but not a forbidden ticker,
   a historical import, or an update to an existing signal. Turn alerts off
   or disconnect and verify no queued alerts are sent on the next run.

Payload: `type` (`bcs.signal.created`), `eventId`, `signalId`, and
`ticker`. No member identity, credentials, or order data are sent. Validate
`X-BCS-Signature` as hex HMAC-SHA256 over the exact
`X-BCS-Timestamp + "." + raw body`, prefixed with `v1=`. Compare in constant
time, reject timestamps outside a short replay window, and deduplicate on the
event ID (also sent as `Idempotency-Key`). A receiver can then read the signal
over MCP. Respond 2xx only after safely accepting the event. Delivery is
best-effort with up to five attempts while the notification is fresh; network
failures can cause duplicates. Dispatch returns counts, not signal details.

Dispatch rechecks current key validity and ticker access before each delivery.
Disabling alerts, disconnecting, or replacing the key invalidates queued
alerts; an already in-flight request cannot be recalled. To roll back, stop
the scheduler and unset the alert relay config. Turn the member's opt-in off
before changing relay ownership, then require fresh consent. No hosted
scheduler, relay, or production enablement is included in this PR.

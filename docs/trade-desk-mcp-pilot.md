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
4. Sign into the staging Trade Desk, select Connections and create a key.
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

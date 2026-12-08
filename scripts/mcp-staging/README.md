# BCS MCP staging proof

This local staging harness is **synthetic-only**. It is not a hosted server,
does not use Supabase or any account, and is not deployed with the site.
It has one read-only tool, `get_signal`. The example member can see the
synthetic SPY signal, not the AAPL fixture.

```sh
npm ci --prefix scripts/mcp-staging --ignore-scripts
npm --prefix scripts/mcp-staging test
```

The test starts the actual server over MCP stdio using the official SDK,
lists tools, reads the allowed fixture, and confirms forbidden and missing
signals look alike. A local MCP host can run `node scripts/mcp-staging/server.mjs`
from the repository root with the same installed dependencies.

Use the existing Trade Desk plan to keep a member-reviewed snapshot separate
from the signal's changing outcomes. The future remote service must use
authenticated Streamable HTTP, current member entitlements, user-visible
scopes and revocation, and an audit trail. Do not expose this fixture harness
as the production service. No broker access or trade submission is implemented.

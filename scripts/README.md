# scripts/

Local development helper:

```bash
node scripts/serve-local.mjs
```

This starts a static server with GitHub Pages-style extensionless routes, so URLs like `/track-record`, `/roadmap`, and `/pages/signals/spy-signal` resolve to their `.html` files locally.

One-off Node scripts for Firestore export, Auth import, and entitlement backfill were removed after cutover. Use **Supabase SQL Editor** and **`docs/`** instead (see `docs/supabase-auth-cutover.md`, `docs/sql/`).

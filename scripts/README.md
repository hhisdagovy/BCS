# scripts/

## Local server (required for Supabase auth)

```bash
node scripts/serve-local.mjs
```

Default: `http://127.0.0.1:8000`. Extensionless routes work (`/dashboard` → `dashboard.html`).

### Why auth fails on localhost

1. **Do not open `file://` pages.** ES modules and Supabase need `http://127.0.0.1:PORT/...`.
2. **Use one origin consistently.** `localhost` and `127.0.0.1` are different sites; sessions do not carry over. Pick one and stick to it.
3. **Root `.env` must exist** with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. `serve-local.mjs` exposes only those two keys at `/.env` for `supabase-browser.js` (never the service role key).
4. **Supabase dashboard allow-list** (cloud project → Authentication → URL configuration):
   - Add redirect URL: `http://127.0.0.1:8000/**` (match your actual port)
   - If you use `localhost`, also add `http://localhost:8000/**`
   - Password reset / magic links use `window.location.origin`; the port must match what you browse.

`python3 -m http.server` can work but previously served the **full** `.env` (including service role). Prefer `serve-local.mjs`.

One-off Node scripts for Firestore export, Auth import, and entitlement backfill were removed after cutover. Use **Supabase SQL Editor** and **`docs/`** instead (see `docs/supabase-auth-cutover.md`, `docs/sql/`).

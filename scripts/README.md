# scripts/

## Local server (required for Supabase auth)

```bash
node scripts/serve-local.mjs
```

Default: `http://127.0.0.1:8000`. Extensionless routes work (`/dashboard` → `dashboard.html`).

### Why auth fails on localhost

1. **Do not open `file://` pages.** ES modules and Supabase need `http://127.0.0.1:PORT/...`.
2. **Use one origin consistently.** `localhost` and `127.0.0.1` are different sites; sessions do not carry over. Pick one and stick to it.
3. **Root `.env` must exist** with at least:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (auth; exposed at `/.env` for `supabase-browser.js` only — never the service role key)
   - `FINNHUB_API` (dashboard quotes, earnings, signal-channel sparklines)
   - `TWELVE_DATA_API` (market pulse)
   - Optional: `POLYGON_API_KEY`, `ALPHA_VANTAGE_KEY`, `BLS_API_KEY` for other pages

   `serve-local.mjs` injects `assets/js/config.js` from `.env` at request time (same placeholders as the GitHub Actions deploy step). Without those keys you will see `token=%%FINNHUB_API%%` and HTTP 401s in the network tab.
4. **Supabase dashboard allow-list** (cloud project → Authentication → URL configuration):
   - Add redirect URL: `http://127.0.0.1:8000/**` (match your actual port)
   - If you use `localhost`, also add `http://localhost:8000/**`
   - Password reset / magic links use `window.location.origin`; the port must match what you browse.

`python3 -m http.server` serves raw `config.js` placeholders → Finnhub/Twelve Data return **401**. Use `serve-local.mjs` only for dashboard work.

### First-time API key setup

```bash
node scripts/sync-api-env.mjs   # copies missing keys from deployed config.js into .env
node scripts/serve-local.mjs
```

Open `http://127.0.0.1:8000/dashboard.html` (or whatever port the server prints).

One-off Node scripts for Firestore export, Auth import, and entitlement backfill were removed after cutover. Use **Supabase SQL Editor** and **`docs/`** instead (see `docs/supabase-auth-cutover.md`, `docs/sql/`).

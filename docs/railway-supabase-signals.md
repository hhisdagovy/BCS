# Railway backend → Supabase `bcs_signals`

The Flask app in `backend/main_flask.py` (deployed on Railway) mirrors new signals into **`public.bcs_signals`** using the **Supabase service role key** (server-side only — never expose it in the browser).

## What was wired

| Piece | Behavior |
|--------|------------|
| **Telegram webhook** / **`POST /api/signals/new`** / **admin “Post signal”** | Writes **`bcs_signals` only** (Supabase). Returns `signal_id` = `external_id` UUID. SQLite removed (Phase B/C, Jul 2026). |
| **`GET /api/signals/latest`** | Retired December 19th, 2026. It answered anyone with live rows; members read the table under entitlement RLS instead. |
| **Railway admin `/admin/manage-signals`** | Lists / edits / deletes rows in **`bcs_signals`** (UUID in URLs). |
| **Member site** | Already reads history via Supabase anon + user JWT (`bcs_signals` RLS). New rows from Railway appear there automatically. |

Each row sets **`external_id`** = a UUID generated at ingest time (stable across retries; used by VPS `trade_id` context matching when aligned).

## Railway environment variables

Add these in the Railway service (same project as your Supabase database):

1. **`SUPABASE_URL`** — Project URL, e.g. `https://xxxx.supabase.co`  
   (Settings → API → Project URL)

2. **`SUPABASE_SERVICE_ROLE_KEY`** — **service_role** secret (Settings → API → service_role).  
   - Used only on the server.  
   - Bypasses RLS — required for the backend to insert/update/delete without a user session.

3. **Redeploy** after changing env vars so `pip install` picks up `supabase` from `backend/requirements.txt`.

## Local development

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export SUPABASE_URL="https://xxxx.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="eyJ..."
python main_flask.py
```

Without the two variables, signal ingest and the quote access check fail closed — set both vars on Railway and for local backend dev.

## Database

Table **`public.bcs_signals`** is defined in `supabase/migrations/20260324_bcs_public_site_tables.sql`. No extra migration is required for Railway writes: the **service role** bypasses RLS.

## Operational checklist

- [ ] Set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` on Railway  
- [ ] Redeploy backend (`requirements.txt` includes `supabase`)  
- [ ] Send a test signal (Telegram or admin post) and confirm a new row in **Table Editor → bcs_signals**  
- [ ] Confirm the logged-in **dashboard** shows the signal via existing Supabase reads  

## Historical note

Legacy data that only existed in old SQLite files is **not** auto-imported. One-time backfill: export CSV / script `INSERT` into `bcs_signals`, or run a small migration job.

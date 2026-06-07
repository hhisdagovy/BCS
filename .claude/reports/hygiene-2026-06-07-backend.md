# Code Hygiene Report — backend — 2026-06-07

**Section scanned:** `backend/main_flask.py` (1863 lines)
**Files read:** 1
**Scanned at:** 17:25 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 4     |
| HIGH     | 2     |
| MEDIUM   | 1     |
| **Total**| **7** |

---

## Issues

### [CRITICAL-001] DELETE /api/signals/\<signal_id\> route has no auth guard
**File:** `backend/main_flask.py:486`
**Problem:** The route `DELETE /api/signals/<signal_id>` has no `@admin_required` decorator and no session check. Any unauthenticated HTTP client can delete any signal by ID.
**Impact:** Any external actor can silently wipe individual production signals from both Supabase and SQLite.
**Fix:** Add `@admin_required` decorator on line 486 (one line before `def delete_signal(signal_id):`). Automatable.

---

### [CRITICAL-002] DELETE /api/signals/all route has no auth guard
**File:** `backend/main_flask.py:512`
**Problem:** The route `DELETE /api/signals/all` has no `@admin_required` decorator. Any unauthenticated HTTP client can issue a single request to wipe every signal in both Supabase and SQLite.
**Impact:** Single unauthenticated request destroys the entire signal history for all members.
**Fix:** Add `@admin_required` decorator on line 512 (one line before `def delete_all_signals():`). Automatable.

---

### [CRITICAL-003] Hardcoded admin password committed to source
**File:** `backend/main_flask.py:704` (also printed at line 1860)
**Problem:** The admin login check hardcodes the password literal `'Pumrvb12!'` in source code. The same password is printed to stdout at startup via `print("🔑 Password: Pumrvb12!")` (line 1860). Anyone with repo read access has the admin password.
**Impact:** Full admin panel access (signal management, demo accounts, signal deletion) is compromised for anyone who can read the source. The password also appears in Railway deployment logs.
**Fix:** Move to env var. Replace `if password == 'Pumrvb12!':` with `if password == os.environ.get('ADMIN_PASSWORD', ''):`. Remove the startup print. Set `ADMIN_PASSWORD=Pumrvb12!` (or a new rotated value) in Railway env vars **before** deploying the code change. **Requires Hamza review — manual-only.**

---

### [CRITICAL-004] POST /api/signals/new route has no auth guard
**File:** `backend/main_flask.py:363`
**Problem:** `POST /api/signals/new` creates signals with no authentication. No session check, no secret token, no API key. The route is not referenced in any frontend HTML or JS file in the repo — its only callers would be external scripts.
**Impact:** Any external actor can create arbitrary fake signals that appear in member dashboards.
**Fix:** If this endpoint is intentionally called by an authenticated external service, add a shared secret header check (matching a Railway env var). If it is no longer needed (Telegram webhook handles all ingestion), remove it. **Requires Hamza review — manual-only** (need to confirm whether any external bot scripts call this path).

---

### [HIGH-001] Flask session secret key is hardcoded in source
**File:** `backend/main_flask.py:22`
**Problem:** `app.secret_key = 'bluechip-signals-secret-key-change-in-production'` — the string is literal in source. Anyone with repo access can forge session cookies for the Flask admin panel.
**Impact:** Session cookie forgery allows bypassing `@admin_required` on all admin routes.
**Fix:** `app.secret_key = os.environ.get('FLASK_SECRET_KEY', '')` and set `FLASK_SECRET_KEY` to a cryptographically random value in Railway env vars **before** deploying. **Requires Hamza review — manual-only (Railway env var must be set first).**

---

### [HIGH-002] Duplicate edit routes serving same entity via two datastores
**File:** `backend/main_flask.py:903` (SQLite) and `backend/main_flask.py:1020` (Supabase)
**Problem:** Two separate edit routes exist for signals: `edit_signal` (line 903, SQLite, `/admin/edit-signal/<int:signal_id>`) and `edit_supabase_signal` (line 1020, Supabase, `/admin/manage-signals/<uuid:doc_id>/edit`). Both use the same HTML template but write to different datastores. The SQLite route omits `signal_title` from its UPDATE statement while the Supabase route does not include it either — but the Supabase route is the production path. The SQLite route has weaker data model coverage.
**Impact:** Edits made via the SQLite route are lost on every Railway deploy (SQLite resets). The two UIs can diverge from each other, creating confusion about which is authoritative.
**Fix:** Deprecate `edit_signal` (SQLite) in favor of `edit_supabase_signal`. Remove the SQLite edit route and any links to `/admin/edit-signal/<id>`. **Requires Hamza review — business decision on whether legacy SQLite edit path is still needed.**

---

### [MEDIUM-001] print() used throughout instead of app.logger
**File:** `backend/main_flask.py:34,38,41,120,231,233,235,255,443,766`
**Problem:** 10 `print()` calls are used for operational logging. Flask provides `app.logger` with proper log levels. Print output goes to Railway's stdout without log-level filtering.
**Impact:** Cannot distinguish errors from info messages in log aggregators. No log-level filtering possible. Low operational visibility.
**Fix:** Replace `print(...)` with `app.logger.info(...)` or `app.logger.error(...)` as appropriate. Net delta: ~10 lines changed. Low priority — fix alongside any other backend work.

---

## Investigated, Not Flagged

- `CORS(app, resources={r"/api/*": {"origins": "*"}})` — open CORS on `/api/*`. This is intentional for the frontend to call the API from GitHub Pages. Not flagged.
- `GET /api/signals/latest` — returns signal data publicly. Intentional — member dashboard fetches this client-side. No user-specific data exposed.
- `GET /api/fred/rate` and `GET /api/fred/calendar` — FRED_API_KEY loaded from env (`os.environ.get`). Clean. Not flagged.
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` — loaded from env only (lines 28-29). Clean.
- `TELEGRAM_WEBHOOK_SECRET` — loaded from env and checked on every webhook call (lines 618-621). Clean.
- `admin_required` decorator — correctly checks `session.get('admin_logged_in')`. Used correctly on all `/admin/*` routes. The issue is the session can be forged due to the weak secret key (HIGH-001).
- `_iter_supabase_auth_users` — only called from `@admin_required` routes. Not dead.
- `_find_supabase_user_by_email` — only called from `demo_accounts()` which is `@admin_required`. Not dead.
- `parse_tp_message`, `parse_close_message`, `parse_signal_message` — all called within `telegram_webhook`. Not dead.

---

## Status of Known Issues

| Issue | Status |
|-------|--------|
| Unauthenticated DELETE /api/signals/\<id\> | **STILL PRESENT** (line 486) |
| Unauthenticated DELETE /api/signals/all | **STILL PRESENT** (line 512) |
| Hardcoded Flask secret key | **STILL PRESENT** (line 22) |
| Duplicate edit routes (SQLite + Supabase) | **STILL PRESENT** (lines 903, 1020) |

---

## Next Scan

Next scheduled section: `js` on Monday (2026-06-08).

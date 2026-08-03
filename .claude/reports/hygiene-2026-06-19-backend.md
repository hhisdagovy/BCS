# Code Hygiene Report — BACKEND — 2026-06-19

**Section scanned:** `backend/main_flask.py` (+ `backend/requirements.txt`, `backend/Procfile` for context)
**Files read:** 3 (main_flask.py read in full — 1969 lines)
**Scanned at:** 23:08 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 1 |
| **Total**| 2 |

All four previously-tracked known issues are confirmed RESOLVED (see Status table). The two findings below are a single root-cause class: secrets that default to an empty string and therefore fail **open** on misconfiguration.

---

## Issues

### [HIGH-001] Auth secrets default to empty string → fail-open on missing env var
**File:** `backend/main_flask.py:38`, `backend/main_flask.py:892`
**Problem:** Two security-critical secrets fall back to an empty string when their env var is unset:
- Line 38: `app.secret_key = os.environ.get('FLASK_SECRET_KEY', '')`. An empty Flask secret key signs session cookies with an empty key, making the `admin_logged_in` session flag trivially forgeable by anyone.
- Line 892: `if password == os.environ.get('ADMIN_PASSWORD', '')`. If `ADMIN_PASSWORD` is unset, submitting an empty password authenticates as admin.

If a deploy ever boots without these two env vars set, the entire admin panel (post/edit/delete signals, demo-account control) is open: empty password logs in, and the resulting session is forgeable anyway. The app starts silently instead of refusing to run. Contrast this with `create_signal` (line 548-549), which deliberately fails **closed** — `if not api_key or ...` returns 401 when `SIGNAL_API_KEY` is empty. The admin path uses the weaker pattern.
**Impact:** A single missing Railway env var converts the admin panel from password-gated to wide open, with forgeable sessions. Data-deleting routes (`DELETE /api/signals/all`, `/admin/manage-signals/<id>/delete`) sit behind exactly this gate.
**Fix:** Fail closed on missing secrets. At startup, if `FLASK_SECRET_KEY` is empty, raise on boot (e.g. `app.secret_key = os.environ['FLASK_SECRET_KEY']` or an explicit `raise RuntimeError`). In `admin_login`, reject empty/unset `ADMIN_PASSWORD`: `expected = os.environ.get('ADMIN_PASSWORD', ''); if not expected or password != expected: <fail>`. This is a security/auth change touching live login — requires Hamza review before merge.

---

### [MEDIUM-001] Telegram webhook auth check is skipped when the secret env var is unset
**File:** `backend/main_flask.py:806-810`
**Problem:** `telegram_webhook` only verifies the `X-Telegram-Bot-Api-Secret-Token` header when `TELEGRAM_WEBHOOK_SECRET` is set (`if webhook_secret:`). If the env var is unset, the check is bypassed entirely and any unauthenticated POST can inject signals via `insert_signal` (which writes to both SQLite and Supabase `bcs_signals`). This is the same fail-open class as HIGH-001 but on the signal-ingest path, and it diverges from the safer fail-closed pattern used by `create_signal` (line 549).
**Impact:** On a deploy where the webhook secret is not configured, an attacker who knows the route can post fabricated signals to the member-facing history and the public track record. Conditional on misconfiguration, not exploitable while the env var is set.
**Fix:** Fail closed: treat a missing `TELEGRAM_WEBHOOK_SECRET` as "reject all" rather than "allow all". Mirror the `create_signal` pattern — `if not webhook_secret or incoming != webhook_secret: return 401`. Security-relevant; bundle with HIGH-001 for Hamza review.

---

## Investigated, Not Flagged

- **`DELETE /api/signals/<signal_id>` (line 672-673)** — has `@admin_required`. Known CRITICAL from prior cycle confirmed RESOLVED.
- **`DELETE /api/signals/all` (line 699-700)** — has `@admin_required`. Known CRITICAL confirmed RESOLVED.
- **Flask hardcoded secret key** — line 38 now reads from `FLASK_SECRET_KEY` env; the literal `'bluechip-signals-secret-key-change-in-production'` is gone. Known HIGH confirmed RESOLVED. (The empty-string fallback is a separate, weaker residual — see HIGH-001.)
- **Duplicate edit routes (SQLite `edit_signal` vs Supabase `edit_supabase_signal`)** — only `edit_supabase_signal` (line 1132) now exists; the SQLite `edit_signal` route is gone. No duplicate. Known HIGH confirmed RESOLVED.
- **`create_signal` (line 546-549)** — `X-Api-Key` check fails closed (`if not api_key or ...`). Correct pattern; not flagged.
- **`/api/agents/run-production-ready` (line 366)** — guarded by `_require_agents_staff()`, which enforces the full dual check (`bcs_site_staff` table OR `profiles.role` in admin/staff/owner/super_admin) via `_supabase_staff_from_token`. Correct. Not flagged.
- **`print()` statements (lines 1965-1967)** — inside the `if __name__ == '__main__'` dev block only. Production runs via gunicorn (`Procfile`), so this block never executes in prod. Net impact under 5 lines, dev-only. Not flagged.
- **Supabase + SQLite dual-write in `insert_signal` / `update_signal_status`** — intentional design (SQLite resets on Railway deploy; Supabase is the durable store). Both write paths share the same parsed input; no weaker-validation duplicate. Not flagged.
- **`CORS(app, ..., {"origins": "*"})` (line 39)** — wide-open CORS, but scoped to `/api/*` which are either key-guarded (signals/new), admin-session-guarded (deletes), or public read (latest, fred). No credentialed cookie API is exposed cross-origin. Not a concrete bug; not flagged.
- **`requirements.txt` / `Procfile`** — clean, no concerns.

---

## Status of Known Issues

| Issue | Status |
|-------|--------|
| Unauthenticated DELETE /api/signals/<id> | RESOLVED (has `@admin_required`, line 673) |
| Unauthenticated DELETE /api/signals/all | RESOLVED (has `@admin_required`, line 700) |
| Hardcoded Flask secret key | RESOLVED (env var, line 38) — residual empty-default tracked as HIGH-001 |
| Duplicate edit routes (SQLite + Supabase) | RESOLVED (SQLite `edit_signal` removed; only `edit_supabase_signal` remains) |

---

## Next Scan

Next section in checklist (cycle 2, after `backend`): `edge` (`supabase/functions/`).

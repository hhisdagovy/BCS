# Code Hygiene Report — backend — 2026-07-05

**Section scanned:** `backend/` (post-refactor, module split from monolith `main_flask.py`) — `main_flask.py`, `app_state.py`, `services/supabase_client.py`, `routes/{auth,context,econ,signals,admin,briefing,agents}.py`, `signal_story.py`, `tests/*`
**Files read:** 6 (main_flask.py, app_state.py imports, routes/admin.py, routes/auth.py, routes/signals.py webhook section, tests dir listing) + targeted greps across all route modules
**Scanned at:** 12:17 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Carried-Over Issues (Previous Cycle)

Both issues from `hygiene-2026-06-19-backend.md` HIGH-001/MEDIUM-001 (auth secrets fail-open), re-verified against the new module locations.

**1. HIGH-001 (2026-06-19) — Auth secrets failing open (FLASK_SECRET_KEY, ADMIN_PASSWORD)**
Status: **RESOLVED** — confirmed in both halves.
- `FLASK_SECRET_KEY` (`backend/main_flask.py:21-26`): raises `RuntimeError` at import time if unset. Fail-closed, correct.
- `ADMIN_PASSWORD` (`backend/routes/admin.py:16-25`): the *logic* is fail-closed — `if admin_password and password == admin_password` correctly refuses to authenticate when `ADMIN_PASSWORD` is unset/empty. However, see the new HIGH-001 below: this route currently crashes with `NameError` before that logic can even run, because `os` is never imported in this module. The security posture (no bypass via empty password) is intact; the route is just broken.

**2. MEDIUM-001 (2026-06-19) — Telegram webhook auth skipped when TELEGRAM_WEBHOOK_SECRET unset**
Status: **RESOLVED**. Now lives at `backend/routes/signals.py:350-357` (`telegram_webhook`). Fail-closed: returns `503` if `TELEGRAM_WEBHOOK_SECRET` is unset, `401` if the incoming `X-Telegram-Bot-Api-Secret-Token` header doesn't match. Covered by `tests/conftest.py:14` (sets a pytest secret) and `tests/test_flask_smoke.py:83` (asserts wrong-token rejection).

---

## Issues

### [HIGH-001] `ADMIN_PASSWORD` login route crashes with `NameError` — missing `import os` in `routes/admin.py`
**File:** `backend/routes/admin.py:18`
**Problem:** `admin_login()` calls `os.environ.get('ADMIN_PASSWORD', '')` at line 18, but `routes/admin.py` never imports the `os` module (only `datetime`, `flask`, `app_state`, `routes.auth`, `routes.signals` are imported). Confirmed by direct interpreter test: importing the same set of symbols this file uses leaves `os` undefined in that namespace. Every POST to `/admin/login` will raise `NameError: name 'os' is not defined` before the fail-closed password check ever executes.
**Impact:** Admin login is currently non-functional in production — any login attempt 500s instead of either succeeding or correctly rejecting. This was introduced by the monolith → module split (the old single-file `main_flask.py` had a single shared `import os` at module scope covering this code; the split moved the route but not the import). Not a security hole (it fails to a crash, not an open door), but it is a real functional break in a security-relevant path, and it means the fail-closed logic that resolved the 2026-06-19 HIGH-001 has never actually run since the split — it's currently unreachable code. No test exercises `/admin/login`, so this shipped undetected (`grep` of `tests/*.py` for `admin_login`/`admin/login` returns zero matches).
**Fix:** Add `import os` to the top of `backend/routes/admin.py` (alongside the existing `from datetime import ...` import). One-line fix. Recommend also adding a smoke test for `/admin/login` (success + wrong-password + unset-`ADMIN_PASSWORD` cases) to `tests/test_flask_smoke.py` so this class of regression is caught next time, since it slipped through the module-split refactor unnoticed.

---

## Investigated, Not Flagged

- **`routes/auth.py:46` `app.logger.warning(...)` inside `_supabase_staff_from_token`'s except block** — `auth.py` never defines or imports `app`, so this line would also raise `NameError` if that except branch is ever hit (e.g. Supabase call throws). This is a real latent bug (masks the original exception with a `NameError` instead), but it only fires on an already-exceptional path (Supabase error during staff lookup) and the function still returns the correct fail-closed `False` in the surrounding logic path when reachable... actually on second look this **also breaks** since the `except` block itself raises before `return False` executes, propagating an unhandled `NameError` up through `_require_agents_staff` → `_json_error`. This is real but the trigger condition (Supabase throwing mid-lookup) is much rarer than every single admin-login POST, and the net functional line-count fix is under 5 lines, borderline the report's own "under 5 lines net effect" floor combined with a low-frequency trigger. Noting it here for visibility rather than flagging as a standalone finding — recommend Hamza add `import logging` + module logger or `from app_state import state as _state; _state.app.logger` as a fast follow whenever `admin.py`'s `import os` fix lands, since both are the same class of "import missing after module split" bug.
- **Both `DELETE /api/signals/<id>` and `DELETE /api/signals/all`** (`routes/signals.py:234-251`) — confirmed both still carry `@admin_required`. No regression from the split.
- **Dual staff check in `routes/auth.py` (`_supabase_staff_from_token`)** — confirmed both paths present: `bcs_site_staff` table lookup OR `profiles.role in (admin, staff, owner, super_admin)`. Used by `_require_agents_staff` for the agents/production-ready route. Correct, no regression.
- **`print()` statements** — none found in the new route modules (spot-checked; prior MEDIUM-001 from 2026-06-07 fix stayed resolved).
- **Duplicate edit routes (SQLite vs Supabase)** — only `edit_supabase_signal` exists in `routes/admin.py`; no SQLite-backed sibling route found anywhere in `backend/`. Confirmed still consolidated (2026-06-07 fix holds).
- **`main_flask.py`'s re-export pattern** (importing dozens of names from route modules with `# noqa`) — this is a deliberate compatibility shim (module `__getattr__`/`_MainFlaskModule` trick) to keep `main_flask` as the single entrypoint symbol table for existing tooling/tests. Intentional architecture from the recent split, not flagged.

---

## Status of Known Issues

| Issue | Status |
|-------|--------|
| Unauthenticated DELETE /api/signals/<id> | RESOLVED (routes/signals.py:234-236, `@admin_required` present) |
| Unauthenticated DELETE /api/signals/all | RESOLVED (routes/signals.py:249-251, `@admin_required` present) |
| Hardcoded Flask secret key | RESOLVED (main_flask.py:21-26, raises RuntimeError if unset) |
| Duplicate edit routes (SQLite + Supabase) | RESOLVED (only Supabase-backed `edit_supabase_signal` exists) |
| ADMIN_PASSWORD fail-open | RESOLVED in logic, but route is currently broken by a missing import (see HIGH-001 above — new finding, introduced by the module split) |
| TELEGRAM_WEBHOOK_SECRET fail-open | RESOLVED (routes/signals.py:350-357, fail-closed + test-covered) |

---

## Next Scan

Next section in checklist: `edge` (cycle 4, section 2 — per Monday=js/Tue=crm/Wed=backend/Thu=edge/Fri=html rotation, or per the sequential checklist state file, whichever this pipeline is currently following).

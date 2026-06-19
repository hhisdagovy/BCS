# Fix Summary — backend — 2026-06-19

**Hygiene report:** `.claude/reports/hygiene-2026-06-19-backend.md`
**Branch:** `fix/hygiene-2026-06-19` (cut from `origin/main`)
**Auto-fixed:** 2 issues (1 HIGH, 1 MEDIUM)
**Flagged for manual action:** 0 code changes; 1 pre-merge verification (Railway env vars)

---

## Context

First section of hygiene cycle 2. Both findings were fail-open security holes in
`backend/main_flask.py`. Because they are security/auth, they were surfaced to the
owner first (front-door: security/auth parks for a human). Owner approved
implementing all three fail-closed fixes on a branch + PR, and confirmed the
three Railway env vars are set, so fail-closed is safe to merge after review.

---

## Fixed

### [HIGH-001] Auth secrets defaulted to empty string → fail-open

**`main_flask.py:38`** — `FLASK_SECRET_KEY` defaulted to `''`. An empty signing
key makes the `admin_logged_in` session cookie forgeable.
Fix: read the value, **raise `RuntimeError` on boot if empty** (fail closed).

**`main_flask.py:892`** — admin login compared the submitted password directly to
`os.environ.get('ADMIN_PASSWORD', '')`. With the env var unset, an empty submitted
password authenticated as admin.
Fix: `if admin_password and password == admin_password` — reject all logins when
`ADMIN_PASSWORD` is unset/empty.

### [MEDIUM-001] Telegram webhook auth skipped when secret unset

**`main_flask.py:806-810`** — the webhook only checked the secret-token header
`if webhook_secret:`. With `TELEGRAM_WEBHOOK_SECRET` unset, any unauthenticated
POST could inject signals into SQLite + Supabase `bcs_signals`.
Fix: return `503` when the secret is unset (fail closed), then `401` on mismatch.

---

## Requires Manual Action (pre-merge)

Fail-closed means the app depends on these Railway env vars being present:

- [x] `FLASK_SECRET_KEY` set (owner-confirmed) — else the app refuses to boot
- [x] `ADMIN_PASSWORD` set (owner-confirmed) — else admin login is disabled
- [x] `TELEGRAM_WEBHOOK_SECRET` set (owner-confirmed) — else the webhook rejects all calls

Owner confirmed all three are set, so merging is safe.

---

## Validation

- `python3 -m py_compile backend/main_flask.py` → OK
- Grep confirms no fail-open default remains for `FLASK_SECRET_KEY` or `ADMIN_PASSWORD`.

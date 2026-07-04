# SQLite → Supabase Cutover Audit — 2026-07-03

Scope: all 9 `sqlite3.connect('signals.db')` sites in `backend/main_flask.py`.
Goal: make `public.bcs_signals` the sole write path. No code changed in this PR.

## Headline findings

1. **Supabase is already the de-facto primary.** Every hot path is
   Supabase-first with SQLite as fallback or best-effort mirror. The
   `update_signal_status` docstring says it outright: "Supabase is the primary
   store; SQLite is best-effort (it resets on every Railway deploy)."
2. **SQLite is not durable in production today.** Railway's filesystem is
   ephemeral; `signals.db` is recreated empty on every deploy. Any belief that
   SQLite is a safety net is already false. Cutover removes dead weight, it
   does not remove protection.
3. **One external unknown blocks full removal** (question for Hamza below).

## Site inventory

| # | Line | Function | Op | Supabase twin | Cutover action |
|---|------|----------|----|---------------|----------------|
| 1 | :69 | `init_db()` (called at import, :115) | CREATE TABLE | n/a (schema in migrations) | Delete with phase C |
| 2 | :156 | `insert_signal()` | INSERT | `_mirror_signal_to_supabase` → upsert on `external_id` (:143) | Make mirror the sole write; see ack-id question |
| 3 | :367 | `_find_signal_row_for_context` | SELECT | Supabase branch above it (:337-350); SQLite only when `_supabase` is None | Delete fallback in phase C |
| 4 | :393 | `_save_context_json` | UPDATE | Supabase-first, early-returns when configured (:389) | Delete fallback in phase C |
| 5 | :553 | `update_signal_status` | SELECT+UPDATE | Supabase-first (:532-544), SQLite explicitly "best-effort" | Delete mirror in phase B |
| 6 | :1043 | signals list endpoint | SELECT | Supabase path at :1033 | Delete fallback in phase C |
| 7 | :1106 | `delete_signal` | DELETE | Supabase delete at :1098 | Delete mirror in phase B |
| 8 | :1134 | delete-all endpoint | DELETE | Supabase path at :1126 | Delete mirror in phase B |
| 9 | :1385 | health/stats counts | COUNT | Supabase counts at :1344-1355 | Delete fallback in phase C |

## The one blocking question (needs Hamza)

`insert_signal` returns the **SQLite integer rowid**, and the ingestion
endpoints echo it to the poster as `{'signal_id': <int>}` (:971→:985, :1263→:1275).
Internal plumbing does NOT depend on it — context enrichment resolves its row
via a Supabase-first lookup (`_find_signal_row_for_context`), not this return.

**Question: does the Algo/VPS poster read the `signal_id` ack field?** That
consumer lives outside this repo. If unused → the field can return the
Supabase `external_id` uuid (or be dropped) and full cutover is unblocked. If
used → the VPS side needs a one-line change first to accept a uuid.

## Phased migration plan

- **Phase A (this PR):** audit merged; Hamza answers the ack-id question.
- **Phase B (follow-up PR, ~30 lines removed):** `insert_signal` writes
  Supabase only and returns `external_id`; delete the SQLite best-effort
  mirrors in `update_signal_status` and both delete endpoints. Rollback =
  revert the PR; no data migration exists in either direction because Railway
  SQLite is already empty after each deploy.
- **Phase C (follow-up PR):** delete `init_db()` and the four
  `if _supabase is None` SQLite read fallbacks; make missing Supabase env a
  hard startup failure (it already fail-closes writes today). `signals` table
  and `signals.db` references gone from the codebase.
- **Explicitly out of scope until approved:** none of B or C ships without
  Hamza's written approval on this PR (touches live signal ingestion).

## Risk table

| Risk | Phase | Mitigation |
|------|-------|-----------|
| VPS poster breaks on uuid ack | B | Answer blocking question first; keep field name `signal_id` |
| Supabase outage during signal fire | B | Same exposure as today — SQLite "backup" is already reset-on-deploy; add retry/alert on upsert failure in B |
| Local dev without Supabase env | C | `.env.example` documents required vars (PR #391); startup failure is loud and immediate |

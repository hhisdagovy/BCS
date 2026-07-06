# /hygiene — Code hygiene scan

Invokes the `codehygiene` agent on a specific section of the BCS codebase. Reads CLAUDE.md and MEMORY.md first, applies a strict signal filter, and writes a focused report. Sends a summary when done.

## Usage

```
/hygiene
/hygiene js
/hygiene crm
/hygiene backend
/hygiene edge
/hygiene html
```

With no argument, the section is determined by today's day of week:
- Monday → `js`
- Tuesday → `crm`
- Wednesday → `backend`
- Thursday → `edge`
- Friday → `html`

## Sections

| Argument | Files scanned |
|----------|--------------|
| `js` | `assets/js/` — all JS utilities and component files |
| `crm` | `crm/scripts/app.js` (13K lines) + `crm/styles.css` (8.6K lines) |
| `backend` | `backend/main_flask.py` (1.8K lines, 15 routes) |
| `edge` | `supabase/functions/` — all 8 edge functions |
| `html` | Root HTML + `pages/` (31 HTML + 24 guides + 6 signal pages) |

## What Gets Reported

The agent applies a strict filter. It only reports:

- **CRITICAL** — Security holes: unauthenticated delete/modify routes, real credentials committed, missing auth guards on member or admin pages
- **HIGH** — Dead code 20+ lines (confirmed absent from all files via 4-search protocol), significant duplication (same block in 2+ places), broken CLAUDE.md rules (overflow:hidden, hardcoded nav/footer, etc.)
- **MEDIUM** — Refactoring wins reducing code by 50%+, pattern deviations that risk a bug

It does NOT report: naming style, whitespace, missing comments, changes under 5 lines, personal preference rewrites, or the monolith architecture of CRM files (intentional per CLAUDE.md).

## Output

- Report written to `.claude/reports/hygiene-YYYY-MM-DD-[section].md`
- Summary printed at the end with counts by priority

## What the Scan Agent Won't Do

The `codehygiene` scan agent itself is read-only — it never modifies files, runs migrations, or commits. All fixing happens in the auto-fix loop below, handled by a separate agent (`fix-orchestrator`).

## Auto-fix Loop (automatic after every scan)

Every hygiene run — scheduled or manual — chains straight into the fixer. After the report is written, `/fix-hygiene` (the `fix-orchestrator` agent) runs on it automatically:

1. Fixes every code-level CRITICAL, HIGH, and MEDIUM issue (CSS, JS, dead code, page logic, refactors), and writes migration files / edits edge functions where a fix needs them.
2. Validates each fix; reverts cleanly if validation fails.
3. Pushes a `fix/hygiene-YYYY-MM-DD` branch and opens a PR.
4. Lists the four actions that can't be auto-applied — RUNNING a migration, DEPLOYING an edge function, writing real secrets, weakening auth — in the PR body under "Requires Manual Action" for you to apply. Nothing is silently skipped.

You review and merge the PR. Legal review is no longer a pre-merge gate (it runs weekly, see Rule 13), so the loop does not wait on it.

To run a scan **without** auto-fixing, invoke the `codehygiene` agent directly or say "scan only".

## Scheduled Scans

The 8am weekday scan is a **Claude Code scheduled session** that invokes `/hygiene`, rotating sections Mon–Fri. Because `/hygiene` now chains the full loop, the scheduled run scans, fixes (CRITICAL/HIGH/MEDIUM), and opens the PR end-to-end with no extra wiring. `/hygiene` is also for manual on-demand runs and chains the same way. The schedule lives in Claude Code's scheduled sessions, not an in-repo cron.

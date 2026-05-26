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

## What It Won't Do

- Modify any file
- Run migrations
- Commit anything
- Auto-fix issues

## Acting on a Report

- **CRITICAL issues:** address immediately. Use `/quick` for small targeted fixes, `/ship` for anything multi-file.
- **HIGH issues:** schedule into next sprint. Use `/ship`.
- **MEDIUM issues:** optional — only act if the reduction is worth the risk.

## Scheduled Scans

The `codehygiene` agent also runs every weekday morning at 8am via a scheduled task, rotating through sections Mon–Fri. `/hygiene` is for manual on-demand runs.

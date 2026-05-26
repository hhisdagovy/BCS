# /fix-hygiene — Execute fixes from a hygiene report

Reads a hygiene report, routes each CRITICAL and HIGH issue to the correct builder agent, validates every fix before committing, then opens a PR. The automated next step after `/hygiene`.

## Usage

```
/fix-hygiene                      # uses the most recent hygiene report
/fix-hygiene [path-to-report]     # uses a specific report
/fix-hygiene --include-medium     # also process MEDIUM issues (use with care)
```

## What it does

1. Reads the hygiene report (latest or specified)
2. Creates a branch: `fix/hygiene-YYYY-MM-DD`
3. Classifies each CRITICAL/HIGH issue: auto-fixable vs. requires manual action
4. For each auto-fixable issue:
   - Writes a mini-spec from the report's suggested fix
   - Routes to the correct builder (backend-builder, frontend-builder, or database-agent)
   - Validates the change before committing
   - Reverts cleanly if validation fails
5. Invokes the reviewer on all changes combined
6. Pushes the branch and opens a PR
7. Saves a fix summary to `.claude/reports/fixes-YYYY-MM-DD.md`

## Issue routing

| File | Agent |
|------|-------|
| `backend/main_flask.py` | backend-builder |
| `assets/js/`, `*.html`, `assets/css/` | frontend-builder |
| `crm/` | frontend-builder |
| `supabase/functions/` | database-agent |
| `supabase/migrations/` | ⛔ flagged — never auto-applied |

## What it will NOT auto-fix

Some issues require manual steps outside the codebase:

| Issue type | Why manual | What to do |
|-----------|-----------|-----------|
| Hardcoded Flask secret key | Requires Railway env var `FLASK_SECRET_KEY` to exist first | Set in Railway dashboard, then the fix commits the code change |
| Database migrations | Requires `supabase db push` — never auto-run | Fix orchestrator writes the migration file; you run it |
| Edge function logic changes | Requires `supabase functions deploy [name]` | Fix orchestrator updates the file; you deploy it |
| Anything marked "requires Hamza review" in the report | Judgment call | Handle manually |

These will be listed in the PR body under "Requires Manual Action."

## Safety guarantees

- Each fix is validated before committing — failed validations are reverted cleanly
- Reviewer runs on all changes before the PR is opened
- Never commits to `main` directly — always a `fix/` branch
- Never removes auth guards (only adds/strengthens them)
- Never touches `.claude/agents/` or `.claude/commands/` infrastructure files
- MEDIUM issues skipped by default (use `--include-medium` explicitly)

## After the PR opens

1. Review the diff — CRITICAL security fixes especially
2. Check the "Requires Manual Action" section in the PR body
3. For any database migration files: run `supabase db push` after review
4. For any edge function files: run `supabase functions deploy [name]`
5. Merge when satisfied

## The full automated loop (future)

Once you're comfortable with the output quality:
- Update the scheduled `bcs-code-hygiene` task to call `/fix-hygiene` automatically after each scan
- The loop becomes: scan at 8am → report → fix → PR → you review and merge

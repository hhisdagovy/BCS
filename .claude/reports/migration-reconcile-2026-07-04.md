# Migration Reconciliation Report — 2026-07-04

## Scope

No migration was applied. No existing migration file was edited. This report uses read-only CLI inspection plus `supabase db push --dry-run`.

`supabase db push` was not run because it can apply pending migrations when the project is linked. That stays human-gated.

## Local history

- Local migration files: 35
- First file: `supabase/migrations/20260318_crm_shared_follow_up_calendar.sql`
- Latest file: `supabase/migrations/20260701120001_briefing_desk_ticker_biases.sql`
- Existing files that already document migration-history drift:
  - `supabase/migrations/20260609000001_agents_interactivity.sql`
  - `supabase/migrations/20260620160551_connections_thought_web.sql`

## CLI state

Command:

```bash
supabase --version
```

Output:

```text
2.78.1
A new version of Supabase CLI is available: v2.109.0 (currently installed v2.78.1)
We recommend updating regularly for new features and bug fixes: https://supabase.com/docs/guides/cli/getting-started#updating-the-supabase-cli
```

Command:

```bash
supabase migration list
```

Output:

```text
Cannot find project ref. Have you run supabase link?
Try rerunning the command with --debug to troubleshoot the error.
```

Command:

```bash
supabase db push --dry-run
```

Output:

```text
Cannot find project ref. Have you run supabase link?
Try rerunning the command with --debug to troubleshoot the error.
```

## Finding

This worktree is not linked to a Supabase project, so the CLI cannot compare local migration files with the remote migration history table. The exact dry-run failure is:

```text
Cannot find project ref. Have you run supabase link?
```

That means the current remote drift state remains unresolved from this machine. The repo still carries explicit drift notes in the June 9 and June 20 migration files.

## Human gate

[HAMZA: run `supabase link --project-ref <project-ref>` from the repo root, then `supabase migration list` after review]

[HAMZA: run `supabase db push` after review]

If the linked CLI reports drift, reconcile against the live schema before any repair. Do not edit old migration files. Use a new migration for schema changes, or `supabase migration repair` only after confirming the remote history table state.

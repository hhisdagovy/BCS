# Migration Reconcile — Partial `db push --include-all`

Use when `db push --include-all` fails with `already exists` on tables/policies
that were applied earlier via dashboard, MCP, or a previous partial push.

BCS rule: **do not edit old migration files.** Fix the history table instead.

## Policy already exists (think_bank example)

```text
ERROR: policy "Staff read think_bank_categories" for table "think_bank_categories" already exists
```

The schema is correct. The migration failed on bookkeeping only.

```bash
cd /Users/hamza/BCS
supabase migration repair --status applied 20260622000000
supabase db push --include-all
```

## Duplicate version key (three files sharing `20260503`)

Pull branch `grok/2026-07-04/fix-duplicate-migration-versions` first. It renames:

- `20260503000002_add_signal_title.sql`
- `20260503000003_add_tp_prices.sql`
- `20260625120001_editorial_briefings.sql`

Then:

```bash
supabase migration repair --status reverted 20260326 20260327 20260503
supabase db push --include-all
```

## If the next migration fails the same way

Mark it applied when objects already exist, then push again:

```bash
supabase migration repair --status applied <version>
supabase db push --include-all
```

Likely candidates after think_bank: `20260623000000`, `20260625120001`.

## Verify

```bash
supabase migration list
```

Local and remote columns should match for all rows. No orphan remote-only versions.
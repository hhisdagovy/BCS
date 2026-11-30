-- Real P&L tracking on public.bcs_signals (engine PR #131, backend PR companion).
--
-- DO NOT APPLY YET. This file is the DDL only; Hamza decides when it runs
-- in the Supabase SQL editor. Until it runs, the backend stores these
-- fields in the upsert payload but Supabase has no columns for them, so
-- apply the DDL before deploying the backend change.
--
-- The engine (PR #131, merged + deployed) already sends these fields:
--   on insert: premium_source (quoting method) + premium_origin (data source),
--     stored as entry_premium_source / entry_premium_origin.
--   on close: exit_premium_origin, entry_premium_real, exit_premium_real,
--     realized_pnl, premium_source (moomoo_live / moomoo_store / modeled),
--     premium_modeled.
-- The _real fields and realized_pnl are null on modeled trades, so a
-- modeled trade can never leak a real-looking dollar figure.
-- Pre-store trades stay modeled forever, never backfilled.

ALTER TABLE public.bcs_signals
  ADD COLUMN IF NOT EXISTS entry_premium_source TEXT,
  ADD COLUMN IF NOT EXISTS entry_premium_origin TEXT,
  ADD COLUMN IF NOT EXISTS exit_premium_origin TEXT,
  ADD COLUMN IF NOT EXISTS entry_premium_real NUMERIC,
  ADD COLUMN IF NOT EXISTS exit_premium_real NUMERIC,
  ADD COLUMN IF NOT EXISTS realized_pnl NUMERIC,
  ADD COLUMN IF NOT EXISTS premium_source TEXT,
  ADD COLUMN IF NOT EXISTS premium_modeled BOOLEAN;

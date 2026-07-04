-- Add status tracking columns to bcs_signals for TP milestones and close/stop events.
-- status: 'Open' (default), 'TP1', 'TP2', 'Closed'
-- exit_reason: 'TP3 Final Target', 'Trailing Stop Hit', 'Initial Stop Hit',
--              'Thursday Force Close', 'Next-Day Continuation Failed'
ALTER TABLE public.bcs_signals
  ADD COLUMN IF NOT EXISTS status      text        DEFAULT 'Open',
  ADD COLUMN IF NOT EXISTS tp1_at      timestamptz,
  ADD COLUMN IF NOT EXISTS tp2_at      timestamptz,
  ADD COLUMN IF NOT EXISTS exit_reason text,
  ADD COLUMN IF NOT EXISTS exit_price  numeric,
  ADD COLUMN IF NOT EXISTS closed_at   timestamptz;

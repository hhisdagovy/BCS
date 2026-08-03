-- Track the price the underlying contract was trading at when each TP milestone was hit.
-- The webhook already receives this value (the "Current Price: $X" line in TP alerts) — these
-- columns just give it a place to land so the lifecycle timeline can show price at each step.
ALTER TABLE public.bcs_signals
  ADD COLUMN IF NOT EXISTS tp1_price numeric,
  ADD COLUMN IF NOT EXISTS tp2_price numeric;

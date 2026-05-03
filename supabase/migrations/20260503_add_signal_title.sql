-- Add signal_title column to bcs_signals to store the full signal label
-- e.g. "Call Reversal Confirmed", "Put Momentum", "Call Reversal Bounce"
ALTER TABLE public.bcs_signals
  ADD COLUMN IF NOT EXISTS signal_title text;

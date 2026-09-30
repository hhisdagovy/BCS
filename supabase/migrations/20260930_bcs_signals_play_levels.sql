-- Trade replay: planned play levels on bcs_signals.
--
-- The history play breakdown stores tp1_price/tp2_price as ACTUAL touch prices.
-- The replay needs the ORIGINAL planned levels as they were at signal time
-- (entry, TP1, TP2, TP3, initial stop, all underlying prices from build_tp_levels).
-- The engine snapshots them into these columns on every new signal going forward
-- via POST /api/signals/new { play: { entry, tp1, tp2, tp3, stop } }.
-- Past signals keep NULLs: replay shows an honest "no play data" state, never
-- reconstructed or invented levels.

alter table public.bcs_signals
  add column if not exists play_entry     numeric,
  add column if not exists play_tp1       numeric,
  add column if not exists play_tp2       numeric,
  add column if not exists play_tp3       numeric,
  add column if not exists play_stop      numeric,
  add column if not exists play_logged_at timestamptz;

comment on column public.bcs_signals.play_entry is
  'Planned entry underlying price at signal time (snapshot for trade replay).';
comment on column public.bcs_signals.play_tp1 is
  'Planned TP1 underlying price at signal time. Distinct from tp1_price, which is the actual touch price.';
comment on column public.bcs_signals.play_tp2 is
  'Planned TP2 underlying price at signal time. Distinct from tp2_price, which is the actual touch price.';
comment on column public.bcs_signals.play_tp3 is
  'Planned TP3 underlying price at signal time.';
comment on column public.bcs_signals.play_stop is
  'Initial stop underlying price at signal time.';
comment on column public.bcs_signals.play_logged_at is
  'When the planned play snapshot was recorded.';

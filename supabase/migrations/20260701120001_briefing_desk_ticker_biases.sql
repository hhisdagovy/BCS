-- Structured per-ticker bias+note extracted at briefing publish for signal story enrichment.
-- MANUAL REVIEW REQUIRED. Apply with: supabase db push

alter table public.briefing_desk
  add column if not exists ticker_biases jsonb not null default '{}'::jsonb;

comment on column public.briefing_desk.ticker_biases is
  'Map of ticker -> {bias, note} parsed from body at publish time. Used by signal context enrichment.';
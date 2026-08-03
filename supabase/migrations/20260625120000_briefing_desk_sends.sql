-- The Briefing Desk — email-delivery tracking.
-- Adds send bookkeeping to briefing_desk so the briefing-desk-send edge function
-- is idempotent (won't email the same issue twice) and the admin can show
-- "Sent to N subscribers". No new table needed; subscriber unsubscribe reuses the
-- existing briefing_desk_subscribers.confirm_token.
--
-- MANUAL REVIEW REQUIRED. Do not auto-run.
-- Apply with: supabase db push  (or Supabase MCP apply_migration)

alter table public.briefing_desk
  add column if not exists sent_at          timestamptz,
  add column if not exists recipients_count integer;

-- Fast lookup of published-but-unsent issues for a given edition (scheduler path).
create index if not exists briefing_desk_unsent_idx
  on public.briefing_desk (edition, published_at desc)
  where status = 'published' and sent_at is null;

-- Add the 'awaiting_approval' state to the agent run-request queue.
--
-- The runner (agent_controller via the scheduled runner skill) triages each
-- queued request. Tasks that mutate the site, DB, CRM, trading logic, or send
-- live alerts are parked in 'awaiting_approval' so a staff member signs off on
-- the dashboard before anything runs. Read-only tasks stay on the existing
-- 'queued' -> 'running' -> 'done' path.
--
-- Additive and idempotent. Only widens the status check constraint.
--
-- MANUAL REVIEW REQUIRED -  do not auto-run. Apply with `supabase db push`.

alter table public.agent_run_requests
  drop constraint if exists agent_run_requests_status_ck;

alter table public.agent_run_requests
  add constraint agent_run_requests_status_ck
  check (status in ('queued','awaiting_approval','running','done','failed','cancelled'));

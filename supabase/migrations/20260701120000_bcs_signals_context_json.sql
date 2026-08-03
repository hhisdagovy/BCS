-- Signal context stories for member dashboard (template + optional Gemini polish).
-- MANUAL REVIEW REQUIRED. Apply with: supabase db push

alter table public.bcs_signals
  add column if not exists context_json jsonb;

create index if not exists bcs_signals_context_json_idx
  on public.bcs_signals ((context_json is not null))
  where context_json is not null;

comment on column public.bcs_signals.context_json is
  'Member-facing signal context: story_draft, story_member, frame facts, technical expand. Written by Railway context patch; facts originate on VPS.';
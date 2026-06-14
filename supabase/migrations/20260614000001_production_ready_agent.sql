-- Add Production Ready to the Agents Command Center roster.
-- Read-only scanner; execution stays server-side with a fixed command.

insert into public.agent_registry (slug, name, role, description, icon, accent, category, tools, sort_order, active)
values (
  'production-ready',
  'Production Ready',
  'Production readiness inspector',
  'Scans the codebase for production readiness, generates blocker/warning reports, and feeds the Thinking Agent fix plan. Read-only. Does not modify files.',
  'fa-shield-halved',
  '#b3a17d',
  'Quality',
  array['Read','Bash','Report'],
  95,
  true
)
on conflict (slug) do update set
  name        = excluded.name,
  role        = excluded.role,
  description = excluded.description,
  icon        = excluded.icon,
  accent      = excluded.accent,
  category    = excluded.category,
  tools       = excluded.tools,
  sort_order  = excluded.sort_order,
  active      = excluded.active,
  updated_at  = now();

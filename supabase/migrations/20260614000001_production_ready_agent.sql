-- Add Production Ready and its routed owner agents to the Agents Command Center roster.
-- Scanners/planners remain read-only; execution stays server-side with fixed commands.

insert into public.agent_registry (slug, name, role, description, icon, accent, category, tools, sort_order, active)
values
  (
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
  ),
  (
    'thinking_agent',
    'Thinking Agent',
    'Plans Production Ready fixes',
    'Reads Production Ready output, groups tasks by owner, and recommends the next agent and task. Planning only; does not modify files.',
    'fa-brain',
    '#c084fc',
    'Pipeline',
    array['Read','Plan','Report'],
    96,
    true
  ),
  (
    'security_agent',
    'Security Agent',
    'Security and secret review',
    'Reviews auth, webhook, token, secret, and permission findings routed by Production Ready.',
    'fa-lock',
    '#ff6b6b',
    'Quality',
    array['Read','Grep','Bash','Report'],
    97,
    true
  ),
  (
    'devops_agent',
    'DevOps Agent',
    'Deploy and environment readiness',
    'Reviews environment, deployment, observability, and runtime readiness tasks. Does not deploy automatically.',
    'fa-cloud-arrow-up',
    '#6ea8fe',
    'Builder',
    array['Read','Bash','Report'],
    98,
    true
  ),
  (
    'qa_agent',
    'QA Agent',
    'Test coverage and regression checks',
    'Owns testing gaps, smoke checks, and verification tasks routed from Production Ready.',
    'fa-vial-circle-check',
    '#7bc96f',
    'Quality',
    array['Read','Bash','Report'],
    99,
    true
  ),
  (
    'code_agent',
    'Code Agent',
    'General code quality fixes',
    'Handles general code-quality tasks after review and approval from the relevant orchestrator.',
    'fa-code',
    '#f0a868',
    'Builder',
    array['Read','Write','Edit','Bash'],
    101,
    true
  ),
  (
    'ux_agent',
    'UX Agent',
    'User experience readiness',
    'Reviews user-facing experience, copy, empty states, and production polish findings.',
    'fa-wand-magic-sparkles',
    '#9b8cff',
    'Quality',
    array['Read','Report'],
    102,
    true
  ),
  (
    'business_ops_agent',
    'Business Ops Agent',
    'Business flow readiness',
    'Reviews pricing, checkout, onboarding, support, cancellation, and operational readiness gaps.',
    'fa-briefcase',
    '#d19a66',
    'Utility',
    array['Read','Report'],
    103,
    true
  ),
  (
    'compliance_agent',
    'Compliance Agent',
    'Legal and policy readiness',
    'Reviews terms, privacy, disclaimers, and compliance-sensitive production blockers.',
    'fa-scale-balanced',
    '#56b6c2',
    'Quality',
    array['Read','Report'],
    104,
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

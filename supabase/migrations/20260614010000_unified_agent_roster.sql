-- Unified agent roster -  one identity source for the Agents Command Center.
--
-- Background: three systems named agents differently.
--   * agent_registry seeded the dev-pipeline subagents (orchestrator, ...).
--   * production_ready_agent (Codex) emits owner_agent labels on fix-plan tasks
--     (security_agent, devops_agent, qa_agent, code_agent, business_ops_agent,
--      compliance_agent, database_agent, ux_agent) that were registered nowhere.
--   * agent_controller routes to domains (bcs_ops, crm, sales, research, ux).
--
-- This migration registers the canonical OWNER/domain agents so both Codex's
-- fix-plan and the controller resolve to rows that actually exist on the
-- dashboard. The canonical slugs mirror agent_controller/agent_map.py -  keep
-- the two in sync.
--
-- Additive and idempotent. Adds a new 'Owner' category and upserts by slug.
--
-- MANUAL REVIEW REQUIRED -  do not auto-run. Apply with `supabase db push`.

-- ─────────────────────────────────────────────────────────────────────────────
-- Allow the new 'Owner' category alongside the existing ones.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.agent_registry
  drop constraint if exists agent_registry_category_ck;

alter table public.agent_registry
  add constraint agent_registry_category_ck
  check (category in ('Pipeline','Builder','Quality','Utility','Owner'));

-- ─────────────────────────────────────────────────────────────────────────────
-- Canonical owner/domain agents (the routing targets).
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.agent_registry (slug, name, role, description, icon, accent, category, tools, sort_order)
values
  ('security_agent',     'Security Agent',     'Owns security + auth hardening',
   'Receives security and auth findings: RLS gaps, secret handling, access control. Routes the fix to the right builder under approval.',
   'fa-shield-halved',    '#ff5470', 'Owner', array['Route','Review'], 200),

  ('devops_agent',       'DevOps Agent',       'Owns deploy + infra readiness',
   'Receives deployment, environment and infra findings. Coordinates safe rollout; deploys stay gated behind approval.',
   'fa-rocket',           '#f0a868', 'Owner', array['Route','Deploy'], 210),

  ('qa_agent',           'QA Agent',           'Owns testing + quality gates',
   'Receives testing, observability and quality findings. Validates fixes and re-runs checks before sign-off.',
   'fa-circle-check',     '#7bc96f', 'Owner', array['Route','Verify'], 220),

  ('code_agent',         'Code Agent',         'Owns general engineering work',
   'Default owner for code-quality and engineering tasks. Delegates to the frontend/backend builders to implement the fix.',
   'fa-code',             '#5cc8a5', 'Owner', array['Route','Build'], 230),

  ('database_agent',     'Database Agent',     'Owns schema + data changes',
   'Receives database and migration findings. Writes migration scaffolding; never runs migrations automatically.',
   'fa-database',         '#56b6c2', 'Owner', array['Route','Migrate'], 240),

  ('ux_agent',           'UX Agent',           'Owns site UI + experience',
   'Receives UX and frontend findings, and website edit requests. Implements via the frontend builder; deploys gated.',
   'fa-paintbrush',       '#9b8cff', 'Owner', array['Route','Build'], 250),

  ('compliance_agent',   'Compliance Agent',   'Owns legal + disclosures',
   'Receives compliance findings: disclaimers, legal copy, refund/cancellation terms. Changes need approval.',
   'fa-scale-balanced',   '#ffd166', 'Owner', array['Route','Review'], 260),

  ('business_ops_agent', 'Business Ops Agent', 'Owns business readiness',
   'Receives business-readiness findings: pricing, trust, marketing surfaces and general operations.',
   'fa-briefcase',        '#b3a17d', 'Owner', array['Route','Plan'], 270),

  ('bcs_ops_agent',      'BCS Ops Agent',      'Owns trading signal operations',
   'Owns the signal pipeline, live Telegram alerts, trade logs and active thesis. Live alerts and trading-logic edits need approval.',
   'fa-bolt',             '#E2CFB5', 'Owner', array['Route','Dispatch'], 280),

  ('crm_agent',          'CRM Agent',          'Owns member + customer data',
   'Owns CRM records, leads and contacts. Any change to customer records needs approval.',
   'fa-address-book',     '#6ea8fe', 'Owner', array['Route','Update'], 290),

  ('sales_agent',        'Sales Agent',        'Owns sales workflows',
   'Owns outreach drafts, pricing questions, demo follow-ups and conversion tasks.',
   'fa-handshake',        '#4ade80', 'Owner', array['Route','Draft'], 300),

  ('research_agent',     'Research Agent',     'Owns read-only research',
   'Owns market context, competitor scans and background research. Read-only; no approval needed.',
   'fa-magnifying-glass', '#6ea8fe', 'Owner', array['Route','Gather'], 310)
on conflict (slug) do update set
  name        = excluded.name,
  role        = excluded.role,
  description = excluded.description,
  icon        = excluded.icon,
  accent      = excluded.accent,
  category    = excluded.category,
  tools       = excluded.tools,
  sort_order  = excluded.sort_order,
  updated_at  = now();

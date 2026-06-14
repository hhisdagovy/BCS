"""Canonical agent map -  the single source of truth for agent identity.

Three systems name agents differently:
  * the DB `agent_registry` (dashboard roster): dev-pipeline subagents
    (orchestrator, researcher, frontend-builder, ...)
  * this controller: routing domains (bcs_ops, crm, website, sales, research)
  * Codex's production_ready_agent: owner agents emitted on fix-plan tasks
    (security_agent, devops_agent, qa_agent, code_agent, business_ops_agent,
     compliance_agent, database_agent, ux_agent)

`resolve()` collapses any of those names onto ONE canonical slug so the
controller, the Codex fix-plan, and the dashboard all speak the same language.
The canonical roster here mirrors the rows seeded by the migration
`supabase/migrations/20260614010000_unified_agent_roster.sql` -  keep them in
sync if you add an agent.
"""

from __future__ import annotations

# canonical slug -> display metadata (mirrors the DB agent_registry rows)
CANONICAL_AGENTS: dict[str, dict[str, str]] = {
    "security_agent":     {"name": "Security Agent",     "category": "Owner"},
    "devops_agent":       {"name": "DevOps Agent",       "category": "Owner"},
    "qa_agent":           {"name": "QA Agent",           "category": "Owner"},
    "code_agent":         {"name": "Code Agent",         "category": "Owner"},
    "database_agent":     {"name": "Database Agent",     "category": "Owner"},
    "ux_agent":           {"name": "UX Agent",           "category": "Owner"},
    "compliance_agent":   {"name": "Compliance Agent",   "category": "Owner"},
    "business_ops_agent": {"name": "Business Ops Agent", "category": "Owner"},
    "bcs_ops_agent":      {"name": "BCS Ops Agent",      "category": "Owner"},
    "crm_agent":          {"name": "CRM Agent",          "category": "Owner"},
    "sales_agent":        {"name": "Sales Agent",        "category": "Owner"},
    "research_agent":     {"name": "Research Agent",     "category": "Owner"},
}

# Every alias -> canonical slug. Sources: this controller's registry names,
# Codex owner_agent labels, and the DB dev-pipeline slugs. A dev-pipeline agent
# maps to the domain it serves (e.g. frontend-builder -> ux_agent), because the
# pipeline agents are *executors* a domain owner delegates to.
_ALIASES: dict[str, str] = {
    # this controller's routing buckets
    "website_agent": "ux_agent",
    "researcher": "research_agent",
    # Codex dev-pipeline / DB agent_registry slugs
    "frontend-builder": "ux_agent",
    "backend-builder": "code_agent",
    "database-agent": "database_agent",
    "orchestrator": "code_agent",
    "spec-writer": "code_agent",
    "fix-orchestrator": "code_agent",
    "validator": "qa_agent",
    "reviewer": "qa_agent",
    "codehygiene": "qa_agent",
    "production-ready": "qa_agent",
    # loose / legacy labels
    "deployment_agent": "devops_agent",
    "deploy_agent": "devops_agent",
    "legal_agent": "compliance_agent",
}


def _normalize(name: str) -> str:
    return (name or "").strip().lower().replace(" ", "_")


def resolve(name: str) -> str | None:
    """Map any agent name (controller, Codex, or DB) to a canonical slug."""
    key = _normalize(name)
    if key in CANONICAL_AGENTS:
        return key
    if key in _ALIASES:
        return _ALIASES[key]
    # tolerate the hyphenated spelling of any canonical slug
    dehyphen = key.replace("-", "_")
    if dehyphen in CANONICAL_AGENTS:
        return dehyphen
    return None


def display_name(canonical_slug: str) -> str:
    meta = CANONICAL_AGENTS.get(canonical_slug)
    return meta["name"] if meta else canonical_slug


# Codex severity -> this controller's risk levels (1:1, names already align).
_SEVERITY_RISK = {
    "critical": "critical",
    "high": "high",
    "medium": "medium",
    "low": "low",
}


def risk_from_severity(severity: str) -> str:
    """Translate a Codex fix-plan severity to a controller risk level."""
    return _SEVERITY_RISK.get(_normalize(severity), "low")

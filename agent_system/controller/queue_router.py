"""Route a live dashboard queue row through the controller's gate.

The Agents Command Center inserts rows into `agent_run_requests`:
    { id, requested_by, agent_slug, action, target, params, status='queued' }

Nothing consumes that queue yet. This module is the decision brain the runner
skill calls for each queued row. It is pure (no network): given a row, it
returns a routing decision the runner writes back to Supabase.

Safety posture (Stage 2a): only genuinely read-only actions auto-execute.
Anything that mutates the site, DB, CRM, trading logic, or sends alerts is
routed to `awaiting_approval` so a human signs off on the dashboard first.
"""

from __future__ import annotations

from typing import Any

from . import agent_map

# Actions the dashboard can request (see agent_run_requests_action_ck).
_READ_ONLY_ACTIONS = {"scan", "review"}
_MUTATING_ACTIONS = {"fix", "build", "custom"}

# Canonical agents whose work is sensitive enough to always need sign-off.
_SENSITIVE_AGENTS = {
    "security_agent", "compliance_agent", "database_agent",
    "devops_agent", "bcs_ops_agent", "crm_agent",
}

# Canonical agents that only ever read -> their read-only actions can auto-run.
_READ_ONLY_AGENTS = {"research_agent", "qa_agent"}

# Status values written back to the queue (must exist in the DB constraint).
STATUS_CLEARED = "queued"            # cleared to dispatch
STATUS_AWAITING = "awaiting_approval"  # held for human sign-off


def _risk_for(action: str, canonical: str) -> str:
    """Derive a risk level from the action and the owning agent's domain."""
    if action in _READ_ONLY_ACTIONS:
        return "low"
    # Mutating actions.
    if canonical in {"security_agent", "compliance_agent", "bcs_ops_agent"}:
        return "critical" if canonical == "bcs_ops_agent" else "high"
    if canonical in {"database_agent", "devops_agent"}:
        return "high"
    if canonical in {"crm_agent"}:
        return "medium"
    return "medium"


def _auto_executable(action: str, canonical: str, approval_required: bool) -> bool:
    """Stage 2a allowlist: only read-only actions by read-only agents run now."""
    if approval_required:
        return False
    return action in _READ_ONLY_ACTIONS and canonical in _READ_ONLY_AGENTS


def route_queue_row(row: dict[str, Any]) -> dict[str, Any]:
    """Return a routing decision for one agent_run_requests row."""
    agent_slug = str(row.get("agent_slug", "")).strip()
    action = str(row.get("action", "custom")).strip().lower()
    target = str(row.get("target", "")).strip()

    canonical = agent_map.resolve(agent_slug) or "code_agent"
    resolved_known = agent_map.resolve(agent_slug) is not None
    risk_level = _risk_for(action, canonical)

    # Approval gate: high/critical risk, sensitive agents, or any mutating
    # action that is not on the read-only auto-run allowlist.
    approval_required = False
    reason = None
    if risk_level in {"high", "critical"}:
        approval_required, reason = True, f"{risk_level} risk requires approval"
    elif canonical in _SENSITIVE_AGENTS:
        approval_required, reason = True, \
            f"{agent_map.display_name(canonical)} actions require approval"
    elif action in _MUTATING_ACTIONS:
        approval_required, reason = True, f"'{action}' mutates state; needs approval"

    auto = _auto_executable(action, canonical, approval_required)
    recommended_status = STATUS_CLEARED if auto else STATUS_AWAITING

    descriptor = f"{action} {target}".strip() or action
    plan = f"Route '{descriptor}' to {canonical}"
    if approval_required:
        plan += f"  [BLOCKED pending approval: {reason}]"
    elif auto:
        plan += "  [cleared for auto-dispatch]"

    return {
        "request_id": row.get("id"),
        "requested_agent": agent_slug,
        "canonical_agent": canonical,
        "agent_resolved": resolved_known,
        "action": action,
        "target": target,
        "risk_level": risk_level,
        "approval_required": approval_required,
        "approval_reason": reason,
        "auto_executable": auto,
        "recommended_status": recommended_status,
        "dispatch_plan": plan,
    }

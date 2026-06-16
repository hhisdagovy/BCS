"""Route a live dashboard queue row through the controller's gate.

The Agents Command Center inserts rows into `agent_run_requests`:
    { id, requested_by, agent_slug, action, target, params, status='queued' }

Nothing consumes that queue yet. This module is the decision brain the runner
skill calls for each queued row. It is pure (no network): given a row, it
returns a routing decision the runner writes back to Supabase.

Safety posture (Stage 2b -  branch isolation): mutating work by an
ordinary-domain agent is cleared to run, but only on an isolated branch named
`<agent>/<date>/<topic>` cut from `main`, and it ends at an open PR -  it is
NEVER allowed to push to or auto-merge into `main`. The branch is the blast
radius: a bad auto-fix sits on a throwaway branch you can delete.

What still parks for a human (no auto-run, even on a branch): high/critical
risk, and the sensitive-domain agents whose work touches live systems
(security/auth, compliance/legal, the trading engine, DB migrations, deploys,
customer data). Writing a migration file is fine; running it, deploying an edge
function, touching secrets, or merging to main never auto-runs.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from . import agent_map
from . import outcomes as outcomes_mod

# Actions the dashboard can request (see agent_run_requests_action_ck).
_READ_ONLY_ACTIONS = {"scan", "review"}
_MUTATING_ACTIONS = {"fix", "build", "custom"}

# Canonical agents whose work is sensitive enough to always need sign-off,
# even on an isolated branch -  they touch live systems, not just files.
_SENSITIVE_AGENTS = {
    "security_agent", "compliance_agent", "database_agent",
    "devops_agent", "bcs_ops_agent", "crm_agent",
}

# Canonical agents that only ever read -> their read-only actions can auto-run
# in place (no branch needed).
_READ_ONLY_AGENTS = {"research_agent", "qa_agent"}

# Status values written back to the queue (must exist in the DB constraint).
STATUS_CLEARED = "queued"              # cleared to dispatch
STATUS_AWAITING = "awaiting_approval"  # held for human sign-off

# Invariant: agents never work on these branches, and never auto-merge.
PROTECTED_BRANCHES = {"main", "master"}
BASE_BRANCH = "main"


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


def _slugify(text: str) -> str:
    """A short, branch-safe topic slug from a target/action string."""
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return slug[:40] or "task"


def branch_name(canonical: str, topic: str, *, today: str | None = None) -> str:
    """`<agent>/<date>/<topic>` -  self-documenting and never `main`."""
    date = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    name = f"{canonical}/{date}/{_slugify(topic)}"
    assert name.split("/")[0] not in PROTECTED_BRANCHES, "agent branch must not be a protected branch"
    return name


def _needs_human(action: str, canonical: str, risk: str) -> tuple[bool, str | None]:
    """A task parks for human sign-off when it touches a live system.

    Branch isolation makes ordinary file edits safe to auto-run, so the gate
    only holds the genuinely high-stakes work back.
    """
    if risk in {"high", "critical"}:
        return True, f"{risk} risk requires approval"
    if canonical in _SENSITIVE_AGENTS:
        return True, f"{agent_map.display_name(canonical)} actions require approval"
    return False, None


def route_queue_row(row: dict[str, Any], outcomes: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return a routing decision for one agent_run_requests row.

    `outcomes` is the post-dispatch track-record store (see outcomes.py). When an
    agent+action has started reverting/failing, a normally-auto task is braked
    back to human approval. Default None = no learning (pure, for tests).
    """
    store = outcomes or {}
    agent_slug = str(row.get("agent_slug", "")).strip()
    action = str(row.get("action", "custom")).strip().lower()
    target = str(row.get("target", "")).strip()

    canonical = agent_map.resolve(agent_slug) or "code_agent"
    resolved_known = agent_map.resolve(agent_slug) is not None
    risk_level = _risk_for(action, canonical)

    read_only = action in _READ_ONLY_ACTIONS
    approval_required, reason = _needs_human(action, canonical, risk_level)

    # Decide where the work runs.
    branch: str | None = None
    base_branch: str | None = None
    open_pr = False
    auto_merge = False  # never -  a human always performs the merge

    if approval_required:
        auto = False
        recommended_status = STATUS_AWAITING
    elif read_only and canonical in _READ_ONLY_AGENTS:
        # Read-only work by a read-only agent: auto-run in place, no branch.
        auto = True
        recommended_status = STATUS_CLEARED
    elif not read_only:
        # Mutating, ordinary-domain, low/medium risk: auto-run on an ISOLATED
        # branch and stop at an open PR. Never touches main.
        auto = True
        recommended_status = STATUS_CLEARED
        branch = branch_name(canonical, target or action)
        base_branch = BASE_BRANCH
        open_pr = True
    else:
        # Read-only action by a non-read-only agent: harmless but unrouted;
        # hold it rather than guess.
        auto = False
        recommended_status = STATUS_AWAITING
        approval_required, reason = True, f"'{action}' by {canonical} not on the auto-run allowlist"

    # Outcome learning (safety brake): an auto-run-on-branch task is pulled back
    # to human approval once this agent+action has a real failure track record.
    track = outcomes_mod.trust(store, canonical, action)
    if branch and not approval_required:
        braked, brake_reason = outcomes_mod.should_brake(store, canonical, action)
        if braked:
            auto = False
            approval_required = True
            reason = brake_reason
            recommended_status = STATUS_AWAITING
            branch = base_branch = None
            open_pr = False

    descriptor = f"{action} {target}".strip() or action
    if approval_required:
        plan = f"Route '{descriptor}' to {canonical}  [BLOCKED pending approval: {reason}]"
    elif branch:
        plan = f"Route '{descriptor}' to {canonical}  [auto-run on {branch} -> open PR, no merge]"
    else:
        plan = f"Route '{descriptor}' to {canonical}  [cleared for auto-dispatch]"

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
        "branch": branch,
        "base_branch": base_branch,
        "open_pr": open_pr,
        "auto_merge": auto_merge,
        "trust": track,
        "recommended_status": recommended_status,
        "dispatch_plan": plan,
    }

"""Consume Codex's Production Ready fix-plan and route it through the controller.

Codex's `production_ready_agent` is a *producer*: it scans the repo and emits
`production_fix_plan.json`, where every task already carries an `owner_agent`,
`severity`, and `approval_required`. This controller is the *router*: it takes
those tasks, resolves each owner to a canonical agent, re-derives risk from
severity, and applies ONE consistent approval gate -  so a Codex task and a
typed request are gated by the same rules.

This is the seam where the two systems compose:
    production_ready_agent (scan)  ->  fix_plan.json  ->  this adapter (route)
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from . import agent_map, dispatcher
from .state import TaskState

# Canonical agents whose work always needs human sign-off, regardless of the
# severity Codex assigned. Mirrors the spirit of approval_rules.py.
_SENSITIVE_AGENTS = {
    "security_agent", "compliance_agent", "database_agent",
    "devops_agent", "bcs_ops_agent",
}

_DEFAULT_PLAN = Path(__file__).parent.parent / \
    "production_ready_agent" / "data" / "latest" / "production_fix_plan.json"


def load_fix_plan(path: Path | None = None) -> dict[str, Any]:
    target = path or _DEFAULT_PLAN
    with open(target, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _gate(risk_level: str, canonical: str, codex_required: bool,
          codex_reason: str) -> tuple[bool, str | None]:
    """Unified approval decision for a Codex task. Strictest wins."""
    if risk_level in {"high", "critical"}:
        return True, f"{risk_level} risk level requires approval"
    if canonical in _SENSITIVE_AGENTS:
        return True, f"{agent_map.display_name(canonical)} actions require approval"
    if codex_required:
        return True, codex_reason or "flagged by production readiness scan"
    return False, None


def route_task(task: dict[str, Any]) -> TaskState:
    """Route a single Codex fix-plan task into a controller TaskState."""
    owner = task.get("owner_agent") or task.get("suggested_owner_agent") or ""
    canonical = agent_map.resolve(owner) or "code_agent"
    risk_level = agent_map.risk_from_severity(task.get("severity", "low"))

    state = TaskState(request=task.get("title", "(untitled production task)"))
    state.intent = f"production:{task.get('category', 'unknown')}"
    state.selected_agent = canonical
    state.required_context = [task.get("category", "")] if task.get("category") else []
    state.risk_level = risk_level

    required, reason = _gate(
        risk_level, canonical,
        bool(task.get("approval_required")),
        str(task.get("approval_reason", "")),
    )
    state.approval_required = required
    state.approval_reason = reason

    state.trace("fixplan", f"{task.get('task_id', '?')} owner '{owner}' "
                f"-> canonical '{canonical}'")
    state.trace("risk", f"severity '{task.get('severity')}' -> {risk_level}")
    dispatcher.dispatch(state)
    return state


def route_fix_plan(path: Path | None = None) -> dict[str, Any]:
    """Route an entire fix-plan. Returns a summary + per-task routed states."""
    plan = load_fix_plan(path)
    tasks = plan.get("tasks", [])
    routed = [route_task(t) for t in tasks]

    by_agent: dict[str, int] = {}
    needs_approval = 0
    for st in routed:
        by_agent[st.selected_agent] = by_agent.get(st.selected_agent, 0) + 1
        if st.approval_required:
            needs_approval += 1

    return {
        "source": plan.get("source_report_path", str(path or _DEFAULT_PLAN)),
        "overall_status": plan.get("overall_status"),
        "score": plan.get("score"),
        "total_tasks": len(routed),
        "needs_approval": needs_approval,
        "by_canonical_agent": dict(sorted(by_agent.items())),
        "routed": routed,
    }

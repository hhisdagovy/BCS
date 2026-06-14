"""Result + reflection logging.

Two outputs:
    - reflection_log.json : an audit trail of every task the controller handled
    - the live trace_log   : printed to the console in debug mode

The reflection is a short self-assessment the controller writes about its own
decision, so future runs (and humans) can see *why* it routed the way it did.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from .state import TaskState

_DATA_DIR = Path(__file__).parent / "data"
_REFLECTION_PATH = _DATA_DIR / "reflection_log.json"


def build_reflection(state: TaskState) -> str:
    """Compose a one-line self-assessment of this routing decision."""
    if not state.selected_agent:
        return (
            f"Could not route '{state.request}'. Intent read as "
            f"'{state.intent}' but no agent matched. Consider adding a handle."
        )

    gate = ("requires approval" if state.approval_required
            else "auto-cleared (no approval needed)")
    return (
        f"Routed '{state.intent}' to {state.selected_agent} at {state.risk_level} "
        f"risk; {gate}."
    )


def write_reflection(state: TaskState, path: Path | None = None) -> None:
    """Persist this task to the reflection log."""
    target = path or _REFLECTION_PATH
    if target.exists():
        with open(target, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    else:
        data = {"entries": []}

    data["entries"].append({
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "request": state.request,
        "intent": state.intent,
        "selected_agent": state.selected_agent,
        "risk_level": state.risk_level,
        "approval_required": state.approval_required,
        "approval_reason": state.approval_reason,
        "dispatch_plan": state.dispatch_plan,
        "result": state.result,
        "reflection": state.reflection,
    })

    with open(target, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
        fh.write("\n")


def print_trace(state: TaskState) -> None:
    """Print the full decision trace (debug mode)."""
    print("\n--- TRACE ---")
    for line in state.trace_log:
        print(line)
    print("--- END TRACE ---\n")

"""Dispatcher.

Stage 1 does NOT call any real agent. It builds a human-readable mock dispatch
plan describing what *would* be sent, to whom, and with what context. This is
the seam where Stage 2+ will plug in actual execution.
"""

from __future__ import annotations

from .state import TaskState


def build_plan(state: TaskState) -> str:
    """Return a mock dispatch plan string (no real execution)."""
    if not state.selected_agent:
        return "No agent selected. Task cannot be dispatched."

    context = ", ".join(state.required_context) if state.required_context else "none"
    plan = (
        f"Send this task to {state.selected_agent} "
        f"with context: {context}"
    )

    if state.approval_required:
        plan += (
            f"  [BLOCKED pending approval: {state.approval_reason}]"
        )

    return plan


def dispatch(state: TaskState) -> str:
    """Produce the dispatch plan and record the (mock) outcome."""
    plan = build_plan(state)
    state.dispatch_plan = plan

    if state.selected_agent is None:
        state.result = "not_dispatched: no matching agent"
    elif state.approval_required:
        state.result = "queued_for_approval (mock — not executed)"
    else:
        state.result = "dispatched (mock — no real agent called)"

    state.trace("dispatch", plan)
    state.trace("dispatch", f"result -> {state.result}")
    return plan

"""CLI entry point for the Agent Controller (Stage 1).

Usage:
    python -m agent_system.controller.main                 # interactive prompt
    python -m agent_system.controller.main --debug         # interactive + full trace
    python -m agent_system.controller.main "your task"     # one-shot
    python -m agent_system.controller.main --debug "task"  # one-shot + trace

Run from the BCS repo root so the package import resolves.
"""

from __future__ import annotations

import sys

from .controller import Controller


def _render(state) -> None:
    """Print a clean summary of one routing decision."""
    print(f"  intent           : {state.intent}")
    print(f"  selected_agent   : {state.selected_agent or '(none)'}")
    print(f"  required_context : {', '.join(state.required_context) or '(none)'}")
    print(f"  risk_level       : {state.risk_level}")
    print(f"  approval_required: {state.approval_required}")
    if state.approval_required:
        print(f"  approval_reason  : {state.approval_reason}")
    print(f"  dispatch_plan    : {state.dispatch_plan}")
    print(f"  result           : {state.result}")
    print(f"  reflection       : {state.reflection}")


def run_once(controller: Controller, request: str) -> None:
    print(f"\n> {request}")
    state = controller.handle(request)
    _render(state)


def run_fixplan(path: str | None) -> None:
    """Route a Codex Production Ready fix-plan through the controller."""
    from . import fixplan_adapter
    from pathlib import Path

    result = fixplan_adapter.route_fix_plan(Path(path) if path else None)
    print(f"\nRouting Codex fix-plan: {result['source']}")
    print(f"  status {result['overall_status']} | score {result['score']} | "
          f"{result['total_tasks']} tasks | {result['needs_approval']} need approval")
    print(f"  by canonical agent: {result['by_canonical_agent']}")
    print()
    for st in result["routed"]:
        gate = f"APPROVAL ({st.approval_reason})" if st.approval_required else "auto"
        print(f"  [{st.risk_level:>8}] {st.selected_agent:<18} {gate}")
        print(f"             {st.dispatch_plan}")


def run_route_row(raw_json: str) -> None:
    """Route one agent_run_requests row (JSON) and print the decision (JSON).

    This is the entrypoint the scheduled runner skill calls per queued row.
    """
    import json
    from . import queue_router, outcomes

    try:
        row = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        print(json.dumps({"error": f"invalid JSON: {exc}"}))
        return
    decision = queue_router.route_queue_row(row, outcomes=outcomes.load_outcomes())
    print(json.dumps(decision))


def run_record_outcome(raw_json: str) -> None:
    """Fold one post-dispatch result into the outcome store (the learning loop).

    Input JSON: {"agent": "<canonical>", "action": "<action>", "result": "merged"
    | "clean" | "reverted" | "rejected" | "ci_failed"}. Called by the PR-activity
    loop when a routed branch's PR merges clean, gets reverted, or fails CI.
    """
    import json
    from . import outcomes

    try:
        rec = json.loads(raw_json)
        store = outcomes.load_outcomes()
        outcomes.record_outcome(store, rec["agent"], rec["action"], rec["result"])
        outcomes.save_outcomes(store)
    except (json.JSONDecodeError, KeyError, ValueError) as exc:
        print(json.dumps({"error": str(exc)}))
        return
    print(json.dumps({"recorded": rec, "trust": outcomes.trust(store, rec["agent"], rec["action"])}))


def main(argv: list[str]) -> int:
    debug = "--debug" in argv
    args = [a for a in argv if a != "--debug"]

    # Queue-row mode: route one live dashboard request, emit JSON decision.
    if args and args[0] == "--route-row":
        run_route_row(args[1] if len(args) > 1 else "{}")
        return 0

    # Outcome mode: record a post-dispatch result so routing learns.
    if args and args[0] == "--record-outcome":
        run_record_outcome(args[1] if len(args) > 1 else "{}")
        return 0

    # Fix-plan mode: route Codex's agent_system.scanner output.
    if args and args[0] == "--from-fixplan":
        run_fixplan(args[1] if len(args) > 1 else None)
        return 0

    controller = Controller(debug=debug)

    # One-shot mode: a request was passed on the command line.
    if args:
        run_once(controller, " ".join(args))
        return 0

    # Interactive mode.
    print("Agent Controller — Stage 1 (mock dispatch). "
          "Type a task, or 'quit' to exit.")
    if debug:
        print("(debug mode on — full trace will print after each task)")

    while True:
        try:
            request = input("\ntask> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not request:
            continue
        if request.lower() in {"quit", "exit", "q"}:
            break
        state = controller.handle(request)
        _render(state)

    print("bye.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

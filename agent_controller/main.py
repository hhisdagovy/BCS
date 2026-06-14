"""CLI entry point for the Agent Controller (Stage 1).

Usage:
    python -m agent_controller.main                 # interactive prompt
    python -m agent_controller.main --debug         # interactive + full trace
    python -m agent_controller.main "your task"     # one-shot
    python -m agent_controller.main --debug "task"  # one-shot + trace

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


def main(argv: list[str]) -> int:
    debug = "--debug" in argv
    args = [a for a in argv if a != "--debug"]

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

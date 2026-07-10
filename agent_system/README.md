# Agent System

Internal ops tooling for Blue Chip Signals. Two halves of one pipeline, not two
separate products. Both are standard-library Python, read-only by default, and
run from the **repo root**.

```
scanner (scan)  ->  production_fix_plan.json  ->  controller (route)  ->  dispatch
```

| Package | Role | Entry point |
|---------|------|-------------|
| [`scanner/`](scanner/README.md) | **Producer** — Production Ready Agent. Scans a repo, scores it, writes `production_ready_report.*` and `production_fix_plan.*`. | `python -m agent_system.scanner.main --repo-path .` |
| [`controller/`](controller/README.md) | **Router** — Agent Controller. Takes a request or a fix-plan task, resolves the canonical agent, derives risk, applies one approval gate. | `python -m agent_system.controller.main` |

## Why one parent folder

These were two sibling top-level folders (`production_ready_agent/`,
`agent_controller/`). They are one system: the controller reaches into the
scanner's `data/latest/production_fix_plan.json` to route work. Nesting both
under `agent_system/` keeps that relationship obvious and the repo root clean.

The controller also routes the dashboard work queue. See
[`controller/README.md`](controller/README.md) for the queue runner and
approval posture.

## Tests

```bash
PYTHONPATH=. python -m agent_system.controller.tests.test_queue_router   # 13/13
PYTHONPATH=. python -m agent_system.scanner.tests.smoke_checks           # 10/10
```

## Related layers (not part of this folder)

- `agents/index.html` — the staff-gated **Agents Command Center** frontend (`/agents`).
- `.claude/agents/` — Claude Code subagent definitions used by the dev pipeline.

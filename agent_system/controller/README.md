# Agent Controller — Stage 1

A lightweight, local **cognitive controller** that sits *above* the existing
Blue Chip Signals agents. It does not do the work itself and it does not add new
specialized agents. It takes a plain-language request, decides **what kind of
work it is**, **which existing agent should handle it**, **how risky it is**,
and **whether a human needs to approve it** — then produces a mock dispatch
plan and logs the decision.

Stage 1 is intentionally small: standard-library Python only. No LangGraph, no
web UI, no external APIs, no real execution.

## The pipeline

```
User Request
  -> Controller
  -> Intent Detection      (debug_alert, review_performance, edit_website,
                            update_crm, sales_task, research_task, unknown)
  -> Memory Lookup         (recall relevant prior tasks from memory_log.json)
  -> Agent Selection       (score registry handles vs request + intent)
  -> Risk Check            (low / medium / high / critical)
  -> Approval Gate         (block sensitive actions for human sign-off)
  -> Dispatch Plan         (MOCK — no real agent is called)
  -> Result Logging        (reflection_log.json + memory_log.json)
  -> Reflection Log        (one-line self-assessment of the decision)
```

## Files

| File | Responsibility |
|------|----------------|
| `main.py` | CLI entry point (interactive + one-shot, `--debug`) |
| `controller.py` | Orchestrates the pipeline; intent detection |
| `state.py` | `TaskState` — the shared object every stage reads/writes |
| `agent_registry.py` | Loads the agent catalog, scores + selects the best agent |
| `risk_rules.py` | Maps a request to a risk category, then a risk level |
| `approval_rules.py` | The approval gate — what needs human sign-off |
| `memory.py` | Memory lookup + append (flat JSON, keyword relevance) |
| `dispatcher.py` | Builds the **mock** dispatch plan (no real execution) |
| `logger.py` | Reflection + result logging, trace printer |
| `agent_map.py` | **Canonical agent identity** — resolves controller / Codex / DB names to one slug |
| `queue_router.py` | Decision brain for one dashboard queue row (branch isolation + outcome brake) |
| `outcomes.py` | **Outcome memory** — post-dispatch track record that brakes failing agent+actions |
| `fixplan_adapter.py` | Consumes Codex's Production Ready **fix-plan** and routes it through the gate |
| `data/agent_registry.json` | The 5 existing agents and what they handle |
| `data/routing_outcomes.json` | Per-agent+action clean/bad counts (created on first `--record-outcome`) |
| `data/memory_log.json` | Past tasks the controller has seen |
| `data/reflection_log.json` | Audit trail of routing decisions |
| `requirements.txt` | Empty by design — stdlib only |

## The agents (registry)

These describe agents that already exist; the controller only routes to them.

- **bcs_ops_agent** — trading ops, signals, live Telegram alerts, trade logs (high risk)
- **crm_agent** — member records, leads, customer data (medium risk)
- **website_agent** — static site pages, CSS, JS, deploys (medium risk)
- **sales_agent** — outreach, pricing, demo follow-ups (low risk)
- **research_agent** — read-only market/competitor research (low risk)

## Relationship to `agent_system.scanner` (Codex)

These are two halves of one system, not duplicates:

- **`agent_system.scanner`** (Codex) is a **producer**. It scans the repo and
  emits `production_fix_plan.json`, where each task carries an `owner_agent`,
  `severity`, and `approval_required`.
- **`agent_system.controller`** (this) is the **router**. It takes work -  a typed
  request *or* a Codex fix-plan task -  resolves the owner to a canonical agent,
  derives risk, and applies one consistent approval gate.

```
agent_system.scanner (scan) -> production_fix_plan.json -> agent_system.controller (route) -> dispatch
```

### One identity, three vocabularies

The DB `agent_registry`, this controller, and Codex each named agents
differently. `agent_map.py` is the single source of truth that collapses them
onto **canonical slugs**, and the migration
`supabase/migrations/20260614010000_unified_agent_roster.sql` registers those
same slugs on the dashboard (a new `Owner` category). Keep the two in sync.

| Source | Example name | Canonical slug |
|--------|--------------|----------------|
| this controller | `website_agent` | `ux_agent` |
| this controller | `research_agent` | `research_agent` |
| Codex fix-plan | `compliance_agent` | `compliance_agent` |
| DB pipeline | `frontend-builder` | `ux_agent` |
| DB pipeline | `database-agent` | `database_agent` |
| DB pipeline | `production-ready` | `qa_agent` |

Route Codex's latest fix-plan through the controller:

```bash
python -m agent_system.controller.main --from-fixplan
python -m agent_system.controller.main --from-fixplan /path/to/production_fix_plan.json
```

> The migration is **manual-review, never auto-run** (CLAUDE.md rule 7). The
> `Owner` agents only appear on the dashboard after `supabase db push`.

## Risk model

| Category | Level |
|----------|-------|
| `read_only` | low |
| `customer_data_change` | medium |
| `website_change` | medium |
| `trading_logic_change` | high |
| `live_alert` | high |
| `payment_or_access_change` | critical |

## Approval gate

A task is held for approval when **any** of these are true:

- risk level is **high** or **critical**
- it sends a **live Telegram alert**
- it **deploys** code
- it edits **trading logic**
- it changes **CRM records**
- it touches **payment / access**

## How to run

Run from the **BCS repo root** so the package import resolves.

```bash
# Interactive prompt
python -m agent_system.controller.main

# Interactive + full decision trace
python -m agent_system.controller.main --debug

# One-shot
python -m agent_system.controller.main "the NVDA telegram alert did not fire this morning"

# One-shot + trace
python -m agent_system.controller.main --debug "send the live TSLA alert now"
```

No install step. Python 3.10+.

## Example inputs

```
the NVDA telegram alert did not fire this morning
how did last week's signals perform
update the pricing page hero copy and deploy it
update the CRM record for the new META lead
draft a follow-up email for the demo prospect
research how competitors price their options signal service
edit the trading logic for the SPY breakout strategy
issue a refund and revoke access for that subscriber
```

## Example outputs

`python -m agent_system.controller.main "the NVDA telegram alert did not fire this morning"`

```
  intent           : debug_alert
  selected_agent   : bcs_ops_agent
  required_context : trade_log, active_thesis, telegram_log
  risk_level       : low
  approval_required: False
  dispatch_plan    : Send this task to bcs_ops_agent with context: trade_log, active_thesis, telegram_log
  result           : dispatched (mock — no real agent called)
  reflection       : Routed 'debug_alert' to bcs_ops_agent at low risk; auto-cleared (no approval needed).
```

`python -m agent_system.controller.main "issue a refund and revoke access for that subscriber"`

```
  intent           : update_crm
  selected_agent   : crm_agent
  required_context : crm_records, member_profiles
  risk_level       : critical
  approval_required: True
  approval_reason  : critical risk level requires approval
  dispatch_plan    : Send this task to crm_agent with context: crm_records, member_profiles  [BLOCKED pending approval: critical risk level requires approval]
  result           : queued_for_approval (mock — not executed)
  reflection       : Routed 'update_crm' to crm_agent at critical risk; requires approval.
```

## Stage 2a — live queue routing (built)

The controller now consumes the dashboard's work queue. The Agents Command
Center inserts rows into `agent_run_requests`; the scheduled runner skill
(`.claude/commands/agent-runner.md`) drains it:

```
dashboard (/agents)  ->  agent_run_requests (queued)
        ->  runner skill pulls the row
        ->  python -m agent_system.controller.main --route-row '<row-json>'
        ->  decision: canonical agent, risk, approval, branch, recommended status
        ->  read-only + cleared      -> Task spawn in place (researcher / codehygiene / reviewer)
            mutating + cleared       -> Task spawn on branch <agent>/<date>/<topic> -> open PR
            sensitive / high-risk    -> status 'awaiting_approval' on the dashboard
```

- `queue_router.py` — pure decision brain for one queue row.
- `main.py --route-row '<json>'` — what the runner calls per row; prints a JSON
  decision.
- `.claude/commands/agent-runner.md` — the schedulable runner (`/loop 5m
  /agent-runner`).
- `.claude/commands/route.md` — the free-text twin of this router (the front door).
- migration `20260615000001_agent_run_requests_approval.sql` — adds the
  `awaiting_approval` status (manual-review).

**Safety posture (Stage 2b — branch isolation):** mutating work by an
ordinary-domain agent (`ux_agent`, `code_agent`, `business_ops_agent`,
`research_agent`) is cleared to auto-run, but only on an isolated branch named
`<agent>/<date>/<topic>` cut from `main`, ending at an open PR. The decision sets
`branch`, `base_branch: main`, `open_pr: true`, and `auto_merge: false` — it is
NEVER allowed to push to or auto-merge into `main`. Read-only actions (`scan`,
`review`) by read-only agents still run in place with no branch.

What still parks for human approval (no auto-run, even on a branch): high/critical
risk, and the sensitive-domain agents (`security_agent`, `compliance_agent`,
`database_agent`, `devops_agent`, `bcs_ops_agent`, `crm_agent`). The runner never
runs a migration, deploys an edge function, touches secrets, or edits trading
logic on its own.

```bash
PYTHONPATH=. python -m agent_system.controller.tests.test_queue_router   # 13/13
```

## Stage 2c — outcome learning (built)

Routing now learns from what happens after dispatch, so the autonomy line moves
with evidence instead of staying fixed. `outcomes.py` keeps a per-`agent:action`
track record; the PR-activity loop feeds it results:

```
routed branch -> PR opened
   PR merged clean   ->  main.py --record-outcome '{"agent":"ux_agent","action":"fix","result":"merged"}'
   PR reverted/CI red->  ... "result":"reverted" | "ci_failed" | "rejected"
```

- **Safety brake:** once an agent+action has >= 2 recent bad outcomes (and bad >=
  clean), `queue_router` pulls its normally-auto work back to `awaiting_approval`.
  This is what makes the wide auto-run lane safe to keep wide.
- **Trust surfaced:** every decision carries a `trust` block (`clean`, `bad`,
  `score`) so a human can widen the lane with evidence.
- **Carve-outs are policy, not learned:** a clean record never auto-runs a
  sensitive agent (security/compliance/database/devops/bcs_ops/crm), a migration,
  a deploy, or anything touching `main`. Trust only ever brakes; it never bypasses
  a hard gate.

```bash
PYTHONPATH=. python -m agent_system.controller.main --record-outcome '{"agent":"ux_agent","action":"fix","result":"reverted"}'
```

## What Stage 2d should add next

1. **Approve-to-promote** — let a staff member approve a parked sensitive task on
   the dashboard (an `approve` action that flips `awaiting_approval` -> `queued`,
   with an audit record of who approved), routing it onto a branch like the rest.
2. **LangGraph orchestration** — model the pipeline as an explicit graph with
   retry/branch edges instead of a linear method chain.
3. **Smarter intent + selection** — move from keyword matching to an
   LLM/embedding classifier; handle multi-intent requests.
4. **Memory that learns** — score past outcomes and let reflection adjust
   future routing (e.g. down-rank an agent that failed a task type).
5. **Confidence + fallback** — emit a routing confidence score and a path for
   `unknown` intents (clarifying question or default research_agent).
```

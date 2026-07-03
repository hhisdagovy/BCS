# /route — The front door: classify a request, pick the easiest path

Every request can come through here first. `/route` reads a plain-language ask,
decides **what kind of work it is**, and hands it to the skill or agent that
makes the job easiest. It is the human-language half of the controller: I do the
classification an LLM is good at, bound by the table below so the choice is
repeatable and you can see the rule I followed.

```
plain sentence ──[/route: classify against the table]──► skill / agent + branch
```

## How it works

1. Read the request. Pull out the signal words and the target (a page, a file, a
   domain, a ticker).
2. Match the strongest signal against the routing table.
3. State the routed decision in one line **before acting**:
   `route: "<request>" → <skill/agent> (<why>)`.
4. Hand off to that skill/agent. If the work mutates files, it runs on an
   isolated branch and ends at an open PR — never on `main` (see Branch posture).
5. If two routes tie or the ask is vague, say so and pick the broadest safe
   option (`orchestrator`), or ask one clarifying question.

## Routing table

| Signal in the request | Route to | Notes |
|---|---|---|
| "looks off / cramped / spacing / mobile / design" on a page | `frontend-builder` (via `/quick` if one page) | visual frontend |
| "rethink / redesign / this section feels wrong" | `/refine` → `frontend-builder` | teardown first |
| "quick / typo / tweak / change this text or value" | `/quick` | ≤ 2 files, no pipeline |
| "it's broken / error / 500 / not loading / blank" | `debug` | fast diagnosis + fix |
| "is it ready to ship / audit / what's left before launch" | `agent_system/scanner` (Production Ready Agent) | read-only report |
| "clean up / dead code / duplication / hygiene" | `/hygiene` → `/fix-hygiene` | scan then fix |
| "new signal page for <ticker>" | `/new-signal` | scaffold |
| "new guide for <topic>" | `/new-guide` | scaffold |
| backend / Flask / API endpoint / Python logic | `backend-builder` | |
| migration / schema / RLS / edge function | `database-agent` | writes files only; never runs/deploys |
| page transitions / animation between pages | `/page-transitions` | |
| "build me X" / multi-domain / new feature | `/ship` or `orchestrator` | fans out the pipeline |
| weekly legal review of the week's PRs | `legal-reviewer` | weekly batch, not a per-PR gate (Rule 13) |
| weekly "improve 1%" pass on how I understand you | `/operator-review` | weekly, Sat 00:00; operator-model files only |
| distill the week's self-grades into the injected card | `/distill-lessons` | weekly, Sun 00:30; memory/injector files only |
| "you keep getting X wrong" / "remember I prefer Y" / a correction | capture an operator-signal node now | tracks your tendencies (`operator-profile.md`) |
| process the dashboard queue | `/agent-runner` | drains `agent_run_requests` |

## Branch posture (applies to every mutating route)

When a route edits files, it does **not** work on `main`. It auto-runs on an
isolated branch and stops at an open PR for you to review and merge:

- Branch name: `<agent>/<date>/<topic>` — e.g. `ux_agent/2026-06-16/pricing-mobile`.
- Base branch is always `main`; the agent never pushes to or merges into `main`.
- No per-PR legal gate: PRs open without waiting on `legal-reviewer`. Legal review is a weekly batch over the week's PRs (Rule 13). Never auto-merge.

This is the same decision `agent_system/controller/queue_router.py` makes for a
structured queue row. `/route` is the front door for free-text; `queue_router`
is the front door for dashboard rows. Both end in the same place.

## What still parks for a human (never auto-runs, even on a branch)

These touch live systems, so the route stops and asks you first:

- Security / auth changes, admin gating
- Compliance / legal posture, trading-return claims
- Trading-engine or live-alert ("Algo") behavior
- **Running** a migration or RLS change (writing the `.sql` is fine; applying it is not)
- **Deploying** an edge function
- Anything touching `config.js` / secrets
- Anything that would push to `main` or auto-merge a PR

## Usage

```
/route the pricing page looks off on mobile
```
```
/route is the site ready to ship yet
```
```
/route NVDA signal page is throwing an error on load
```

For a one-line answer of where something *would* route without doing the work,
just ask — `/route` will print the decision line and stop.

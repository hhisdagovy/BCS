# /agent-runner — Process the Agents Command Center queue

The consumer for `agent_run_requests`. The dashboard (`/agents`) queues work;
this runner triages each queued request through the Agent Controller, executes
the safe ones, and parks everything sensitive for human approval. Schedule it on
an interval (e.g. via `/loop`) so the queue drains automatically.

This is the **router**, not a new agent. The Python controller decides; this
skill does the Supabase I/O and dispatches to the existing subagents.

## Usage

```
/agent-runner            process every queued request now
/agent-runner --dry-run  classify and print decisions, write nothing
```

Schedule it: `/loop 5m /agent-runner`

## Safety posture (Stage 2a)

Only **read-only** actions (`scan`, `review`) by read-only agents
(`research_agent`, `qa_agent`) auto-execute. Every mutating action
(`build`/`fix`/`custom`) and every sensitive agent (security, compliance,
database, devops, CRM, BCS ops) is parked in `awaiting_approval` for a human to
sign off on the dashboard. The runner never edits the site, DB, CRM, trading
logic, or sends alerts on its own.

## The loop (run in order)

1. **Read context.** Skim CLAUDE.md rules (auth guards, secrets, never
   auto-deploy / auto-migrate). The runner honors all of them.

2. **Pull the queue.** Via the Supabase MCP, select from `agent_run_requests`
   where `status = 'queued'`, oldest first. If empty, report "queue clear" and
   stop.

3. **Triage each row.** For every row, get the routing decision:

   ```bash
   python -m agent_system.controller.main --route-row '<row-as-json>'
   ```

   The JSON it returns has: `canonical_agent`, `risk_level`,
   `approval_required`, `approval_reason`, `auto_executable`,
   `recommended_status`, `dispatch_plan`.

4. **Act on the decision.**

   - **`approval_required: true`** → update the row: `status =
     'awaiting_approval'`, `result_summary = dispatch_plan`. Do nothing else.
     The dashboard surfaces it for a staff member.

   - **`auto_executable: true`** → execute it:
     1. update the row: `status = 'running'`, `started_at = now()`.
     2. spawn the mapped subagent via the **Task** tool (read-only work only):
        - `research_agent` → `researcher`
        - `qa_agent` + action `scan` → `codehygiene`
        - `qa_agent` + action `review` → `reviewer`
     3. on completion: update the row `status = 'done'` (or `'failed'`),
        `result_summary`, `finished_at = now()`, and insert an `agent_runs`
        log row (`agent_slug`, `run_type = action`, `status`, `summary`).

   - **Anything else** (unresolved agent, unknown action) → park as
     `awaiting_approval` with a note. Never guess on a mutating task.

5. **`--dry-run`** → do steps 2–3 and print a table of decisions, but make no
   Supabase writes and spawn no subagents.

6. **Report + re-arm.** Print a summary (processed / auto-run / awaiting
   approval / failed). If scheduled via `/loop`, it fires again next interval —
   do not poll with `sleep`.

## What this runner will NOT do (by design)

- Execute any `build` / `fix` / `custom` task automatically.
- Touch a sensitive agent's work (security, compliance, database, devops, CRM,
  bcs_ops) without approval.
- Run a database migration or deploy. Those stay manual (CLAUDE.md rules 7, 11).
- Approve its own work. Approval is a human action on the dashboard.

## Next increment (Stage 2b)

Once trusted, widen auto-execution to cleared mutating tasks behind an explicit
approval record, and add an `approve` action on the dashboard that flips
`awaiting_approval` → `queued` for the runner to pick up.

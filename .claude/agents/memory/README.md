# Agent Memory — Protocol

Every BCS subagent keeps a persistent memory file in this folder, one per agent:
`.claude/agents/memory/<agent-name>.md`. This is protocol for **all** agents.

The point is not record-keeping. The point is that each run is **better, more critical,
and more efficient than the last** because the agent stands on what it already learned.
A raw log does not do that on its own; a log is a diary, and a diary buried in 50 entries
teaches nothing. So every memory file has **two parts** and a **closed loop** between them.

## The two parts of a memory file

1. **`## Operating Lessons (read first)`** — a short, curated list of durable heuristics
   this agent has learned (max ~12 bullets, each one line). This is distilled knowledge,
   not history. It is the first thing the agent reads and the thing that actually improves
   its decisions. Keep it sharp: merge duplicates, delete what proved wrong, never let it sprawl.
2. **`## Log`** — the append-only history. One dated entry per invocation. Raw material that
   feeds the Lessons.

## The closed loop (run this every invocation)

1. **Read first.** Before doing anything, read your `Operating Lessons` and skim the last
   few `Log` entries (and the relevant section of `CLAUDE.md`).
2. **Read-receipt.** At the start of your work/output, state in one line which lessons you
   are applying this run: `Applied from memory: <lesson(s)>`. If you can cite none, you did
   not learn anything yet, and that is itself a signal.
3. **Act** on the task, held to those lessons.
4. **Grade and log.** Append a `Log` entry (format below) with a self-grade.
5. **Distill.** If the run produced a durable, reusable insight, promote it into
   `Operating Lessons`: add it, or sharpen an existing bullet. Curate, do not accumulate.
   This is the step that makes memory compound instead of pile up.

## Log entry format

```
### YYYY-MM-DD HH:MM UTC · <branch or session ref>
- Request: one line — what you were asked to do
- Applied: one line — which Operating Lessons you used this run (the read-receipt)
- Outcome: one line — files touched, pass/fail, or what you handed off
- Self-grade: N/10 across four axes (solved the ask · fit BCS conventions · avoided the AI-premium tells · efficiency) — one line on what cost points and how to hit 10 next time
- Clue: one line — something learned this run; promote it to Operating Lessons if durable
```

The self-grade is required and targets **10/10**. The fourth axis, **efficiency**, grades
whether the agent did its best work in the fewest moves: no wasted tool calls, no rework, no
re-deriving facts already in memory. Being critical of your own decisions is the job, not a
formality. If below 10, the note is how you close the gap next run.

## Rules

- One file per agent, named exactly after the agent (matches the `name:` in its definition).
- The `## Log` section is append-only. Never edit or delete prior log entries; the log is history.
- `## Operating Lessons` IS curated: you may rewrite, merge, and prune it. Keep it short and true.
- 2–4 lines per log entry plus the Clue. Durable signal, not a play-by-play.
- Create the file from the template below if it is missing.
- These files are working memory, not deliverables — never gate shipped work on them, and
  never put secrets or API keys in them.

## Template

```
# Memory — <agent-name>

Persistent memory for the `<agent-name>` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- (none yet)

## Log
<!-- append-only; newest at the bottom -->
```

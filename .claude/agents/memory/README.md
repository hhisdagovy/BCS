# Agent Memory — Protocol

Every BCS subagent keeps a persistent memory file in this folder, one per agent:
`.claude/agents/memory/<agent-name>.md`. This is protocol for **all** agents.

## Why

A lightweight, durable record of what each agent has been asked to do and what it
produced, across sessions. Not a transcript — just enough signal to give the next
run continuity.

## What to log

At the end of every invocation, the agent appends ONE entry to its own file:

```
### YYYY-MM-DD HH:MM UTC · <branch or session ref>
- Request: one line — what you were asked to do
- Outcome: one line — files touched, pass/fail, or what you handed off
```

## Rules

- One file per agent, named exactly after the agent (matches the `name:` in its definition).
- Append-only. Never edit or delete prior entries — the log is history.
- 2–4 lines per entry. Durable signal, not a play-by-play.
- Create the file from the template below if it is missing.
- These files are working memory, not deliverables — never gate work on them, and
  never put secrets or API keys in them.

## Template

```
# Memory — <agent-name>

Persistent log for the `<agent-name>` agent. Append-only. Newest entries at the bottom.
See `.claude/agents/memory/README.md` for the protocol.

<!-- entries below -->
```

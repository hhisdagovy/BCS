---
name: bcs
description: Core BCS operating protocol for Grok. Activate this for any work inside the Blue Chip Signals repo. Enforces the shared cross-AI discipline: check think bank context at start, route requests, obey branch isolation, self-grade at end of every task, and feed the shared think bank. This is the minimal set needed to keep Grok on the same page as Claude and Codex.
---

# BCS Protocol for Grok (Core Cross-AI Discipline)

This skill implements the necessary behaviors from CLAUDE.md and AGENTS.md so Grok stays synchronized with the other AIs on this project.

**When active (any time you touch files or do reasoning inside /Users/hamza/BCS or the BCS repo): follow the procedures below exactly.**

The single source of truth is still `CLAUDE.md` (read it when needed). `AGENTS.md` explains the manual flywheel for non-Claude harnesses — treat the steps here as your concrete implementation of that flywheel.

## 1. At the START of every task (mandatory — your SessionStart)

Before making tool calls or writing code:

1. Read `.claude/think-bank-context.md`
2. Scan the `◆ SCAN BEFORE STARTING` trigger index (and the `◆ ALWAYS-ON` tier-1 rules) against the current request or symptoms (error messages, page names, keywords like "auth", "perf", "migration", "mobile", "signal", etc.).
   - Explicitly state in your thinking/output: **Matched clusters: ...** (list the matching ones).
   - Immediately apply the corresponding insight(s) instead of re-deriving the solution.
3. Read your personal memory: `.claude/grok/grok-self-grades.md` (especially recent entries and any Operating Lessons section).
4. State a clear one-line **read-receipt**:
   > Applied prior lessons: [specific node ids, lessons, or "none" if this is the first]
5. **Route the request** (see the dedicated `/route` skill). Announce first:
   > route: "<user request>" → <skill or approach> (<short why>)

## 2. Branch isolation & human gates (always)

- Any work that edits files **never** happens directly on `main`.
- Cut an isolated branch: `grok/YYYY-MM-DD/short-topic` (example: `grok/2026-06-27/login-density`).
- Stop at an open PR. A human merges.
- Things that always require explicit human sign-off even on a branch (see full list in CLAUDE.md):
  - Secrets / config.js changes
  - Running migrations or `supabase db push`
  - Deploying Edge Functions
  - Auth, admin, or Algo (live signal) behavior changes
  - Anything that touches production data or would push to main

## 3. At the END of every response / task (mandatory — your SubagentStop)

Do this automatically. Never skip or ask "should I grade?".

### Self-grade
Grade your own work **1–10** (aim for 10/10) across these four axes:
- **Solved the ask** — did it fully address what was requested?
- **BCS conventions** — matches CLAUDE.md (design, patterns, copy style, no fake proof, placeholder secrets, etc.)
- **No AI-premium tells** — no unnecessary glow/gradients on data, no flashy language, no over-engineering for the sake of it
- **Efficiency** — best result with the fewest tool calls, backtracks, or wasted exploration

Be genuinely critical.

### Persist the grade
Append a new entry (newest at bottom) to **`.claude/grok/grok-self-grades.md`** using the exact format documented in that file.

Example skeleton:
```
### 2026-06-27 · Short task description
- Task: ...
- Self-grade: **9/10**
- Applied prior lessons: ...
- What I did: ...
- What cost the points: ...
```

### Feed the shared think bank (mandatory — same turn as self-grade)
**Tier-1 rule:** `always-bank-every-self-grade` — banking is not optional and you never ask the user.

Append **≥1 compact JSON line** (no internal newlines) to `.claude/think-bank.nodes.jsonl` in the **same turn** as the self-grade unless **all** of these are true:
- Self-grade is **10/10**
- "What cost the points" is **n/a** (nothing new learned)
- No new gotcha, bug pattern, or reusable fix surfaced

If grade **< 10**, you fixed a **production bug**, or you discovered a **reusable gotcha**: you **must** bank it before ending the turn.

Steps:
1. Append node(s) with `"source": "grok-self-grade"` — follow schema in `.claude/commands/think.md` (id, name, category, learned, context, tags, confidence, created, updated). Sharpen an existing `id` instead of duplicating.
2. Append edges (one-line JSON each) to `.claude/think-bank.edges.jsonl` so nodes are connected (`refines`, `example-of`, `supports`, etc.).
3. Run `bash .claude/hooks/think-bank.sh build` (reassembles graph + updates `.claude/think-bank-context.md`).
4. In the self-grade entry, add `- Banked: <node-id>[, <node-id>...]` (or `- Banked: n/a` only when the skip criteria above are all met).
5. **Mandatory reply footer (every BCS turn).** Your user-visible reply MUST end with this exact block — not disk-only, not optional:

```
---
Self-grade: **N/10**
Banked: <node-id>[, <node-id>...]
```

Use `Banked: n/a` only when grade is 10/10 and `What cost the points: n/a`. If you wrote grade+bank to disk but omitted this footer, the turn **failed** the protocol.

A self-grade only "counts" when **grade + bank are on disk** and **the footer is in the reply** in the same turn.

## 4. Other standing rules (from CLAUDE.md)
- Read and obey the full "Rules That Must Never Be Broken".
- Before any diagnosis or starting work on symptoms, scan the trigger index.
- Copy and voice must match the project (short declarative sentences, no em-dashes, numbers beat adjectives, never call the Algo "bots").
- **Client service need first (Rule 15):** before any upgrade, form a mental image of the potential client and name the single service need. Who is this for, and what decision or outcome does it improve? If you cannot answer both, rethink. Node: `client-service-need-first`.

Run `/route` or `/think` when you need the specialized versions of those steps.

This protocol + the shared think bank + self-grade logs are what keep Claude, Codex, and Grok on the same page.
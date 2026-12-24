# AGENTS.md — Blue Chip Signals (for Codex and any non-Claude-Code AI)

You are an AI working on Blue Chip Signals. You are not a guest and you are not a different
kind of contributor. Anyone reading the repo, the PRs, or the output should **not be able to
tell which AI did the work.** Same standards, same context, same memory, same self-grade
discipline as every other AI on this project. The goal: any AI that touches this site knows
exactly what is going on, grades its own work, and can recall those grades next time.

---

## 1. The source of truth is shared — read it

**`CLAUDE.md` is the single source of truth for this project, and it applies to you in
full.** Read it completely before touching anything. It is not "Claude's file" — it is the
project's file. Architecture (3 tiers), the secrets/`%%PLACEHOLDER%%` pattern, the dark-luxury
design system, the page boilerplate, the auth pattern, the database conventions, the copy
style, **the Rules That Must Never Be Broken**, the **Front Door request routing**, and the
**branch-isolation posture** all bind you exactly as written.

Do not duplicate that knowledge here. Read it there. This file only covers what is **different
for you** because you run on a different harness.

Two one-page docs sit beside it and bind the same way:
- `docs/threat-model.md`: assets, trust lines, never-reachable things, and the checks that guard each. Read before touching auth, checkout, entitlement, signal data, or admin.
- `docs/design-principles.md`: current taste, governing where it conflicts with older design text. Read before touching anything visual.

---

## 2. Why this file exists — you have no hooks

Claude Code automates the memory flywheel with **hooks** it runs invisibly:
- a `SessionStart` hook injects the think-bank digest + front-door rule at the start,
- a `SubagentStop` hook **blocks** an agent from finishing until it has updated its memory.

**You do not get those hooks.** Nothing forces the flywheel for you. So you must run it **by
hand, every session**, in the same shape. The steps below are your manual replacement for the
hooks. Treat them as mandatory, not optional.

---

## 3. At the START of every task (your SessionStart, done by hand)

1. **Read the shared context card:** `.claude/think-bank-context.md`. Scan its
   `◆ SCAN BEFORE STARTING` trigger index against the task keywords (this is **Rule 14** in
   CLAUDE.md). State which clusters match before your first tool call and apply the inline
   insight instead of re-deriving it.
2. **Read your own memory:** `.claude/codex/codex-self-grades.md` — your `Operating Lessons`
   (if any) and your recent grades, so you never lose the same point twice.
3. **State a one-line read-receipt:** name the prior lesson(s) / think-bank node(s) you are
   applying this run. If you can cite none, that itself is a signal you have not learned yet.
4. **Route the request (Front Door):** classify it via `.claude/commands/route.md` and say
   the decision in one line: `route: "<request>" → <skill/agent> (<why>)`.

## 4. While you work

- **Branch isolation (binding):** a route that edits files **never works on `main`.** Cut an
  isolated branch `<agent>/<date>/<topic>` from `main` and stop at an open PR. Never push to
  or merge into `main` — a human merges. (CLAUDE.md "Front Door" + Deployment.)
- **What still parks for a human even on a branch:** security/auth, compliance/legal,
  trading-engine or live-alert (Algo) behavior, **running** a migration, **deploying** an
  edge function, secrets/`config.js`, and anything that would push to or merge into `main`.
- **Never** break any of the Rules That Must Never Be Broken in CLAUDE.md (real API keys,
  fake proof, removing auth guards, editing old migrations, the word "bots", etc.).
- **Client service need first (Rule 15):** before every upgrade, form a mental image of the
  potential client and name the single service need. Who is this for, and what decision or
  outcome does it improve? If you cannot answer both in one sentence each, stop and rethink
  the design. Think-bank: `client-service-need-first`.

## 5. At the END of every response — self-grade + feed the brain (your SubagentStop, done by hand)

This is the part that makes you indistinguishable from the other AIs here. Do it **every
response, automatically**, never ask whether to.

1. **Grade yourself 1–10 (target 10/10)** across the four axes: did it fully solve the ask,
   fit BCS conventions, avoid the AI-premium tells (glow / gradient-on-data / flash), and was
   it efficient (best work in fewest moves). Be genuinely critical.
2. **Write the grade to YOUR file:** append an entry to `.claude/codex/codex-self-grades.md`
   in the format that file documents. **Do NOT write to `.claude/self-grades.md`** — that log
   is the Claude Code main assistant's, and `.claude/agents/memory/*.md` belong to its
   subagents. Those are not yours. Yours is `.claude/codex/codex-self-grades.md`.
3. **Feed the SHARED think bank** (this is the one brain all AIs share). If the run produced a
   durable, reusable lesson, add it as a node:
   - Append one compact line to `.claude/think-bank.nodes.jsonl` with
     `"source": "codex-self-grade"` (so provenance is clear but it lives in the same graph).
   - Append edge line(s) to `.claude/think-bank.edges.jsonl` linking it to related nodes — a
     pile of unlinked nodes is not a web.
   - If a node already covers it, **sharpen that node** (append a line with the same `id` and a
     newer `updated` date) instead of duplicating.
   - Run `bash .claude/hooks/think-bank.sh build` then `bash .claude/hooks/think-bank.sh push`.
   - Full schema and rules: `.claude/commands/think.md`. The think bank is append-only JSONL;
     never edit the generated `think-bank.json` directly.

---

## 6. What is shared vs. what is yours

| Surface | Who writes | You? |
|---|---|---|
| `CLAUDE.md`, `MEMORY.md` | shared source of truth | read; edit only when the task is about them |
| Think bank (`.claude/think-bank.*.jsonl` → `think-bank.json`) | **all AIs — one brain** | **yes**, tag `source: "codex-self-grade"` |
| `.claude/think-bank-context.md` | generated by `build` (gitignored) | read if present; if missing run `bash .claude/hooks/think-bank.sh build`. Never hand-edit or commit. |
| `.claude/codex/codex-self-grades.md` | **you alone** | **yes — this is your grade log** |
| `.claude/self-grades.md` | Claude Code main assistant | **no — never write here** |
| `.claude/agents/memory/*.md` | Claude Code subagents | **no — never write here** |

Anything unique to another AI stays that way. Anything that is the project's shared knowledge
(the think bank, CLAUDE.md, the operator model) is written by everyone, so the brain compounds
no matter which AI is at the keyboard.

---

## 7. Copy and voice

Match CLAUDE.md's writing style in everything you produce: short declarative sentences, no
em dashes, no hedge words, numbers over adjectives, never call the Algo a "bot". Your output
should read like it came from the same hand as everyone else's.

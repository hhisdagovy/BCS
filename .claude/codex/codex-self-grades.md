# Self-Grades — Codex

Running self-assessment log for **Codex** (and any non-Claude-Code AI that runs under
`AGENTS.md`). After every response, grade 1–10 (target 10/10), name what cost the points,
and the fix. Append-only, newest at the bottom.

This file is Codex's alone. The Claude Code main assistant grades in `.claude/self-grades.md`
and its subagents grade in `.claude/agents/memory/<agent>.md` — never write to those. The
**think bank is shared**: every grade here also becomes a node in `.claude/think-bank.json`
(via the JSONL sources) tagged `"source": "codex-self-grade"`, so one brain holds what all
AIs learn. See the Self-Grading Protocol in `AGENTS.md` and `CLAUDE.md`.

Entry format (mirror the main log so the two are indistinguishable in quality):

```
### YYYY-MM-DD · <short task title>
- Task: <what was asked>
- Self-grade: **N/10**
- Applied prior lessons: <which Operating Lessons / think-bank nodes you used this run>
- What I did: <the substance>
- What cost the points: <the gap, and the concrete fix that would have earned 10>
```

---

<!-- Codex appends its first graded entry below this line. -->

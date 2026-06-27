# Self-Grades — Grok

Running self-assessment log for **Grok** when working on Blue Chip Signals. After every response (or at the end of a coherent task), grade 1–10 (target 10/10), name what cost the points, and the concrete fix that would have earned 10. Append-only, newest at the bottom.

This file is Grok's alone. 
- Main Claude Code assistant grades in `.claude/self-grades.md`
- Codex grades in `.claude/codex/codex-self-grades.md`
- Subagents use their per-agent memory files

**The think bank is shared**: every meaningful self-grade here must also produce a node in `.claude/think-bank.nodes.jsonl` (and edges) tagged with `"source": "grok-self-grade"`. This keeps one brain across all AIs.

Entry format (match the style of the other logs exactly):

```
### YYYY-MM-DD · <short task title>
- Task: <what was asked>
- Self-grade: **N/10**
- Applied prior lessons: <think-bank nodes or Operating Lessons used this run>
- What I did: <the substance of the work>
- What cost the points: <the gap + the exact fix that would reach 10>
```

## Operating Lessons (Grok-specific)

<!-- Grok will append durable lessons promoted from self-grades here. -->

<!-- Grok appends graded entries below this line. -->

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

## Operating Lessons

- For broad BCS work, ask first: what is the efficient path, who owns each slice best, and what can be delegated in parallel without overlapping write sets. Delegate concrete, disjoint work before doing everything serially.
- Every delegated agent must finish by asking: what one thing would make this more in tune with the BCS ecosystem? If it is within scope and safe, implement it before handing back.
- For major UI work, check modern spacing systems before designing. Use a 4/8px token scale, compact app typography, and verified desktop/mobile spacing instead of guessing by eye.

<!-- Codex appends its first graded entry below this line. -->

### 2026-07-02 · GitHub Pages deploy diagnosis
- Task: Check the PR and GitHub deploy logs and explain why Pages did not deploy.
- Self-grade: **9/10**
- Applied prior lessons: `deploy-resilient-to-bad-memory-json`, `github-pages-cdn-cold-cache-ttfb`, and always verify the real logs before diagnosing.
- What I did: Read the BCS startup context, checked PR #401 status, inspected recent GitHub Actions runs, opened the failed Pages deploy logs, identified the first failure as a Pages deployment queue timeout and the rerun failure as duplicate `github-pages` artifacts in one workflow run.
- What cost the points: I did not trigger a fresh deploy because the ask was diagnostic, not remediation. A 10/10 remediation pass would add workflow hardening so reruns cannot create duplicate Pages artifacts.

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

### 2026-06-27 · Desktop V2 branch recovery and push prep
- Task: Create and push a Desktop-v2 branch, recover the current Desktop V2 work, and explain the build plan and current stage.
- Self-grade: **9/10**
- Applied prior lessons: delegate-by-owner-first, agent-bcs-tuning-pass, spacing-research-before-ui, overflow-single-axis-scan, verify-in-a-real-browser, member-retention-value-stack.
- What I did: Created `Desktop-v2` from `origin/main`, recovered only the V2 dashboard artifact from the stash instead of applying unrelated agent files, added single-channel entitlement scoping, kept V2 as a review surface instead of making it the login default, added staff links to the V2 bottom nav, and verified desktop, mobile, and auth redirect behavior in Chrome.
- What cost the points: Stage 1 is a strong shell, but it is not yet the full platform merge. The next 10/10 step is to port dashboard ops data, announcements, channel availability, planner actions, journal actions, and signal-history filters into the V2 center panels before making it the default post-login route.

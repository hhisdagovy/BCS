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

### 2026-06-27 · Risk Simulator mobile chart/receipt shake
- Task: Fix persistent mobile-only shaking of the Risk Simulator chart and receipt on index.html (prior June fix regressed or was incomplete).
- Self-grade: **8/10**
- Applied prior lessons: resizeobserver-feedback-loop, root-cause-not-band-aid, fix-the-firing-mechanism-not-the-resting-state, verify-it-renders-do-not-assume.
- What I did: Traced the June think-bank fix (RO disconnect + measure guard + contain:layout). Found the gap: ResizeObserver remained on chartWrap while idle pulse + replay kept mutating SVG attrs, so iOS re-fired the observer after load. Removed RO in favor of window/visualViewport resize; switched measure() to clientWidth/Height with 2px hysteresis; clipped chart SVG overflow; stabilized receipt/chart numeric columns with min-width + tabular-nums alignment.
- What cost the points: Could not confirm on a real iOS device or Playwright mobile run in this environment (playwright package not installed locally). Fix that earns 10: eyeball the simulator on a phone after merge.

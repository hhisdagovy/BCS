# /distill-lessons — Weekly consolidation of every grade log into the injector

Runs once a week (scheduled: **Sunday 00:30**, after Saturday's /operator-review).
Raw grade logs are write-only memory — lessons compound only when they are
periodically consolidated into what actually gets injected at session start
(the SessionStart digest + BCS context card). This command is that consolidation.

It is designed for the **weakest model that might run it**: every step is a
checklist with a hard gate, and every judgment call has a stated default.

---

## Scope — only these files

Read (the sources):
- `.claude/self-grades.md` — main assistant grades
- `.claude/grok/grok-self-grades.md` — Grok grades
- `.claude/codex/codex-self-grades.md` — Codex grades
- `.claude/agents/memory/*.md` — agent Logs + Operating Lessons
- `.claude/think-bank.nodes.jsonl` — current node set

Write (the injector):
- `.claude/think-bank.nodes.jsonl` + `.claude/think-bank.edges.jsonl` (append-only)
- `.claude/agents/memory/*.md` — Operating Lessons sections only
- `.claude/distill-state.json` — last-run marker
- `.claude/reports/distill-YYYY-MM-DD.md` — the report

Never touch: product code, `.claude/hooks/*`, CLAUDE.md, migrations, edge functions.
If a lesson implies a code/hook change, note it in the report for a normal route — out of scope here.

---

## Steps

0. **Step 0 (scheduled-run rule):** `git branch --show-current` — checkout `main` if
   not on it, pull, then cut `distill/<YYYY-MM-DD>` from main. Diff
   `.claude/distill-state.json` on disk vs `git show main:...` and trust the newer.

1. **Collect the window.** Read `last_run` from `.claude/distill-state.json`
   (default: 7 days ago). Extract every grade entry dated after it, from all four
   source families. Count entries per source so the report can prove coverage.

2. **Tally the point-losses.** For each entry, classify "what cost the points" into
   a short cause phrase. A cause that appears **≥2 times in the window** (or ≥3 times
   all-time) is a distillation candidate. One-offs are not — skip them.

3. **Reconcile each candidate against the bank** (dedupe is mandatory):
   - Node already covers it → **sharpen** that node (supersede: append a line with
     the same `id`, updated text, newer `updated` date). Never add a duplicate.
   - No node → **add** one, categorized, linked with ≥1 edge, one compact JSONL line.
   - Node proved wrong by the week's evidence → supersede it with the correction,
     or lower `confidence`. Never delete lines (append-only).

4. **Enforce the tier-1 cap.** After changes, count `tier: 1` nodes in the assembled
   bank. **Hard cap: 15.** If over:
   - Merge near-duplicates into one canonical node (point the merged node's
     `learned` at the canonical id, set it `tier: 2`).
   - Demote narrow/context-specific rules to `tier: 2` **with triggers** so they
     surface via the scan index instead. A tier-1 slot is for rules that apply to
     *every* response; everything else is a trigger-indexed lookup.
   - Default when unsure: demote the most narrowly-scoped node.

5. **Trim agent Operating Lessons.** Each `.claude/agents/memory/*.md` Operating
   Lessons section: max 12 bullets, no duplicates, no contradictions (a RESOLVED
   bullet and a flag-every-cycle bullet for the same issue cannot coexist —
   keep the one supported by the newest evidence). Promote durable Log-only lessons
   into Operating Lessons; these bullets are injected verbatim every session.

6. **Rebuild + verify.**
   ```bash
   bash .claude/hooks/think-bank.sh build
   bash .claude/hooks/think-bank.sh push   # only if .env creds exist; skip cleanly if not
   ```
   Gate: the card renders, tier-1 count ≤ 15, `node scripts/test-replay.mjs` untouched
   (this command never touches product code, so no product tests are needed —
   the gate is the card itself).

7. **Write the report** to `.claude/reports/distill-YYYY-MM-DD.md`: entries read per
   source, causes tallied (with counts), nodes sharpened/added/demoted/merged,
   tier-1 before/after, and — the honesty section — lessons that were **cited but
   violated anyway** this week (the read-receipt said applied, the grade shows the
   same loss). Those are enforcement gaps, not wording gaps; recommend a rail
   (script/hook/checklist), not a rewording.

8. **Update state:** write `{"last_run": "<today>", "entries_read": N, "tier1_count": N}`
   to `.claude/distill-state.json`.

9. **Self-grade + bank** in the same turn (persist-self-grades applies to this
   command too). Commit everything together, push, open a PR. Never merge — a human merges.

---

## The three questions this run must answer (first principles)

1. **What actually cost points this week?** (evidence, not vibes — counts per cause)
2. **Is the fix a wording change or a rail?** If the same lesson was cited and still
   violated, wording has failed — recommend enforcement (script, hook, template).
3. **Would a weaker model following the injected card avoid the same losses?**
   If not, the card entry is underspecified — sharpen it until the correct action
   is derivable without judgment.

---

## Scheduling (one-time setup)

Per BCS convention the schedule lives in a **Claude Code scheduled session**
(same mechanism as `/legal-review`, `/operator-review`, and the daily perf cycle):
weekly, **Sunday 00:30**, prompt: `/distill-lessons`. To run by hand, invoke
`/distill-lessons` any time.

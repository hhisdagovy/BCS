# Operator Review — 2026-07-11 (weekly)

## Read-receipt
Applied T1–T8 as the lens going in, particularly T2 (verify in a real browser before
claiming done), T3 (lead with the root fix, prune band-aids), T4 (prove-then-mechanize),
T5 (act on the bold interpretation), T6 (never skip the self-grade protocol).

## What the week showed

- `node scripts/operator-mine.mjs --since 2026-07-04` found **zero** new correction
  signals — no "no", "actually", "I told you" language from Hamza in this window.
- Commit history (2026-07-04 → 2026-07-10) was dominated by routine automated cycles:
  perf-optimize sweeps (faq, home x2, pricing, track-record, signal-aapl, signal-amzn),
  weekly lesson distillation x2, legal review, hygiene fixes, and one live debug
  (briefing 500 — missing `os` import).
- No direct Hamza-authored correction this week, but the self-grade log itself surfaced
  a real, repeated pattern worth folding into the model: the `perf-state-check-head-vs-disk`
  lesson was cited in the read-receipt and then **still violated** twice in a row —
  2026-07-06 (perf-optimize: pricing, 8/10, "lost a full cycle... should have run
  `git checkout main` before the very first read") and again 2026-07-09 (perf-optimize:
  signal-aapl, **6/10**, "the exact mistake flagged in the 2026-07-06 and 2026-07-08 logs
  — this lesson has now been logged 3 times without becoming a hard first step"). A
  parallel case hit the same shape on 2026-07-07 (weekly distillation, 7/10): a bank-write
  lesson was cited and still not verified on disk before the report was drafted around it.
- CLAUDE.md's flywheel already states the house rule for this exact shape: "when a lesson
  was cited but still violated, the fix is a rail, not a rewording." This week's evidence
  is a clean, three-instance confirmation of that rule as it applies to *how Hamza expects
  corrections to compound* — which is squarely T3 territory (prefers the root fix over
  layering another band-aid), just not yet reflected in T3's wording.

## The one 1% change

**Sharpened T3** (`operator-prefers-simplest-root-fix` in the think bank, and the T3 row +
Live Model line in `operator-profile.md`) with this week's evidence: a lesson that gets
cited in a read-receipt and then re-violated is itself a band-aid. The standing
expectation, now made explicit in the tendency, is to escalate to a hard rail (script
gate, Stop hook) the same run the repeat is caught — not to re-bank the same reminder a
third or fourth time. This is a sharpen, not a new node (no duplicate created); `updated`
bumped to 2026-07-11 on `operator-prefers-simplest-root-fix`.

No candidate this week justified a new tendency, a promotion, or a decay — the six active
predictions held cleanly and the evidence fit an existing node exactly.

## Prediction hit-rate

All 7 Live Model lines (T1, T2, T6, T3, T4, T5, T7) held this week — 0 refutations, per
`operator-mine.mjs` finding zero correction signals. T3 gained sharper mechanism detail
from independent self-grade evidence rather than from a live refutation.

## Applied
- `.claude/operator-profile.md` — T3 row + Live Model T3 line sharpened, Operator Log
  entry appended.
- `.claude/think-bank.nodes.jsonl` — `operator-prefers-simplest-root-fix.learned` extended
  with the 2026-07-05→07-09 evidence, `updated: 2026-07-11`.
- `bash .claude/hooks/think-bank.sh build` — rebuilt (201 nodes, 301 edges).
- `bash .claude/hooks/think-bank.sh push` — pushed to Supabase (`.env` creds present).

## Out of scope (noted, not acted on)
The repeated perf-state branch-check miss is itself a candidate for a literal script-level
gate in the perf-optimize routine (a step-0 check before any Lighthouse run). That is a
tooling/process change to `agent_system` or the perf-optimize skill, not the operator
model — flagged here for `/refine` or a follow-up hygiene/rail pass, not acted on in this
run per this command's scope (operator-learning surface only).

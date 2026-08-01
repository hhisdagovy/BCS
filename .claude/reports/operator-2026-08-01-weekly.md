# Operator Review — 2026-08-01 (weekly)

## Read-receipt

Tendencies in play at session start: T2 (verify the render), T3 (root fix over
band-aids), T4 (compounding systems), T9 (a repeated instruction is final). All four
showed up in this week's filings — see below.

## What the week showed

**Filings scanned:** `git log --since="7 days ago"` (2026-07-25 → 2026-08-01, ~70
commits, dominated by the Rotation Atlas / sector-flow build and a dashboard heat-tape
feature), the week's `.claude/self-grades.md` entries, and
`node scripts/operator-mine.mjs --since 2026-07-25`.

- **`operator-mine.mjs` found only 2 weak candidates**, both dated 2026-07-26 (circle
  vs. stacked mobile controls) and both already folded into existing Operating Lessons —
  no new direct user correction this week (Hamza's only explicit interventions were
  scope/config asks — "push to main," "FINNHUB_API is the Railway variable name" — not
  corrections of my approach).
- **T9 fired cleanly twice, no re-litigation needed:** the 2026-07-31 sector
  fast-forward-to-main and the 2026-08-01 nav-entry push both applied
  `dont-relitigate-merge-instructions` — stated the branch-isolation posture once,
  proceeded on confirmation, no second ask in different clothing.
- **T2 recurred for at least the sixth time**, but in a new shape worth banking: on
  2026-08-01 (dashboard ticker-slider removal, graded 9/10) the point loss was
  self-caught, not user-caught, and the self-grade text itself used the literal phrase
  "sound by construction" while explaining why a point was lost. Six-plus weeks after
  this became a tier-1 rule, restating the rule has not been enough to stop a
  grep-verified, non-rendered deletion from being called done.
- **T3/T4 held without new evidence** — no band-aid-layering or systemization moment
  this week distinct from what's already on record.
- Two strong **non-operator** engineering lessons surfaced this week
  (`size-the-fetch-to-what-the-ui-renders`, `ship-a-reason-field-on-every-degraded-
  response`) — these are self-caught engineering misses, not Hamza corrections, so per
  scope they stayed in Operating Lessons / process nodes, not the operator model.

## The one 1% change

**Sharpened, not added.** `verify-in-a-real-browser` (canonical node, tier 1) and the
operator-profile T2 row + Live Model line all got the same tightening: the exact phrase
**"sound by construction"** appearing in a self-grade draft is now named as the hard-stop
trigger — the rule stops being a general reminder and becomes a specific self-check on
the words I'm about to type. Rationale: a rule cited and reinforced six-plus times
without changing behavior is not a wording problem, it's missing a concrete trigger.
Naming the literal self-tell is the smallest lever left before this needs a hard rail
(a pre-commit/pre-report grep for the phrase) — flagged as the next escalation if it
recurs a seventh time.

Applied to:
- `.claude/think-bank.nodes.jsonl` — new dated entry for `verify-in-a-real-browser`
  (sharpen, `updated: 2026-08-01`, added `"sound by construction"` to `triggers`).
- `.claude/operator-profile.md` — T2 evidence row and Live Model line updated;
  Operator Log entry appended.
- Rebuilt (`think-bank.sh build`) and verified (`npm run verify:think-bank` — health OK
  with only soft connectivity notes) in the same session; pushed to Supabase
  (`.env` creds present).

## Prediction hit-rate

All 8 prior Live Model lines held this week — 0 refutations. T9 confirmed twice more
(now 3 confirming instances). T2's underlying model was right (it correctly predicted I
would need to verify a render) but its *enforcement* is the part that keeps missing —
that's the gap this sharpen targets. No new tendency added; no product code touched.

# Operator Model — Weekly Review, 2026-08-08

Scope: the operator-learning surface only (`.claude/operator-profile.md`, `operator`-category
think-bank nodes, `.claude/self-grades.md`, the past 7 days of commits/PRs). No product code
was touched.

**Read-receipt (tendencies in play this run):** T2 (verify the render), T3 (root fix, escalate
a twice-cited rail), T4 (systemize once a pattern proves out), T6 (self-grade in-turn),
T9 (a repeated instruction is final).

---

## What the week showed

**Filings:** ~55 commits, PRs #569–#595. Main threads: the measured contract-return ranges and
member P&L replay on `track-record` / `signal-history`, the support-channel change (Telegram
kept, phone dropped), the roadmap treasure-map rebuild, three perf-cycle sections, hygiene
cycle 9, and two CI/deploy repairs.

**Mining:** `node scripts/operator-mine.mjs --since 2026-08-01` → *"No new correction signals
found."* Fifth consecutive week with zero direct user corrections in the mining window. The
signal was in the grade log, not the miner — consistent with prior reviews.

**The pattern that surfaced.** Three separate point-losses this week share one root, and it is
not a coding lesson — it is a fact about how Hamza encounters this system:

| Date | Grade | How the problem arrived |
|------|-------|-------------------------|
| 2026-08-04 | 9/10 | Pages deploy silently skipped from 14:51 UTC; #578's dashboard fix sat undeployed. Nothing showed red. |
| 2026-08-06 | 7/10 | "Checks sit queued and GitHub Pages has not been redeploying." Two compounding causes: Test self-cancelling on main, and `deploy-pages` timing out into its own retry. |
| 2026-08-07 | 7/10 | `methodology-check.mjs` still pinned to `DEFAULT_ASSUMPTIONS` after the page moved to `MEASURED_ASSUMPTIONS` — main went red *after* the merge. |

Every one is a **production symptom**, not a defect spotted in a diff. And the two runs that
closed the week at 10/10 (the P&L panel redesign and its header removal) both explicitly cite
running the full CI parity block locally *before* pushing as what earned the score. The
contrast is clean enough to be a rule, not an anecdote.

---

## The one 1% change

**Added T10 — `operator-reports-symptoms-at-the-deployed-surface`** (think-bank node, `category:
operator`, `source: operator-signal`, `confidence: high`, **tier 2**).

> Hamza does not read diffs to find breakage; he notices the live site. "Verified locally" is
> not the bar he measures against. A merge is done when main's Test is green **and** the
> `github-pages` deployment actually completed at that ref. A silently skipped deploy is the
> worst failure mode for him: nothing shows red, and the site just stops updating.

Actionable form now injected at SessionStart as a new `[hypothesis]` Live Model line:

> You see breakage on the live site, not in the diff — run the CI parity block before pushing,
> and confirm the Pages deploy landed at main's HEAD before saying done (T10).

**Why an add and not a sharpen.** T2 already covers verifying the *rendered browser result*.
It does not reach the post-merge deployed state, which is a different check at a different
moment against a different signal (a GitHub deployment record, not a screenshot). No existing
node claimed that ground.

**Why tier 2 and not tier 1.** Tier 1 is at its documented 15-node cap; promotion there is a
swap, never an add, and nothing currently at tier 1 has decayed enough this week to earn
demotion. T10 enters at tier 2 and can climb once it fires across another distinct task.

Edges added: `extends → operator-verifies-the-render`; `supports →
copy-pinned-guards-follow-the-constant`, `deploy-gated-on-test-dies-when-test-self-cancels`,
`think-bank-verify-is-the-ci-gate`.

**Verified, not assumed:** appended to `.claude/think-bank.nodes.jsonl` (never the generated
JSON), rebuilt with `bash .claude/hooks/think-bank.sh build`, then re-read
`.claude/think-bank.json` and asserted the node id is present — 442 nodes, 761 edges.
`npm run verify:think-bank` exits 0 (the actual CI gate; `build` only prints a count).
`think-bank.sh push` to Supabase completed — `.env` creds were present.

---

## Prediction hit-rate

**8 of 8 standing Live Model lines held. 0 refuted.**

| Line | Outcome this week |
|------|-------------------|
| T2 — check the rendered result | **Held, and fired well.** Both 10/10 runs verified in a real browser via `getComputedStyle` diffs at 1280 and 375px. Last week's sharpening (the phrase "sound by construction" as a hard stop) did not recur. |
| T1 — bold concept on the first pass | Held. The P&L panel redesign diagnosed three structural faults before styling; no "think bigger" follow-up. |
| T6 — enforce the self-grade protocol | Held. 25 graded entries this week, all written in-turn. |
| T3 — simplest root fix, escalate a twice-cited rail | Held. The deploy fix went to the two real causes in the workflows rather than a retry band-aid. |
| T4 — compounding systems | Held. `scripts/encode-ornament.py` shipped to make the footer re-encode reproducible rather than one-off. |
| T5 — pick the bold interpretation | Held. No clarifying ping-pong on record. |
| T7 — smaller-than-default text, legibility floor | Held (not exercised adversarially). |
| T9 — a repeated instruction is final | Held. The "merge all open PRs into main" run flagged nothing twice and executed. |

Cumulative: 5 consecutive weeks at 0 refutations. That the miner keeps returning empty while
the *grade log* keeps yielding tendencies is itself worth watching — if this repeats a third
time, the 1% move should be extending `operator-mine.mjs` to read the structured
`**Self-grade: N/10.** Cost:` lines rather than only correction phrasing.

---

## Noted, out of scope

- The `pre-commit-branch-reverify` rail (escalated 2026-07-18, re-flagged 2026-07-25) is still
  unbuilt. Product/tooling code, so out of scope for this command — it belongs to a `/refine`
  or fix pass. Third consecutive review noting it; per T3's own threshold that is exactly the
  band-aid pattern the tendency describes, and it now needs building rather than re-noting.
- Local `main` had one unpushed commit (`7198dcb`, the 2026-08-07 hygiene report) and was 11
  behind `origin/main` at the start of this run. This branch was cut from `origin/main`.
  Someone should reconcile local main; not this command's business.

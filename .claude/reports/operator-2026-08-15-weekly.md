# Operator Review — 2026-08-15 (weekly)

Scope: operator-learning surface only (`.claude/operator-profile.md`, `operator`-category
think-bank nodes, `.claude/self-grades.md`, the past 7 days of commits/PRs). No product code.

**Read-receipt.** Tendencies in play this run: **T3** (a rail recommended twice is already
the trigger — build it, don't write a third recommendation), **T2/`think-bank-verify-is-the-ci-gate`**
(verify the artifact, don't trust a command's count), **T4** (prove it, then mechanize),
**T6** (grade in-turn).

---

## 1. The week's record

Commits since 2026-08-08: 22, all `.claude/` bookkeeping and routine cycles — hygiene
cycle 10 (js, crm, css, src-lib, signal-pages, guide-pages, root-html, backend, edge,
auth-js, admin-pages, member-pages: all clean), five daily perf cycles (faq ×4,
roadmap-contact ×1: all clean), the weekly legal batch (#600, PRs #574–#599), the weekly
distill (#599), last week's operator review (#596), and one 8-PR merge to main (#591,
#596–#601, #603) that also repaired a malformed think-bank node.

Self-grades in window: 6 entries, all 9/10, **zero user corrections**. Every point-loss
was self-caught: a wrong-section Lighthouse pass off a stale state file (08-11), a
conflict resolver written on the second collision instead of the first (08-11), an
uncommitted-state judgment call (08-10).

Notable: no production-symptom report from Hamza this week — the failure mode that
created **T10** last week did not recur.

## 2. Mining

```
node scripts/operator-mine.mjs --since 2026-08-08
→ No new correction signals found since 2026-08-08.
```

Sixth consecutive empty run. **This week that result was investigated rather than
recorded**, which is where the review's one change came from.

## 3. The 1% change — fix the instrument

Last week's self-grade (08-08, 9/10) said the honest fix was to make the miner extension
"next week's change without waiting for further evidence," and T3's tightened threshold
makes a twice-recommended rail an immediate build. So this run built it.

**The 08-08 hypothesis was wrong.** The theory was that the miner scanned the wrong
*field* (correction phrasing instead of the structured `Self-grade: N/10. Cost:` lines).
The actual cause was one line in the entry splitter:

```js
if (/^###\s/.test(line) || /^- Date:/.test(line)) {   // before
```

The grade log has used `###` headings historically, but **every entry written since
2026-08-01 uses `##`**. Unrecognised headings do not error — they fold into the previous
entry. So all 155 recent entries inherited the date of the last `###` heading
(`### 2026-08-01 · Remove the live ticker slider…`), and any `--since` newer than that
filtered the entire recent window out of existence.

Six "clean" weeks were a parse failure reported as a clean record.

**Fix:** the splitter now accepts `##` / `###` / `####` (plus the legacy `- Date:` form).
Verified by counting parsed records, not by trusting the empty result:

| | before | after |
|---|---|---|
| entries parsed | 140 | **295** |
| last entry seen | 2026-08-01 | **2026-08-11 — Merge all 8 open PRs to main** |

Re-run after the fix still reports zero candidates for 08-08→08-15 — but that is now an
**honest** zero, consistent with a week of six self-caught 9/10s and no user corrections.

**Node sharpened** (not duplicated): `operator-miner-reads-the-wrong-field` keeps its id,
`updated` bumped to 2026-08-15, rewritten around the real root cause and generalised into
a durable rule — *when a scanner reports clean N times running while a human reading the
same source finds signal every time, suspect the parser before the heuristic, and count
parsed records before trusting an empty verdict.* Two edges added (to
`verify-in-a-real-browser`, `think-bank-verify-is-the-ci-gate`).

Rebuilt (450/454 nodes, 777 edges), `npm run verify:think-bank` exit 0, node asserted
present in the assembled JSON, pushed to Supabase (creds present).

## 4. Prediction hit-rate

| Live Model line | Status this week | Evidence |
|---|---|---|
| T2 — check the rendered result; "sound by construction" is a stop sign | **held** | perf cycles all measured live prod via Lighthouse; #603 merge verified CI green on main before claiming done |
| T1 — bold complete concept first pass | **held** (untested) | no design/premium-surface work in window |
| T6 — self-grade protocol in-turn | **held** | 6/6 sessions graded in-turn, none prompted |
| T3 — root fix over band-aids; rail recommended twice = build it | **held, and enacted** | this run built the miner fix instead of writing a third recommendation |
| T4 — compounding systems; prove then mechanize | **held** | 08-11 merge wrote a semantic `perf-state.json` resolver rather than hand-editing four identical conflicts |
| T5 — bold interpretation over clarifying ping-pong | **held** | "merge all 8 open PRs" executed end-to-end, zero clarifying questions |
| T7 — smaller-than-default text, ≥~11px floor | **held** (untested) | no typography work in window |
| T10 — reports symptoms at the deployed surface | **held** (untested) | no production-symptom report this week; stays `[hypothesis]`, not promoted on absence of evidence |
| T9 — a repeated instruction is final | **held** | 08-11: front-door merge posture flagged once, then executed without re-asking |

**9/9 held, 0 refuted.** Four of the nine were untested (no work in window exercised
them), which is stated rather than counted as confirmation.

## 5. Noted, out of scope

- The `pre-commit-branch-reverify` rail (escalated 2026-07-18) is still unbuilt — four
  weeks. Two grades this week (08-09, 08-11) lost their point to exactly the state-file /
  branch-drift family it would cover. Route to `/quick` or the next fix pass.
- Producer-side gap from the 08-11 merge: the perf agent's think-bank node writer has no
  schema check, which is how a malformed node reached CI. A write-time validator is the
  durable fix. Out of scope here (tooling, not the operator model).

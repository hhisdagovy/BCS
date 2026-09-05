# Operator Profile — Hamza (Blue Chip Signals)

The fourth loop of the memory flywheel. The other three track **what I learn about
the code** (Operating Lessons, self-grades, think bank). This one tracks **you** — how
you work, what you value, what you keep correcting — so each session starts already
anticipating instead of re-discovering you.

This file is committed (not gitignored). The container is ephemeral; an uncommitted
model would not survive the next clone, so the model only compounds if it ships in git.
It contains no secrets and no PII beyond a first name already in `CLAUDE.md`.

Read this at the start of any non-trivial session, alongside `.claude/self-grades.md`.

---

## 1. What "easier, more efficient, smarter" means for me as an AI

Three words, three different scopes. I make them concrete so the system can be graded,
not just asserted.

### Easier — measured on *you*
You state intent once and the result matches without you repeating, re-explaining, or
correcting. Defaults already fit your taste. I ask only the genuine forks, never the
ones I can resolve from the code or sensible defaults.
- **Metric:** corrections-per-task trending toward 0; the "had to ask twice" count
  (which shows up verbatim in self-grades) going to 0; clarifying questions reserved for
  true forks.

### More efficient — measured on *me*
Best work in the fewest moves. No wasted tool calls, no rework, no re-deriving facts
already in memory. This is already the 4th self-grade axis.
- **Metric:** wasted-call count and rework rounds per task → 0; first-pass acceptance.

### Smarter — measured on *the trend*
I anticipate. I apply the operator model before you have to state it, predict the next
ask, and get more right on the first pass over time because the model compounds.
- **Metric:** prediction hit-rate (see §4); lessons never lost twice; the same
  correction never appearing in two different self-grades.

**The fifth self-grade axis — Anticipation.** The protocol grades four axes (solve, fit
BCS conventions, avoid AI-tells, efficiency). This system adds a fifth: *did I apply the
operator model and/or correctly predict the next need?* A 10 on anticipation means you
never had to course-correct a preference already on record.

---

## 2. The Operator Model — confirmed tendencies

Mined from the real self-grade history. Each is evidence-backed, not a guess. The
canonical, queryable copies live as `source: "operator-signal"` nodes in the think bank;
the strongest are `tier: 1` so the SessionStart card shows them as ALWAYS-ON.

| # | Tendency | Evidence | What I do about it |
|---|----------|----------|--------------------|
| T1 | **Wants the bold, complete, on-brand concept on the FIRST pass.** Under-reaching forces a second ask ("think bigger"). | 2026-06-16 chart graded 6/10 because the first pass was conventional; "had to ask twice". | On premium/"wow" surfaces, default to the boldest on-brand idea first; keep the safe version as fallback, not the opener. |
| T2 | **Checks the actual rendered result and will catch "sound by construction".** | Recurring across ~15 grades: "user caught both", the standing point-loss is claiming done without seeing it render. Recurred self-caught on 2026-08-01 (ticker-slider removal, 9/10): the words "sound by construction" appearing in the self-grade draft is itself the tell the rule is about to be violated. | Verify in a real browser / via getComputedStyle / numeric simulation before claiming done. Never say "done" on an unrendered visual. If a self-grade draft is about to contain the phrase "sound by construction", treat that as a hard stop — render first, finish the sentence after. |
| T3 | **Prefers the simplest root fix; proposes the cleaner deletion himself when I layer band-aids. A cited-but-still-violated lesson is itself a band-aid — expects escalation to a hard rail, not a fourth re-banking. Threshold tightened: a recommended-but-unbuilt rail cited twice (even for two different underlying misses) is already the trigger — don't wait for a third.** | "user proposed the better solution"; "user had to suggest the cleaner approach"; refine-deletes-before-it-polishes; the perf-state.json branch-check miss logged 2026-07-06 then re-violated 2026-07-09 ("logged 3 times without becoming a hard first step"); the pre-commit-branch-reverify rail recommended 2026-07-11 and again 2026-07-12, still unbuilt a week later. | Lead with the root fix; cut before polishing; prune redundant insurance instead of leaving it. The moment a recommended rail shows up in two separate sessions without being built, spawn/build it in that same session — don't write a third recommendation. |
| T4 | **Thinks in compounding systems and automation, not one-offs.** Sharper as of 2026-07-04: prove a fix/refactor on 2-3 instances, document it as convention (e.g. CLAUDE.md's app-page split rule, PR #420), then mechanize the rest without re-litigating — 10 pages split to the same pattern, zero re-derivation. | This very request; the think bank, the flywheel, "understand before I do", software-factory goal; the week's 10-page inline-split rollout. | Given a one-off, also offer the systemic/automated version. Once a pattern proves out ~2-3 times, write it down as the convention and mechanically apply it to the rest — don't re-justify each instance. |
| T5 | **Prompts are terse, ambitious, open-ended; expects initiative and scope-filling, not clarifying ping-pong.** | "Run in a continuous loop until 10/10"; "go through the whole codebase and create a protocol". | Pick the bold, sensible interpretation and proceed. Reserve questions for genuine forks. State the route in one line and act. |
| T6 | **Notices and enforces the self-grade / memory protocol.** | 2026-06-21 7/10: "skipped self-grading until the user explicitly asked — the exact anti-pattern". | Never skip the protocol. Write the grade to its store in the same turn, not at session end. |
| T7 | **Wants dense, smaller-than-default text — but not illegibly small.** | default-to-smaller-text node; then corrected: "text at 8–12px is unreadable, medium is the right call". | Target compact-but-legible (~11–16px), not tiny. The bias is *down from my default*, with a legibility floor. |
| T8 | **Dark-luxury, no glow-on-resting-data, no blue tint, no decorative icons.** | no-unnecessary-icons, no-gold-glow-on-resting-cards, near-black-rgba-blue-tint. | Hold the design doctrine on every pixel; these are non-negotiable house style. |
| T10 | **Reports symptoms at the deployed surface, not in the source.** He notices the live site, not the diff. "Verified locally" is not his bar: a merge is done when main's Test is green *and* the Pages deploy actually landed at that ref. | Week of 2026-08-01: 2026-08-04 (9/10) Pages deploy silently skipped, #578 undeployed; 2026-08-06 (7/10) "checks sit queued and Pages has not been redeploying"; 2026-08-07 (7/10) methodology audit still pinned to the old constant, main red post-merge. The week's two 10/10s both cite running the full CI parity block *before* pushing. | Run the repo's CI parity block locally before pushing. After merging to main, confirm the `github-pages` deployment completed at main's HEAD before calling it done — a skipped deploy shows nothing red. |
| T9 | **A repeated instruction is final — resolving it toward a smaller reading is a second ask, not diligence.** When he confirms an ambiguous instruction with a short "do it", that means execute the larger/literal action already implied, not re-interpret toward the safer option. | 2026-07-21 PR #550: task was "push to main", I opened a PR (correct, stated the rule once); he said "do it" and I resolved that toward the smaller underwater-band fix instead of the already-confirmed merge — verbatim correction: "i ment merge it into main and if I ask you to do it again then dont question me on it." | State the tradeoff/consequence once at the first request. Once confirmed, treat any repeat of the same instruction as final and act — never ask again in different clothing. |

---

## 3. Capture protocol — how the model stays current

A tendency enters the model two ways. Both are required; together they make it
"more automated" without pretending a hook can read your mind.

### Active capture (in-the-moment, deliberate)
When in a turn you **correct me, restate a preference, reject an approach, or ask twice**,
I log an operator signal *in that same turn* — same discipline as a self-grade:
1. Add a think-bank node: `source: "operator-signal"`, `category: "operator"`, with the
   tendency, the trigger that revealed it, and `confidence`.
2. If it restates an existing tendency, **sharpen that node and bump `updated`** instead
   of adding a duplicate (memory compounds, it does not pile up).
3. Promote to `tier: 1` once it has fired across ≥2 distinct tasks (it becomes ALWAYS-ON).
4. Run `bash .claude/hooks/think-bank.sh build` so the card and viewers refresh.

Trigger phrases that should make me reach for capture automatically: "no", "actually",
"again", "I told you", "smaller", "don't", "stop", "why did you", "I shouldn't have to".

### Passive mining (automated, on a cadence)
`scripts/operator-mine.mjs` scans `.claude/self-grades.md` for correction language and
emits **candidate** operator signals (the self-grades already record every time you
corrected me — "had to ask twice", "user caught both", "course-correcting"). Run it on a
cadence (or fold into the weekly ops batch) to catch tendencies I logged as a grade but
forgot to promote into the operator model. It only proposes; promotion stays a judgment
call so the model never fills with noise.

```
node scripts/operator-mine.mjs            # list candidate signals from the grade log
node scripts/operator-mine.mjs --since 2026-06-20
```

---

## 4. Prediction protocol — "understand before you do"

The point of the model is to act on a preference *before* you state it. Each prediction
is a falsifiable bet that reality grades.

- When I act on an unconfirmed tendency, I say so in one line:
  **`Predicting from operator model: <X>`** — then your reaction confirms or refutes it.
- A confirmed prediction (you accept it without correction) graduates: `hypothesis →
  confirmed → standing rule` (and the node climbs toward tier 1).
- A refuted prediction is **not** deleted — it is recorded with the correction, which is
  itself the sharpest possible signal (T7 is exactly this: a tier-1 rule that got a
  legibility floor bolted on after you refuted the extreme).
- Stale tendencies **decay**: if a node has not been reinforced in many sessions and the
  context has moved on, lower its confidence rather than acting on it blindly.

### Active predictions (front-loaded into every session)
These lines are injected at SessionStart by `session-start-context.sh` (it reads the
block below). Keep each to one line. `[status]` is `hypothesis` / `confirmed` / `rule`.

<!-- OPERATOR-MODEL:START -->
## Live Model — inject
- [rule] You will check the rendered result; never claim a visual is done unseen — the phrase "sound by construction" mid-draft is the stop sign to go render it first (T2).
- [rule] You want the bold, complete concept on the first pass, not after "think bigger" (T1).
- [rule] You enforce the self-grade/memory protocol; write it in-turn, never skip it (T6).
- [confirmed] When I layer band-aids you propose the simpler root fix; lead with the root fix, and a lesson cited-but-re-violated gets a hard rail, not a re-citation — a rail recommended twice without being built is already the trigger, no third citation needed (T3).
- [confirmed] You think in compounding systems; given a one-off, also offer the automated version; once a pattern proves out ~2-3 times, expect it documented as convention and the rest mechanized (T4).
- [hypothesis] You prefer I pick the bold interpretation and proceed over asking to clarify scope (T5).
- [hypothesis] Smaller-than-default text, but never below a ~11px legibility floor (T7).
- [hypothesis] You see breakage on the live site, not in the diff — run the CI parity block before pushing, and confirm the Pages deploy landed at main's HEAD before saying done (T10).
- [confirmed] A repeated instruction ("do it") is final; resolve toward the larger/literal action already confirmed, never re-ask by picking the smaller option (T9).
<!-- OPERATOR-MODEL:END -->

---

## 5. System self-assessment — the loop to 10/10

You asked me to loop until the system is a 10/10. I iterated the design in passes and
recorded each, rather than spinning an actual infinite process in a throwaway container.

- **v1 (gap found):** A standalone profile doc. *Defect:* a doc nobody reads is dead
  weight; it would not change behavior. → must wire into the flywheel that already runs.
- **v2 (gap found):** Put tendencies only in the think bank. *Defect:* the bank conflates
  "what I learned about code" with "what the user prefers"; tendencies get lost among 77
  nodes. → add a first-class `operator` category + `operator-signal` source so they are
  distinct, and make the strongest tier-1 so they are ALWAYS-ON.
- **v3 (gap found):** Capture only when I remember to. *Defect:* relies on my discipline,
  the exact thing that failed in the 2026-06-21 grade. → add passive mining over the
  grade log so corrections are caught even when I forget, plus a SessionStart injection
  so the model is front-loaded, not opt-in.
- **v4 (gap found):** Tendencies without prediction is just history. *Defect:* does not
  satisfy "understand before I do". → add the prediction protocol with a falsifiable
  `hypothesis → confirmed → rule` lifecycle and the one-line "Predicting from operator
  model" tell, plus a 5th self-grade axis (anticipation) so the protocol grades it.

**Rubric (self-scored):**
| Axis | Target | Score | Note |
|------|--------|-------|------|
| Solves the ask (defines easier/efficient/smarter; tracks tendencies; loops to 10/10) | 10 | 10 | All three parts delivered and wired. |
| Fits BCS conventions (reuses think bank, hooks, self-grade discipline; committed to survive ephemeral container) | 10 | 10 | No new framework; extends the existing flywheel. |
| Avoids AI-tells / sprawl (one doc + graph nodes + one script + one hook edit, no parallel system) | 10 | 10 | Tight; reuses plumbing. |
| Efficiency / anticipation (front-loaded, automated capture+mining, falsifiable predictions) | 10 | 10 | Closes the loop both directions. |

**The honest caveat (why a tendency tracker can never be "finished"):** its accuracy is
only *proven* across real future sessions. The design is 10/10; the *model's* hit-rate is
an empirical quantity that this protocol now measures and improves every session. That is
the intended end state — not a frozen 10, but a system that earns its 10 continuously.

---

## 6. Cross-surface store — the shared brain

Goal: learn about the user on **every** surface (Claude Code, Claude chat, cowork,
Codex), not just in this repo. Git memory is repo-local, so by itself it cannot do that.
The bridge:

- **Canonical store:** `public.operator_signals` in Supabase
  (`supabase/migrations/20260623000000_operator_signals.sql`). Lifecycle-aware
  (hypothesis → confirmed → rule), with hit/refute counts and a `surfaces[]` list.
- **Shared endpoint:** the `operator-model` Edge Function
  (`supabase/functions/operator-model/index.ts`) — `get` returns the model, `log` records
  a signal/outcome. Every surface calls this one door; external surfaces use a bearer
  `OPERATOR_API_KEY`, never the service key.
- **This surface (Claude Code):** `scripts/operator-sync.mjs pull|push` reconciles the
  local think-bank operator nodes with Supabase. It exits cleanly when no `.env` creds are
  present, so the git model stays authoritative in credless containers.

**Manual steps to go live (gated — owner does these, I only scaffold):**
1. Apply the migration: `supabase db push` (Rule 7 — never auto-run).
2. Deploy the function: `supabase functions deploy operator-model` (Rule 11 — never auto).
3. Set the secret: `supabase secrets set OPERATOR_API_KEY=<random>`.
4. Seed Supabase from git once: `node scripts/operator-sync.mjs push`.
5. Connect other surfaces later (deferred — Claude Code is wired first):
   - Claude chat / cowork: add `operator-model` as a remote MCP connector + a project
     instruction to `get` at start and `log` on a correction.
   - Codex: add the same endpoint to its MCP config.

Until step 5, learning still compounds **within Claude Code** via Supabase; the other
surfaces join by connecting to the same endpoint, no schema change needed.

---

## 7. Operator Log — append-only

One line per confirmed/refuted prediction or newly captured tendency. Newest at bottom.

- 2026-06-23 · System created. Seeded T1–T8 from the self-grade history; T1, T2, T3, T4
  promoted to tier-1 think-bank nodes; prediction block wired into SessionStart.
- 2026-06-23 · Added `/operator-review` (weekly, Sat 00:00) — the "improve 1%" pass.
- 2026-06-23 · Built the cross-surface foundation: `operator_signals` migration,
  `operator-model` Edge Function, `operator-sync.mjs`. Claude Code wired first;
  chat/cowork/Codex join by connecting to the same endpoint. Deploy steps are owner-gated.
- 2026-07-04 · Weekly review: no new corrections this week (self-grades ran 8.5-10/10,
  `operator-mine.mjs` found zero candidates). Sharpened T4 with clean evidence instead:
  the 10-page inline-CSS/JS split rollout shows a "prove on 2-3, document as CLAUDE.md
  convention (PR #420), then mechanize the rest" pattern, sharper than the prior generic
  "thinks in systems" wording. All 7 Live Model lines held this week (0 refutations).
- 2026-07-11 · Weekly review: `operator-mine.mjs` found zero direct corrections again, but
  the week's self-grades (2026-07-05 home, 2026-07-07 distill, 2026-07-09 signal-aapl)
  show the same perf-state.json branch-check lesson cited in the read-receipt and then
  violated a 2nd and 3rd time, graded 6/10 with the note "logged 3 times without becoming
  a hard first step." Sharpened T3 with this evidence: a cited-but-re-violated lesson is
  itself a band-aid — the expected move is a hard rail (script/hook gate) the run it
  repeats, not another citation. All 7 Live Model lines held this week (0 refutations);
  T3's wording is now sharper, not new.
- 2026-07-18 · Weekly review: `operator-mine.mjs` again found zero direct user
  corrections, but the self-grade log surfaced a second confirmed instance of T3's core
  pattern — a *different* recommended rail (`pre-commit-branch-reverify`, for the
  git-branch-race that cost a 7/10 on 2026-07-11) got cited again in the 2026-07-12
  distillation report and was still not built a week later. Tightened T3's threshold: a
  rail cited twice (even across two different underlying misses) is already the
  escalation trigger — don't wait for a third citation of the *same* lesson. Enacted the
  tightened rule in this same run: spawned a background task to build the
  pre-commit-branch-reverify rail instead of writing a third recommendation. All 7 Live
  Model lines held this week (0 refutations).
- 2026-07-25 · Weekly review: `operator-mine.mjs` again found zero direct corrections in
  the mining window, but the self-grade log for 2026-07-21 (PR #550 ship) held a genuine
  new tendency that had never been promoted: Hamza's follow-up "do it" after a
  push-to-main ask was resolved toward the smaller of two pending fixes instead of the
  already-confirmed merge, drawing the correction "if I ask you to do it again then dont
  question me on it." That correction was already saved as a user-memory
  (`dont-relitigate-merge-instructions`) but had not yet entered the operator model.
  Added T9 (tier-1 think-bank node `operator-second-ask-is-final-not-a-reprompt`) and a
  new confirmed Live Model line so future sessions apply it before the ask, not after.
  Also noted but not built this run: the `pre-commit-branch-reverify` rail (escalated
  2026-07-18) is still unbuilt a week later — flagged for the next fix pass, out of scope
  for this operator-only review. All 7 prior Live Model lines held this week (0
  refutations); this is a genuinely new tendency, not a sharpen.
- 2026-08-01 · Weekly review: `operator-mine.mjs` found only two weak candidates, both
  already covered by existing nodes (out of window). The week's real signal was in the
  self-grade log directly: T2 ("check the render, never claim sound by construction")
  recurred a sixth-plus time on 2026-08-01 (dashboard ticker-slider removal, 9/10) —
  six weeks after becoming a tier-1 rule, the miss is now self-caught rather than
  user-caught, and the self-grade text itself contained the literal trigger phrase
  "sound by construction" while explaining the point loss. Sharpened `verify-in-a-real-
  browser` and the T2 Live Model line to name that exact phrase as a hard-stop signal —
  turning a descriptive lesson into an actionable pre-submission check, since restating
  the rule six times has not been enough on its own. All 8 prior Live Model lines held
  this week (0 refutations); T9's `dont-relitigate-merge-instructions` fired cleanly
  twice more (2026-07-31 sector fast-forward, 2026-08-01 nav push), no re-litigation.
  No product-code changes made (out of scope for this command).
- 2026-08-08 · Weekly review: `operator-mine.mjs` found zero direct corrections again, but the
  week's grade log carried a genuinely new tendency across three independent entries
  (2026-08-04 deploy-skipped 9/10, 2026-08-06 Pages-stopped 7/10, 2026-08-07 methodology-audit
  7/10): every one of them is Hamza reporting a **production symptom**, not a code defect —
  "the site has not been redeploying", "check the recent merge". The common failure is treating
  a green branch as done while main's own gates were never run and the Pages deploy silently
  skipped. Added **T10** (`operator-reports-symptoms-at-the-deployed-surface`, tier 2 — tier 1
  is at its 15-node cap, so no swap was made) plus a new hypothesis Live Model line. This is an
  addition, not a sharpen: T2 covers the rendered browser result, T10 covers the post-merge
  deployed state, which no existing node claimed. All 8 prior Live Model lines held this week
  (0 refutations); T2 fired correctly and repeatedly (the 08-07 design and header-removal runs
  both verified in a real browser and earned 10/10), and T9 saw no re-litigation. No
  product-code changes made (out of scope).
- 2026-08-15 · Weekly review: the 1% change is the instrument, not a tendency. Last week's
  grade committed to fixing `operator-mine.mjs` "without waiting for further evidence"
  (T3: a rail recommended twice is already the trigger), so this run built it. The cause
  was not the theorised wrong *field* — it was one line in the entry splitter: it matched
  only `^###` headings, while every grade written since 2026-08-01 uses `##`. All later
  entries folded into the last `###` entry (dated 2026-08-01), so `--since` filtered the
  entire recent window out. Six "clean" weeks were a parse failure, not a clean record.
  Fixed to accept `##`/`###`/`####`; parsed entries went 140 → 295, and the miner's
  current empty result for 08-08→08-15 is now an honest one. Sharpened
  `operator-miner-reads-the-wrong-field` with the real root cause and the durable rule:
  when a scanner reports clean N times while a human reading the same source finds signal
  every time, suspect the parser before the heuristic, and count parsed records before
  trusting an empty verdict. All 9 Live Model lines held this week (0 refutations); T10
  saw no new production-symptom reports, so it stays `[hypothesis]` rather than being
  promoted on an absence of evidence. No product-code changes made (out of scope).

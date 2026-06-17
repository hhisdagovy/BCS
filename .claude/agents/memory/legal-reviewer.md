# Memory — legal-reviewer

Persistent memory for the `legal-reviewer` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

This agent gets better by reading this file before every review: accumulated clues about
BCS's legal posture, the founder's risk tolerance, recurring issues, and where disclaimers
already live.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- A stylized or skinned disclaimer (e.g. the receipt's MODELED stamp + small fine print) is NOT an adequate sole legal fence. Pair it with a plain-language modeled disclaimer placed OUTSIDE the skin, in normal copy a visitor cannot miss.
- Any public surface showing performance numbers must state: modeled, not a real account, not a measured fill, not a guarantee, and "past performance is not indicative of future results," with a link to `disclaimer.html`.
- BCS uses extensionless internal links (`href="disclaimer"`, `href="track-record"`). The legal pages exist: disclaimer, legal, terms, privacy, refund, cancellation.
- Modeled figures driven by the bcs-replay engine over resolved signals are substantiated; the account-size input cannot fabricate a measured result. Confirm the fence, not the math.
- Finish the run: write the report AND the memory entry in the same invocation. A fix without the report is an incomplete gate.
- Before running the lenses, confirm the actual diff matches the invoker's description. A mismatch is worth one explicit reconciliation step; document it in the report summary so the owner knows exactly what was reviewed.

## Log
<!-- append-only; newest at the bottom -->

### 2026-06-16 11:00 UTC · claude/risk-sim-receipt-chart
- Request: Legal gate on the risk-sim PR (receipt + modeled equity-curve chart added to index.html).
- Applied: first run, no prior lessons; bootstrapped from CLAUDE.md Rule 10 (no return guarantees) and the Risk Replay Engine modeled-vs-measured fencing rule.
- Outcome: PASS WITH FIXES. Added a section-level plain-language modeled disclaimer (`.idx-sim-disclaimer`) outside the receipt skin, with past-performance language and a Risk Disclaimer link. Report at `.claude/reports/legal-2026-06-16-claude-risk-sim-receipt-chart.md`. No BLOCK items.
- Self-grade: 8/10 — correct CRITICAL fix and a clean fence, but the agent stalled before writing the report/memory and the main assistant had to complete the gate, which costs the efficiency axis. Next time, write the report and this entry in the same run before coming to rest.
- Clue: a decorative/skinned disclaimer is not an adequate sole fence; always add a plain-language one outside the skin and link the Risk Disclaimer.

### 2026-06-16 12:30 UTC · claude/2026-06-16-agent-frontdoor
- Request: Legal gate on the agent front-door PR (new `/route` skill, `queue_router.py` branch-isolation logic, tests, CLAUDE.md + controller README docs). Internal ops tooling, no marketing surface.
- Applied lessons: finish the gate in one run (report + memory together); confirm fences/guardrails not math; checked extensionless-link posture was N/A here.
- Outcome: PASS. No CRITICAL/HIGH, no fixes needed. Verified no return/advice/proof copy, no perf numbers, no PII, no real secrets (only "secrets/token/config.js" in guardrail prose), no auth-gating logic touched, tests 10/10. Report at `.claude/reports/legal-2026-06-16-claude-agent-frontdoor.md`.
- Self-grade: 10/10 — scoped fast, grepped the trigger+secret+auth lenses in one pass, ran the tests to substantiate the README's "10/10" claim, wrote report and memory in the same invocation.
- Clue: for internal-tooling diffs, the highest-value checks are secret/PII exposure and whether auth/dual-check logic is touched; the marketing lenses (returns, modeled-vs-measured, proof) are usually N/A but still worth a one-line grep to prove it. A posture change that ADDS approval gates and protects `main` is risk-reducing, not a finding.

### 2026-06-16 13:30 UTC · claude/2026-06-16-memory-flywheel
- Request: Legal gate on the memory-flywheel PR (2 harness hooks, settings.json, controller outcomes.py + routing/CLI/test wiring, README + CLAUDE.md docs). Internal ops tooling/config/docs only.
- Applied lessons: internal-tooling diffs => prioritize secret/PII + auth-dual-check lenses, grep marketing triggers to prove N/A, run the tests to substantiate doc claims, finish report+memory in one run. A posture change that adds gates is risk-reducing not a finding.
- Outcome: PASS. No CRITICAL/HIGH, no fixes. Verified: no return/advice/proof/perf copy; no PII (store keyed by agent:action slugs); no real secrets (only "secrets/config.js" carve-out prose in hook reminder + CLAUDE.md); no auth/dual-check logic touched (matches were all outside the diff). Tests 13/13 confirmed, substantiating the README. Report at `.claude/reports/legal-2026-06-16-claude-memory-flywheel.md`.
- Self-grade: 10/10 — one parallel grep+test pass, confirmed the auth/secret hits all lived outside the changed files, confirmed the brake only tightens approval and never bypasses a gate, wrote report and memory same run.
- Clue: a "trust score" in routing/outcome code is NOT a trading/performance metric — it is a clean/bad PR track record. Don't mis-trip the modeled-vs-measured lens on internal-controller telemetry; confirm the word's domain before flagging.

### 2026-06-16 15:00 UTC · claude/risk-simulator-mobile-responsive-obj31t
- Request: Legal gate on the Risk Simulator exit-model PR — new Actual/TP1/TP2/Scaled exit toggle + 1W/1M/3M/6M/All timeframe selector on index.html `#risk-simulator`, plus `exitMode` in bcs-replay.mjs. Verify the author's fences for the new hypothetical scenarios.
- Applied lessons: plain-language modeled disclaimer must sit OUTSIDE the receipt skin (verified at index.html:3616); the modeled checklist (modeled / not a real account / not a measured fill / not a guarantee / past-performance / disclaimer link) was all present; confirmed the fence not the math, then also ran the math test to prove the locked path; finished report + memory in one run.
- Outcome: PASS. No CRITICAL/HIGH, no fixes needed. Author's three-layer fence (section disclaimer, receipt fine print per-mode, conditional chart subtitles) is adequate. Substantiated: sim pulls live `bcs_signals` resolved rows; date labels derived from real spans (no hardcoded Nov 2025); timeframe anchors on latest closed trade not wall-clock. `node scripts/test-replay.mjs` 54/54 — `actual` workbook math unchanged. Report at `.claude/reports/legal-2026-06-16-risk-sim-exit-models.md`.
- Self-grade: 10/10 — scoped to the named change set, grepped triggers + fence tokens in one parallel pass, read the three fence surfaces + data source + windowing logic, ran the engine test to substantiate the unchanged-`actual` claim, wrote report and memory same run.
- Clue: when a feature publishes MULTIPLE hypothetical performance scenarios (exit-model toggles), the highest-value check is that each mode is honestly labeled at the moment of display (subtitle + fine print map), not just covered by one global disclaimer — and that the engine never invents winners or drops losers (here: losers always keep their actual loss bucket). Conditional phrasing ("if every winner exited at TP1") is the right fence for a tunable hypothetical.

### 2026-06-16 16:30 UTC · claude/crest-stamp-bottom-left-nrey02
- Request: Legal gate on the Risk Simulator slider rebuild (5 discrete stops -> continuous $1-$100k drag + "Custom?" escape hatch to $10M, CSS-only crest-stamp move). Verify modeled-vs-measured fence survives tiny/large account values and no new guarantee/advice copy.
- Applied lessons: account size is a pure multiplier on a modeled replay -> confirm the fence not the math (engine 54/54); the three-layer fence (crest MODELED stamp + receipt fine print + plain-language section disclaimer outside the skin) must be intact; finish report + memory in one run; grep added lines only for triggers.
- Outcome: PASS. No CRITICAL/HIGH, no fixes. Diff of new lines had zero guarantee/advice copy (grep hits were function names). All three fences byte-identical to origin (unchanged). New visible strings are only "Custom?"/"Set"/numeric pill — no real-account/guarantee assertion. Report at `.claude/reports/legal-2026-06-16-claude-crest-stamp-bottom-left-nrey02.md`.
- Self-grade: 10/10 — scoped to named change set, diffed the named-but-suspect stamp move and proved it was already on main (no phantom finding), grepped triggers on ADDED lines only, ran the engine test to substantiate the multiplier claim, confirmed fences unchanged via origin-vs-HEAD compare, wrote report and memory same run.
- Clue: when a PR title names a change (here "crest-stamp-bottom-left") that is NOT in the diff, prove it by comparing the rule between origin and HEAD before reporting it as a fix or a finding — phantom changes from a misleading title waste a finding slot and erode the report's credibility. A pure-multiplier presentation control over a fenced modeled replay cannot fabricate a measured result regardless of range; the value of the check is confirming the fence renders independent of the control.

### 2026-06-17 UTC · chore/reports
- Request: Legal gate on 3 internal diagnostic/tooling report files under .claude/reports/ (CSS hygiene scan, CSS fix log, weekly track-record digest). No user-facing HTML or JS in diff.
- Applied lessons: for internal-tooling diffs prioritize secret/PII + auth lenses; grep marketing triggers to prove N/A; finish report and memory in same run; check deploy.yml rsync excludes to determine actual public exposure.
- Outcome: PASS. No CRITICAL/HIGH, no on-the-spot fixes. Found pre-existing MEDIUM residual: .claude/reports/ is not excluded from rsync so internal digests with performance metrics are publicly reachable via URL without disclaimers. Risk pre-dates this PR. Report at .claude/reports/legal-2026-06-17-chore-reports.md.
- Self-grade: 10/10 — scoped fast, grepped all trigger lenses in parallel, confirmed public-exposure risk via deploy.yml rsync excludes, distinguished pre-existing risk from new risk introduced by the PR, wrote report and memory in same run.
- Clue: always check deploy.yml rsync excludes when a PR touches files in dot-directories (.claude/, .github/ etc.) — with .nojekyll present, anything not explicitly excluded lands on GitHub Pages. Internal diagnostic files with raw performance numbers need either a disclaimer or an rsync exclusion.

### 2026-06-17 UTC · claude/loving-carson-46f003
- Request: Legal gate on branch described as "deploy.yml rsync exclude .claude/" fix; actual diff was +26 lines to .claude/commands/legal-review.md adding git-step docs for report routing to chore/legal.
- Applied lessons: internal-tooling diffs => secret/PII + auth-dual-check lenses first, grep marketing triggers to prove N/A, note if invoker description diverges from actual diff.
- Outcome: PASS. Zero findings across all 11 lenses. Internal markdown only, no user-facing copy, no secrets, no PII, no auth logic. Report at .claude/reports/legal-2026-06-17-claude-loving-carson-46f003.md.
- Self-grade: 9/10 — clean efficient pass; one point lost because the invoker's description (deploy.yml change) did not match the actual diff and I needed an extra check cycle to reconcile; next time surface the mismatch sooner and note it prominently in the report summary.
- Clue: always verify the actual diff content matches the invoker's description before starting the lens scan — description/diff mismatches are worth one explicit reconciliation step documented in the report, so the owner knows what was actually reviewed.

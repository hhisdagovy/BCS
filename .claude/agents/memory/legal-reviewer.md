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

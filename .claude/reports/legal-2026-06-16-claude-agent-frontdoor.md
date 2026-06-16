# Legal Review — claude/2026-06-16-agent-frontdoor — 2026-06-16

**Verdict:** PASS
**Scope:** 5 files changed vs origin/main
**Reviewer note:** Automated liability review, not a substitute for licensed legal counsel. This reduces risk; it does not certify legal compliance.

## Summary
This change set is internal ops tooling and documentation. It adds a `/route` request-routing skill, branch-isolation logic in the controller's `queue_router.py`, matching tests, and doc updates in `CLAUDE.md` and the controller `README.md`. No user-facing marketing surface, no pricing, no performance numbers, and no public trading claims are introduced. I scanned every changed line against all legal lenses and found no liability. Nothing required a fix and nothing blocks the PR.

## Findings
| # | Severity | File:line | Lens | Issue | Action |
|---|----------|-----------|------|-------|--------|
| - | none | - | all lenses | No liability found in the change set | No action |

Lens-by-lens result:
- Return guarantees / promises (CRITICAL): none. No "guarantee", "risk-free", "you will make", "double your" or any promised-return language. Grep clean.
- Financial / investment advice framing (HIGH): N/A. No advice copy added; this is routing logic and posture docs.
- Modeled vs measured fencing (CRITICAL on proof surfaces): N/A. No performance figures, no `track-record`/Risk Simulator surface touched.
- Substantiation (HIGH): N/A. No numeric claims about win rate, returns, or member counts. The only numbers are test counts ("10/10") and a branch-name date, both internal.
- Fabricated social proof (CRITICAL): none. No testimonials, names, photos, or endorsements.
- Options/securities risk disclosure (HIGH): N/A. No results or strategies shown.
- IP / trademark / copyright (HIGH): none. No third-party marks, logos, or lifted text. "Algo" terminology is respected in the posture docs (no "bot").
- Privacy / PII (CRITICAL if exposed): none. No emails, customer records, or personal data in code, comments, or fixtures.
- Secrets: none exposed. The words "secrets", "token", and "config.js" appear only in safety-posture prose describing what NEVER auto-runs. No real keys; `%%PLACEHOLDER%%` pattern untouched.
- Contract consistency (HIGH): N/A. No pricing, billing, refund, or cancellation change.
- Marketing / email compliance (MEDIUM): N/A. No CRM/transactional email changes.
- Defamation (MEDIUM): none. The routing table references competitor *scanning* as a research action but adds no statements about competitors.

## Auth / hard-constraint checks
- Auth-gating logic: the diff touches request-routing classification, not auth. Grep for `bcs_site_staff`, `profiles.role`, `requireAuth`, `requireMember`, `super_admin` returns nothing in the diff. The dual-check requirement is not implicated.
- The new posture is risk-reducing by design: `security_agent`/`compliance_agent`/`database_agent`/`devops_agent`/`bcs_ops_agent`/`crm_agent` work, plus migrations, edge-function deploys, secrets, and trading-engine/Algo changes, all stay parked for human approval. `auto_merge` is hardcoded `False` and `main`/`master` are protected branches. This strengthens, not weakens, the control posture.
- Tests: `PYTHONPATH=. python -m agent_system.controller.tests.test_queue_router` returns 10/10 passing, consistent with the README claim.

## Fixes applied on the spot
None. No CRITICAL or HIGH issue was present.

## Recommendations (not auto-fixed)
- None required. Optional, non-legal note for the owner: the README's "Stage 2c" roadmap describes an `approve` action that promotes a parked sensitive task to a branch. When that lands, route it back through this gate, since it changes who can release sensitive-domain work.

## Blocking items (need owner decision)
- None.

## Residual risk
Low. This is internal tooling and documentation with no public-facing legal surface. The change reduces operational blast radius by isolating mutating work to throwaway branches and keeping sensitive-domain work behind human approval. A licensed attorney is not required for this change set. Standard reminder: this review reduces liability and does not certify compliance.

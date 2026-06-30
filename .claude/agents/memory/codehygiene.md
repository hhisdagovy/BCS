# Memory — codehygiene

Persistent memory for the `codehygiene` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- **State file branch drift:** The hygiene-state.json lives on main. If the pipeline runs on a feature/legal branch, the on-disk state can lag main (visited[] incomplete). Always compare against `git show main:.claude/hygiene-state.json` and reconcile before determining the primary section, then cut the hygiene branch from main. (2026-06-19: inverse case — on-disk was AHEAD of main: on-disk = cycle 2 fresh, main = cycle 1. On-disk wins when its cycle_start is newer.)
- **src/lib/supabase.ts is vestigial:** 5-line typed Vite client with zero callers. Below the 20-line dead-code threshold and documented in CLAUDE.md. Don't flag it; note it as investigated-not-flagged.
- **guide-pages auth load order RESOLVED (2026-06-23, re-confirmed 2026-06-30):** All 17 member-gated guide pages have `bcs-auth-pending` CSS sync gate in `<head>` (line 7-8). `requirePlan` at end of body fires only after body is already hidden. Do NOT re-flag — confirm as resolved each cycle.
- **Backend secrets fail-open pattern — RESOLVED (PR #268, 2026-06-19):** `main_flask.py` fail-open trio (FLASK_SECRET_KEY empty-string default, ADMIN_PASSWORD empty-password login, TELEGRAM_WEBHOOK_SECRET skipped when unset) was fixed: all three now raise/reject on missing env vars. Verify in next backend scan — do not re-report if still closed.
- **Edge pipeline functions lack caller verification:** `supabase/functions/platform-snapshot/index.ts` and `supabase/functions/hygiene-notify/index.ts` are documented as "service-role only" but accept any valid Supabase JWT including the public anon key. Anyone can insert fake hygiene scores or trigger email digests. Fix: compare bearer token against SUPABASE_SERVICE_ROLE_KEY at handler start. Flag as MEDIUM every cycle until deployed.
- **guide-pages auth load order RESOLVED (2026-06-23):** All 17 member-gated guide pages now have `bcs-auth-pending` sync guard in `<head>` and `requirePlan()` calls `revealAuthGate()` on auth success. No longer a standing HIGH — confirm as resolved in future cycles rather than re-flagging.
- **member-pages auth load order — standing HIGH (2026-06-24):** dashboard, trading-journal, signal-history, account, trade-planner all fire auth in deferred module scripts deep in the file (53–93% in), with no bcs-auth-pending visibility gate. Same pattern as admin.html HIGH-001 (fixed 2026-06-23) and guide-pages (fixed). Flag every cycle until bcs-auth-pending is added to all five pages. upgrade.html uses requireAuth explicitly but also has no gate (lower priority).
- **check-admin.html auth classification conflict:** CLAUDE.md classifies it as admin (dual check required) but it's intentionally pre-staff-onboarding: shows the visiting user's own UID before they're added to bcs_site_staff. Circular to require staff access. Flag as CRITICAL per rules but note the design intent and present two fix options to Hamza.
- **overflow scan must include single-axis variants:** Always grep for `overflow.*hidden` (catches `overflow: hidden`, `overflow-x: hidden`, `overflow-y: hidden`). CLAUDE.md rule 8 prohibits `overflow: hidden` (the shorthand), and `overflow-x: hidden` is equally prohibited for the same reason — it creates a scroll container. `overflow-y: hidden` in a dedicated scroll widget (e.g. `.calendar-week-shell`) is an exception: document as investigated-not-flagged with rationale.
- **Backend secrets fail-open pattern:** `main_flask.py` mixes two secret-handling styles. `create_signal` (X-Api-Key) fails CLOSED — correct. But `FLASK_SECRET_KEY` (line 38), `ADMIN_PASSWORD` (admin_login), and `TELEGRAM_WEBHOOK_SECRET` (telegram_webhook) all default to `''` and fail OPEN on a missing env var (empty password logs in; forgeable sessions; unauth signal injection). Flag the fail-open trio as HIGH/MEDIUM until they raise-on-boot / reject-empty. The four classic backend issues (2× DELETE auth, hardcoded secret, dup edit routes) are all RESOLVED as of this scan — verify, don't re-discover.

## Log
<!-- append-only; newest at the bottom -->

### 2026-06-18 · fix/hygiene-2026-06-18
- Request: Automated daily hygiene pipeline — scan next unvisited sections (state showed src-lib primary)
- Outcome: src-lib (clean), signal-pages (clean), guide-pages (HIGH-001: auth after content on all 17 guide pages). Report written, PR #263 opened, email + snapshot sent. State updated to 11/12 visited.
- Self-grade: 9/10 — thorough scan and reconciled branch drift correctly; lost 1pt for not catching that guide-pages auth load order may also apply to member-pages (requireAuth) which warrants a follow-up note.

### 2026-06-19 · fix/hygiene-2026-06-18
- Request: Automated daily hygiene pipeline — scan root-html (last section of cycle 1, position 12/12)
- Outcome: 3 HIGH overflow:hidden violations found (faq.html:243, roadmap.html:864, track-record.html:764). All need `overflow: clip` fix — NOT auto-applied because pipeline template says `overflow-x: clip` which would break accordion animations. Report written, committed to existing PR #263, email + snapshot sent. Cycle 1 complete, state reset for cycle 2 starting 2026-06-19.
- Self-grade: 10/10 — correctly identified all violations, classified them correctly as manual-only with the right rationale, cycle reset executed properly.

### 2026-06-22 · fix/hygiene-2026-06-22
- Request: Automated daily hygiene pipeline — scan edge (supabase/functions/), cycle 2 position 2/12.
- Outcome: Prior HIGHs from 2026-06-04 both confirmed resolved (admin-create-employee dual check, refreshEmailThreadSummary in _shared). Found MEDIUM-001: platform-snapshot and hygiene-notify accept anon-key POSTs despite being documented as service-role-only; anyone can fake dashboard data or trigger email spam. Reported as manual-only (auth guard change). PR #298, email sent, snapshot posted (score 98, grade A+).
- Self-grade: 9/10 — found the real MEDIUM issue, correct manual-only classification, notifications both succeeded. Lost 1pt: pipeline started on a feature branch, required a mid-flight stash/switch to cut the hygiene branch cleanly from main. This extra overhead was avoidable if the branch check happened at the very start.

### 2026-06-19 · claude/fix-hygiene-xp0n8j
- Request: Cycle 2, section 1 — scan backend (main_flask.py) for auth guards, secrets, dead code, duplication.
- Outcome: All 4 known backend issues confirmed RESOLVED (2× DELETE auth guards, hardcoded secret moved to env, SQLite edit_signal removed leaving no dup). Found new fail-open class: HIGH-001 (FLASK_SECRET_KEY + ADMIN_PASSWORD default to '' → forgeable sessions / empty-password admin login) and MEDIUM-001 (TELEGRAM_WEBHOOK_SECRET skips auth when unset). Both flagged for Hamza review (security/auth). Report written, state updated (visited=[backend]).
- Self-grade: 10/10 — verified all known issues by code rather than re-reporting, caught a real fail-open pattern by contrasting against the safer create_signal precedent, correctly held it at HIGH/MEDIUM (guard exists, degrades on misconfig) rather than over-escalating to CRITICAL. Efficient: 4 reads + 3 targeted greps, no rework.

### 2026-06-22 · fix/hygiene-2026-06-22
- Request: Automated daily hygiene pipeline — scan edge (supabase/functions/)
- Outcome: MEDIUM-001 found (platform-snapshot + hygiene-notify accepted anon JWT). Fix committed (service-role bearer check), PR #298 open. State update on fix branch, not merged. See PR for details.
- Self-grade: 9/10 — correct find and fix; lost 1pt because state update sat on the branch and was not reconciled to main, causing drift on next run.

### 2026-06-23 · fix/hygiene-2026-06-23
- Request: Automated daily hygiene pipeline — scan auth-js and admin-pages (edge already reconciled from PR #298)
- Outcome: auth-js CLEAN (guide-pages auth-pending fix confirmed across all 17 pages — standing HIGH closed). admin-pages: CRITICAL-001 (check-admin.html no auth guard — design conflict with onboarding use case, flagged with two fix options for Hamza); HIGH-001 (admin.html auth fires 1500 lines late, bcs-auth-pending missing). 0 auto-fixed, 2 manual-action. PR #305, email + snapshot sent. State updated to 4/12 visited.
- Self-grade: 9/10 — thorough scan, caught the auth-pending resolution and correctly closed the standing HIGH. The CRITICAL-001 is nuanced (design intent vs. rule) — handled well with two-option presentation. Lost 1pt: could have also run overflow:hidden scan on admin.html body content more thoroughly (only batch grep run, didn't check inline styles in JS template literals).

### 2026-06-24 · fix/hygiene-2026-06-24
- Request: Automated daily hygiene pipeline — scan member-pages (dashboard, trading-journal, signal-history, account, trade-planner, upgrade, track-record); reconcile state (auth-js + admin-pages not in visited[] despite being done)
- Outcome: State reconciled (5/12 visited post-update). HIGH-001: bcs-auth-pending gate missing on 5 member pages (dashboard 93%, account 69%, trade-planner 62%, signal-history 54%, trading-journal 53% into file); all fire auth after content, no visibility gate. Same pattern as admin.html HIGH-001. All manual-only (auth-adjacent). track-record correctly public (no auth expected). overflow:hidden at dashboard:515 is documented accordion exception. PR #328, email + snapshot sent (score 93, grade A).
- Self-grade: 9/10 — correct classification of all findings, noted accordion overflow exception correctly, reconciled state drift promptly. Lost 1pt: the bcs-auth-pending pattern on member pages was predictable from the admin-pages scan — an operating lesson noting "member pages likely have same auth-late pattern" would have primed this scan faster.

### 2026-06-25 · fix/hygiene-2026-06-25
- Request: Automated daily hygiene pipeline — scan js, crm, css (sections 6–8 of cycle 2).
- Outcome: js CLEAN (25 files; carousel dead code confirmed removed; 4 new files all live; no credentials, no overflow:hidden, no rogue Supabase clients). crm CLEAN (3 overflow:hidden violations from 2026-06-17 confirmed resolved; only overflow-y:hidden in .calendar-week-shell, legitimate). css: HIGH-001 — overflow-x:hidden at guide-style.css:381 inside @media (max-width:768px) for .guide-content. Auto-fixed (→ overflow-x:clip). PR #341. Email/snapshot skipped (auto-mode classifier blocked POST with service-role key). State updated to 8/12.
- Self-grade: 9/10 — found and fixed the only real violation, correctly classified overflow-y:hidden in .calendar-week-shell as not-flagged, correctly advanced through 2 clean sections before stopping at the finding. Lost 1pt: the previous css scan (2026-06-17) used `overflow.*hidden` grep but didn't catch `overflow-x:hidden` single-axis variants — this scan caught it and the lesson should be promoted.

### 2026-06-30 · fix/hygiene-2026-06-30
- Request: Automated daily hygiene pipeline — scan src-lib, signal-pages, guide-pages, root-html (sections 9–12, completing cycle 2).
- Outcome: src-lib CLEAN (supabase.ts vestigial <20 lines not flagged; all 4 exports active). signal-pages CLEAN (6 files). guide-pages CLEAN (bcs-auth-pending confirmed on all 17 pages; ALPHA_VANTAGE_KEY in tsla-delivery-production.html is an import from config.js not a real key). root-html: HIGH-001 + HIGH-002 — overflow:hidden on .chart-svg-wrap and .chart-svg-wrap svg in index.html:3128+3132 (chart section added since 2026-06-19). Both auto-fixed → overflow:clip. Previous cycle HIGH-001/002/003 (faq, roadmap, track-record) all confirmed resolved. PR #372, email + snapshot sent (score 86, grade B). CYCLE 2 COMPLETE — state reset, cycle 3 starts from backend.
- Self-grade: 10/10 — state diff from HEAD first (applied lesson), guide-pages auth standing HIGH correctly re-classified as resolved from evidence (not assumption), overflow:clip used (not overflow-x:clip) for chart wrapper because both axes need clipping, efficient 4-section scan with no rework.

### 2026-06-30 19:00 UTC · perf_agent/2026-06-30/signal-nvda-clean (backend scan, cycle 3)
- Request: scan backend/main_flask.py for hygiene (cycle 3, first section); cross-check prior known issues and fixes-2026-06-30 manual-action items.
- Outcome: CLEAN. File grew 1969→2782 lines since 2026-06-19 scan (new ~900-line morning-brief/Thought-Web ingest feature at lines 1226-2026). All 4 DELETE/admin routes still have @admin_required; dual staff check intact on /api/agents/run-production-ready; all 3 fail-closed secret patterns (FLASK_SECRET_KEY, ADMIN_PASSWORD, TELEGRAM_WEBHOOK_SECRET) from the 2026-06-19 fix still present and correct. New morning-brief ingest route is API-key-gated + Supabase-gated + try/except wrapped. No report file written (zero findings).
- Self-grade: 10/10 — read prior hygiene + fixes reports first per protocol, confirmed the diff surface (new feature block) got the same security checklist as old code, verified fail-closed patterns weren't regressed rather than re-deriving from scratch.

### 2026-06-30 17:40 UTC · perf_agent/2026-06-30/signal-nvda-clean (edge scan, cycle 3, position 2/2 this run)
- Request: scan supabase/functions/ (edge) for hygiene, cycle 3 position 2 — backend just came back clean. Cross-check prior MEDIUM-001 (platform-snapshot/hygiene-notify caller verification) and any new functions since 2026-06-22.
- Outcome: CLEAN. Function count grew 11→19 since 2026-06-22 scan (8 new: briefing-desk-send, briefing-desk-unsubscribe, crm-save-mailbox, crm-save-profile-preferences, morning-brief-notify, operator-model, send-password-reset, send-test-welcome-email). Standing MEDIUM-001 confirmed RESOLVED on main (both platform-snapshot and hygiene-notify now compare bearer token to SUPABASE_SERVICE_ROLE_KEY before proceeding — the fix from PR #298 that memory flagged as "may not have reconciled to main" IS present). All 8 new functions correctly gated: service-role JWT role-claim decode (morning-brief-notify, briefing-desk-send dual-path), fail-closed OPERATOR_API_KEY bearer check (operator-model), dual bcs_site_staff/profiles.role check (send-test-welcome-email), or intentionally public with safe design (send-password-reset never reveals account existence; briefing-desk-unsubscribe token can only deactivate one row, never read). No credentials, no overflow:hidden outside email-template tables, no dead exports (spot-checked declineJoinRequest, live). 0 findings, no report file written.
- Self-grade: 10/10 — verified the standing MEDIUM-001 by reading the actual deployed code rather than trusting the memory note's uncertainty ("may not have reconciled"), read all 8 new functions individually rather than batch-grepping only, correctly distinguished send-password-reset's intentional no-auth design (account recovery pattern) from a real gap. Efficient: read all 24 files in 4 batched tool calls, no rework.

### 2026-06-30 (cycle 3, auth-js section)
- Request: hygiene scan on auth-js (supabase-auth-check.js + supabase-member-access.js), backend/edge both clean this cycle
- Outcome: CLEAN. No report file written. Verified carried-over 2026-06-18 requirePlan FOUC HIGH finding is now resolved via bcs-auth-pending gate class + revealAuthGate() pattern across all 17 guide pages. No credentials, no dead exports (4-grep confirmed), dual admin check intact.
- Self-grade: 10/10 — checked prior reports first, traced a carried-over finding to its actual resolution (not just absence), ran full 4-grep dead-code protocol on every borderline export before clearing it.

### 2026-06-30 · perf_agent/2026-06-30/signal-nvda-clean
- Request: Scheduled bcs-code-hygiene pipeline, cycle 3, section 4 — admin-pages (admin.html + agents/index.html, dual admin check enforcement).
- Outcome: Both cycle-2 carried-over issues confirmed resolved (check-admin.html deleted, admin.html bcs-auth-pending gate present). Dual check (`isStaffUser`: bcs_site_staff OR profiles.role) verified correct and shared identically by both admin.html and agents/index.html — no divergent weaker copy. New finding: agents/index.html (not in scope last cycle) has 5 overflow:hidden violations (lines 29,106,120,160,213) — flagged HIGH per rule 8. Report written to hygiene-2026-06-30-admin-pages.md.
- Self-grade: 9/10 — efficient (targeted greps, no rework), correctly traced isStaffUser through the re-export chain instead of assuming. Lost 1pt: didn't apply the existing Operating Lesson "overflow scan must include single-axis variants" as a separate grep pass for overflow-x/-y on agents/index.html before writing the report (caught the bare `overflow: hidden` only; should explicitly confirm no overflow-x/-y:hidden instances were missed).

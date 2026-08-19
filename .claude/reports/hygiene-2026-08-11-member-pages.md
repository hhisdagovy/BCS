# Code Hygiene Report — member-pages — 2026-08-11

**Section scanned:** `dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`, `track-record.html` — auth guard presence, `bcs-auth-pending` load order, overflow rule, hardcoded nav/footer, credentials
**Files read:** 7 HTML pages + `assets/js/pages/dashboard-app.js`, `account-app.js`, `trading-journal-app.js`, `signal-history-app.js`, `trade-planner-app.js` (auth logic lives in per-page split JS, not inline)
**Previous report:** `hygiene-2026-07-06-member-pages.md` (HIGH-001: `overflow-x: hidden` on `upgrade.html` body)
**Fix reports checked:** `fixes-2026-07-16.md`, `fixes-2026-07-12.md`, `fixes-2026-07-08.md` — no member-pages references in any of the three
**Scanned at:** 2026-08-11

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 (overflow-x:hidden on upgrade.html body) | hygiene-2026-07-06-member-pages.md | RESOLVED — `upgrade.html:15` now reads `body { overflow-x: clip; }`. |

---

## Issues

### [HIGH-001] `dashboard-app.js` removes the `bcs-auth-pending` gate before the entitlement/inactive check resolves

**File:** `assets/js/pages/dashboard-app.js:412` (gate removal) vs `:441-454` (entitlement/inactive check)
**Problem:** `initDashboard()` calls `document.documentElement.classList.remove('bcs-auth-pending')` at line 412 immediately after the login-session check (`ensureSession()`), which un-hides the page body. The membership/entitlement check — `isEntitlementBlocked(state.entitlementStatus)` / `state.accessRevoked`, which can call `redirectToInactiveAccount('login.html')` — does not run until lines 441-454, after two more async round trips (`bcs_site_documents` fetch, `isStaffUser` check, and `invokeMember('fetch_state')`). Compare this to the other three split member pages that use the same `bcs-auth-pending` pattern: `trading-journal-app.js`, `signal-history-app.js`, and `trade-planner-app.js` all correctly hold the gate until *after* `evaluateMemberStateAccess()`/entitlement resolves, only removing it on the terminal success path (or on a path that immediately redirects).
**Impact:** A logged-in user whose membership is inactive or revoked (but who still has a valid Supabase session) sees the full dashboard UI render and become visible for the duration of the two async calls before `redirectToInactiveAccount` fires and navigates them away. This is exactly the flash-of-gated-content window the `bcs-auth-pending` gate exists to prevent (CLAUDE.md: "Auth scripts must load before any member-gated content renders"). It does not expose other members' data, but it does expose member-only UI/copy to an account that should not have current access.
**Fix:** Move `document.documentElement.classList.remove('bcs-auth-pending')` in `dashboard-app.js` to after the `isEntitlementBlocked`/`accessRevoked` check (i.e., only unhide once the flow reaches the point where it is committed to rendering the dashboard, mirroring the pattern already used in `trade-planner-app.js` lines 500-546). The site-documents fetch, staff check, and `invokeMember('fetch_state')` calls can still run before the gate is lifted; only the visibility flip needs to move.

---

## Investigated, Not Flagged

- **Auth guard presence on all 6 member-gated pages** — none of the 7 pages inline `requireAuth`/`fetchMemberState` directly (dashboard, trading-journal, signal-history, account, trade-planner all follow the documented split-page convention: markup in the HTML shell, logic in `assets/js/pages/<page>-app.js`). Confirmed each `-app.js` file performs a real session check via `ensureSession()` (dashboard, account) or `fetchMemberState`/`evaluateMemberStateAccess` (trading-journal, signal-history, trade-planner) that redirects to `login.html` on no session. Not a missing-auth-guard finding — the guard just lives in the linked module, per the file-map convention in CLAUDE.md.
- **`upgrade.html`** — inline `requireAuth('/login.html')` call, `bcs-auth-pending` gate removed only after the auth check resolves. Correct order.
- **`account.html` / `account-app.js`** — `checkPageMaintenance` and `bcs-auth-pending` removal happen before the membership-state fetch, but `account.html` does not redirect an inactive/revoked member away (it shows an account-issue banner instead, which is the intended UX for a billing/account page). Not the same class of issue as dashboard.
- **`trading-journal-app.js`, `signal-history-app.js`, `trade-planner-app.js`** — all three correctly gate the `bcs-auth-pending` removal behind `evaluateMemberStateAccess()` resolving to a non-blocking status. Confirmed via line-order inspection (gate removal calls appear only on the terminal/success branch or immediately before a redirect, never before the access check runs).
- **`track-record.html`** — no `bcs-auth-pending` gate, no `requireAuth`/`fetchMemberState` call. Correctly public per CLAUDE.md classification (this was fixed as HIGH-003 in the 2026-06-07 hygiene cycle and remains correct).
- **Overflow:hidden** — zero matches across all 7 pages (`overflow: hidden`, `overflow:hidden`, `overflow-x: hidden`, `overflow-x:hidden`). Previous cycle's `upgrade.html` finding confirmed resolved (now `overflow-x: clip`).
- **Credentials** — zero matches for `eyJhbG`, `supabase.co.*anon`, `service_role` outside `%%PLACEHOLDER%%` tokens across all 7 pages.
- **Hardcoded nav/footer** — zero matches for a literal `<nav>` or `<footer>` tag in any of the 7 pages; all use `<div id="nav-placeholder" data-nav-type="internal">` + `nav-component.js` / `footer-component.js` injection, as required.
- **Dead code / duplication** — no new dead-code candidates surfaced; did not re-run the full 4-grep protocol on unrelated symbols since no new suspicious exports were found in this cycle's targeted read.

---

## Next Scan

Pipeline cap of 5 sections reached for this run (cycle 11). Next section in the checklist for the following run: `js` (assets/js/, next unvisited section per the weekly rotation).

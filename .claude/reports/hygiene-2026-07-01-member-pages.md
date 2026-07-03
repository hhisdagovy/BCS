# Code Hygiene Report — member-pages — 2026-07-01

**Section scanned:** `dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`, `track-record.html`
**Files read:** 7 (batch grep only — no new pattern warranted a full read; cross-checked against 2026-06-24 report line-by-line)
**Previous report:** `hygiene-2026-06-24-member-pages.md` — 1 HIGH (auth-gate timing, HIGH-001)
**Scanned at:** 12:06 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 (carried over, unchanged) |
| MEDIUM   | 0 |
| **Total**| 1 |

---

## Issues

### [HIGH-001 — CARRIED OVER, still unresolved] Auth guard fires after page content on 6 of 7 member pages — no bcs-auth-pending gate

**Files (unchanged from 2026-06-24 report):**
- `dashboard.html` — auth module at line 4543 / 5330 total (module block begins here; session check confirmed at 4930)
- `signal-history.html` — auth guard via `fetchMemberState`/`evaluateMemberStateAccess`, late in file
- `trading-journal.html` — same pattern
- `account.html` — auth module at line 721 / 1039 total, raw `getSession()`
- `trade-planner.html` — same `fetchMemberState` pattern, late in file
- `upgrade.html` — `requireAuth('/login.html')` at line 308 / 315 total (98% into file)

**Problem:** Confirmed still present. `bcs-auth-pending` synchronous visibility gate (the fix applied to `admin.html` and all 17 guide pages) has still not been applied to any of the 7 member-pages files. Verified via repo-wide grep: `bcs-auth-pending` appears in `admin.html`, `dashboard-v2.html`, and 17 guide pages, but zero occurrences in `dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`. All auth scripts remain `type="module"` blocks placed deep in `<body>`, after full page markup — deferred by module semantics, so the page skeleton paints before the async auth check redirects.

**Impact:** Unchanged from prior report — unauthenticated visitors briefly see page skeleton/shell (no member data, since data is fetched separately via Supabase after auth succeeds). Structural flash only, ~100-300ms. No data exposure.

**Fix:** Same as previously specified — add the `bcs-auth-pending` class gate to `<head>` and remove it at the confirmed-session point in each file's auth script, mirroring the pattern already shipped on `admin.html` and the guide pages. This is a security/auth surface change — requires Hamza review before merge per front-door policy, not an auto-fix.

**Note:** `dashboard-v2.html` (Desktop Beta, staff-gated) already has the gate applied — worth using as the reference implementation when this is finally fixed on the 6 remaining files.

---

## Investigated, Not Flagged

- **Credentials** — no hardcoded API keys, Supabase URLs, or service-role strings on any of the 7 files. Clean.
- **Hardcoded nav/footer** — no `<nav>` tags hardcoded in `<body>` on any of the 7 files. All use `nav-component.js`/`footer-component.js`. Clean.
- **`dashboard.html:1751,1756` `overflow: hidden`** — two new instances inside `.sub-badge` and `.sub-badge span` rules, used with `text-overflow: ellipsis` for single-line label truncation on a narrow subscription badge. `overflow-x: clip` cannot substitute here because ellipsis truncation requires `overflow: hidden` on the block axis to compute the truncation point — this is the same class of documented exception as the `.stock-row-detail` accordion case already logged in the prior report (`overflow-x: clip` only clips one axis and does not support text-overflow). Not flagging; net effect is 2 lines, below threshold regardless.
- **`account.html`, `dashboard.html` missing from `requireAuth`/`requireMember` grep** — both use the raw `supabase.auth.getSession()` + `window.location.href = 'login.html'` pattern instead of the named helpers. Confirmed present and functioning (line 4930 dashboard.html, line 737 account.html). This is the same pattern noted as acceptable in the 2026-06-24 report — not a missing guard, just a different but equivalent call site.
- **`track-record.html`** — public page per CLAUDE.md file map and 2026-06-07 reclassification. No auth guard expected or found. Correct.
- **Duplication check** — no new 20+ line duplicate blocks identified across the 7 files beyond what's already documented as the shared (and accepted) `fetchMemberState`/`evaluateMemberStateAccess` call pattern used identically in `signal-history.html`, `trading-journal.html`, `trade-planner.html` — this is the intended shared-helper pattern (calling the same imported function), not copy-pasted logic, so not flagged as duplication.

---

## Status of Known Issues

| Issue | Status |
|-------|--------|
| Auth-gate timing (bcs-auth-pending missing) — HIGH-001 from 2026-06-24 | STILL PRESENT (requires Hamza-reviewed manual fix; unchanged since last scan) |

---

## Next Scan

Next section in checklist per cycle-3 rotation: continue cycle 3 sequence (position 6 of 12).

---

## RESOLVED — 2026-07-02

HIGH-001 (bcs-auth-pending gate missing) confirmed fixed on `main` as of this run. Re-verified via grep: all 6 files (`dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`) now have the `bcs-auth-pending` class added in `<head>` and removed at every auth-confirmed/redirect branch, matching the `admin.html`/guide-page reference pattern. No new findings on re-scan (no new overflow:hidden beyond the accepted `.sub-badge` ellipsis exception, no hardcoded nav/footer, no credentials). Section marked clean for cycle 3.

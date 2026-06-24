# Code Hygiene Report — member-pages — 2026-06-24

**Section scanned:** `dashboard.html`, `trading-journal.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `upgrade.html`, `track-record.html`
**Files checked:** 7
**Previous report:** None (first scan of member-pages this cycle)
**Scanned at:** 2026-06-24

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0     |
| HIGH     | 1     |
| MEDIUM   | 0     |
| **Total**| 1     |

---

## Issues

### [HIGH-001] Auth guard fires after page content on 5 of 6 member pages — no bcs-auth-pending gate

**Files:**
- `dashboard.html:4552` — auth module at line 4552 / 4902 total (93% into file)
- `signal-history.html:1917` — auth module at line 1917 / 3529 total (54% into file)
- `trading-journal.html:2014` — auth module at line 2014 / 3827 total (53% into file)
- `account.html:722` — auth module at line 722 / 1040 total (69% into file)
- `trade-planner.html:905` — auth module at line 905 / 1462 total (62% into file)

**Problem:** All five pages place their auth check inside a `type="module"` script block that appears deep in the `<body>` after all HTML content. `type="module"` defers execution automatically, so the full page skeleton renders and is painted before the async auth check fires. None of the five pages have the `bcs-auth-pending` synchronous visibility gate added to `<head>`. This is the same pattern that was found in admin.html (HIGH-001, fixed 2026-06-23) and in all 17 guide pages (fixed 2026-06-23).

Auth patterns in use (no page uses `requireAuth`/`requireMember` — they use a custom `fetchMemberState` + `evaluateMemberStateAccess` + `redirectToAccountIssue` flow, which is functionally equivalent but also fires late):
- `dashboard.html`: raw `getSession()` → `window.location.href = 'login.html'`
- `signal-history.html`: `redirectToAccountIssue`, `fetchMemberState`, `evaluateMemberStateAccess` imported from `supabase-auth-check.js`
- `trading-journal.html`: same pattern as signal-history
- `account.html`: raw `getSession()` + `checkPageMaintenance` from supabase-auth-check
- `trade-planner.html`: same pattern as signal-history/trading-journal

**Impact:** An unauthenticated (or unauthorized) visitor who navigates to any of these five pages will see the full page skeleton — nav, hero section, section headings, table/tool shells — for approximately 100–300ms before the async auth check redirects them. No actual member data (signals, journal entries, trade plans) is present in the raw HTML — all sensitive data is fetched via Supabase Edge Functions after auth succeeds — so no member data is exposed. The flash is structural only. This is the same impact classification as admin.html HIGH-001.

**Fix (manual — auth guard modification, Hamza reviews):**

Apply the `bcs-auth-pending` synchronous visibility gate to each of the five pages. The pattern is:

1. In `<head>` (after the `<link rel="icon">` line), add:
```html
<style id="bcs-auth-gate-style">html.bcs-auth-pending body{visibility:hidden!important}</style>
<script>document.documentElement.classList.add('bcs-auth-pending');</script>
```

2. After the auth check succeeds (after `getSession` returns a valid session, or after `fetchMemberState` / `evaluateMemberStateAccess` confirms access), add:
```javascript
document.documentElement.classList.remove('bcs-auth-pending');
```

3. Redirect paths (the `window.location.href = 'login.html'` lines) need no change — body stays hidden while redirect happens, which is the correct behavior.

**Reveal points (exact locations to add `classList.remove`):**
- `dashboard.html`: after `sessionToken = data.session.access_token;` at line 4569 — inside `ensureSession()`, when session is confirmed
- `signal-history.html`: after access evaluation confirms the member — inside the `init()` or equivalent function after `evaluateMemberStateAccess` returns
- `trading-journal.html`: same — after access evaluation
- `account.html`: after `session` is confirmed valid (around line 740)
- `trade-planner.html`: after `evaluateMemberStateAccess` confirms access (around line 1377)

**Note:** `upgrade.html` also fires its `requireAuth('/login.html')` call at line 308 / 316 total (97%) with no bcs-auth-pending gate. However, it explicitly uses `requireAuth` (the correct helper), is only 316 lines, and the page contains only upgrade/checkout copy with no member data in the HTML. Flagged below in Investigated, Not Flagged — lower priority than the five data-showing pages above.

---

## Investigated, Not Flagged

- **dashboard.html:515 `overflow: hidden`** — inside `.stock-row-detail { max-height: 0; overflow: hidden; }`. The comment `/* required: clips collapsed accordion content (max-height:0) */` is present. This was previously changed to `overflow-x: clip`, which caused a regression (accordion content leaked outside the collapsed container). It was intentionally restored. `overflow-x: clip` only clips horizontal overflow; it cannot clip a `max-height: 0` collapse. This is a documented exception — do NOT flag.
- **track-record.html** — public page per CLAUDE.md (reclassified as public 2026-06-07). No auth guard expected; none found. No credentials found. Correct.
- **upgrade.html** — uses `requireAuth('/login.html')` explicitly at line 308 (correct helper, correct redirect). Auth guard still fires late (97% into file, no bcs-auth-pending), but page is less sensitive (upgrade options only, no member data). Note in PR body to apply bcs-auth-pending as a low-priority follow-up alongside the five higher-priority pages.
- **Credentials** — no hardcoded API keys, Supabase URLs, or service role keys found on any of the 7 files. ✓
- **Hardcoded nav/footer** — none found on any page. All pages use `nav-component.js` and `footer-component.js`. ✓
- **overflow:hidden (other instances)** — `dashboard.html:515` was the only match; explained above. No other `overflow: hidden` violations on any member page. ✓

---

## Next Scan

Next section in checklist: `js` (assets/js/ — all files except auth files; dead code, credentials, overflow violations).

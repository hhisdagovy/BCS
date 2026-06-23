# Code Hygiene Report — admin-pages — 2026-06-23

**Section scanned:** `admin.html` + `check-admin.html` — admin access control, dual auth check, nav integrity
**Files read:** 2
**Previous report:** None (first scan of this section in cycle 2)
**Scanned at:** 2026-06-23

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 1     |
| HIGH     | 1     |
| MEDIUM   | 0     |
| **Total**| 2     |

---

## Issues

### [CRITICAL-001] check-admin.html has no auth guard — any visitor can load it

**File:** `check-admin.html:155–183`
**Problem:** `check-admin.html` is classified in CLAUDE.md as an admin page requiring the dual auth check (`bcs_site_staff` table OR `profiles.role` in admin/staff/owner/super_admin). The page has no redirect to login for unauthenticated visitors and no staff check. The only gate is a JavaScript display toggle that hides the data section if `getSession()` returns no user — it does not redirect, and a logged-in member (non-staff) can load the page and see their own session info (email, UID, name).

**Impact:** Any authenticated member can navigate to `/check-admin.html` and see it render. The data exposed is only the visiting user's own session attributes (email, UID, display name from Supabase), so this is not a foreign-data leak. However, the page is listed in CLAUDE.md as requiring dual-check access control and currently has none. The design intent appears to be a pre-onboarding diagnostic (new staff need their UID before they can be added to `bcs_site_staff`), which conflicts with the auth requirement.

**Fix options (Hamza decision required):**
1. **Keep accessible to logged-in members (no staff check):** Remove `check-admin.html` from the admin classification in CLAUDE.md and add a note explaining it's a pre-staff onboarding helper. Add `requireAuth()` so at minimum a session is required. No redirect to login needed if unauthenticated (the current error display is fine).
2. **Add the dual check:** Wrap the page with `isStaffUser()` redirect. This means a new staff member cannot use this tool to get their UID before being added to staff — they would need another path to find their UID.

---

### [HIGH-001] admin.html auth guard fires ~1500 lines after page content begins

**File:** `admin.html:1508` (auth script) vs `admin.html:919` (body start)
**Problem:** The module script containing `guardAdmin()` is at line 1508 in a 2900-line file. The body begins at line 919. All HTML content — navigation, admin hero section, panel structure, empty table shells — is parsed and visible before the async auth check completes. No `bcs-auth-pending` visibility gate is present to suppress this during the check.

**Impact:** An unauthenticated or unauthorized user who navigates to `admin.html` will see the full admin panel structure (nav, hero, section headings, empty table skeletons) for approximately 100–300ms before `guardAdmin()` redirects them. No actual user data is in the HTML — all sensitive data is fetched via API after `guardAdmin()` succeeds, so no member/user data is exposed. The flash is structural only.

**Fix (manual, auth guard modification — Hamza reviews):**
Add the `bcs-auth-pending` pattern to admin.html head (same as guide pages):
```html
<style id="bcs-auth-gate-style">html.bcs-auth-pending body{visibility:hidden!important}</style>
<script>document.documentElement.classList.add('bcs-auth-pending');</script>
```
Then call `document.documentElement.classList.remove('bcs-auth-pending')` after `guardAdmin()` returns `true`. This hides the panel skeleton during auth check and only reveals it for authenticated staff.

---

## Investigated, Not Flagged

- **admin.html dual auth check:** `guardAdmin()` calls `isStaffUser()` which implements BOTH paths: `bcs_site_staff` table lookup AND `profiles.role` check. Dual check is present and correct. ✓
- **admin.html nav-placeholder:** Present at line 920 with `data-nav-type="internal"`. ✓
- **overflow:hidden:** Neither admin.html nor check-admin.html contains `overflow: hidden` or `overflow:hidden`. ✓
- **check-admin.html nav:** No nav-placeholder on check-admin.html — intentional, it is a minimal utility page with no navigation chrome.
- **Credentials:** No hardcoded API keys, Supabase URLs, or service role keys in either file. ✓

---

## Auth-js Section (Scanned First — Clean)

`auth-js` was scanned before admin-pages and found clean. Key confirmations:
- All exports in `supabase-auth-check.js` and `supabase-member-access.js` are live (used externally or internally)
- No credentials or inline Supabase client instantiation
- `isStaffUser()` properly implements the dual check
- **Guide-pages auth load order — RESOLVED:** All 17 member-gated guide pages now have the `bcs-auth-pending` sync guard in `<head>` and `requirePlan()` calls `revealAuthGate()` on success. This was previously a standing HIGH in memory; it is fixed as of this scan.
- `loadAndEvaluateUserProfileSupabase` is @deprecated and has no external callers but is only 6 lines (below the 20-line dead code threshold).

---

## Next Scan

Next section in checklist: `member-pages` (dashboard.html, trading-journal.html, signal-history.html, account.html, trade-planner.html, upgrade.html, track-record.html).

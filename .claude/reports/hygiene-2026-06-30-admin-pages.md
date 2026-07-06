# Code Hygiene Report — admin-pages — 2026-06-30

**Section scanned:** `admin.html` (dual admin check enforcement) + `agents/index.html` (staff-gated Agents Command Center)
**Files read:** 2 (plus `assets/js/supabase-member-access.js`, `assets/js/supabase-auth-check.js` for the dual-check implementation)
**Previous report:** `.claude/reports/hygiene-2026-06-23-admin-pages.md` (cycle 2, scoped to `admin.html` + `check-admin.html`)
**Scanned at:** 2026-06-30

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

| Issue | Cycle 2 Status | Verified This Cycle |
|-------|-----------------|----------------------|
| CRITICAL-001 — `check-admin.html` no auth guard | Resolved — page deleted (owner decision) | Confirmed: file no longer exists at `/Users/hamza/BCS/check-admin.html` |
| HIGH-001 — `admin.html` auth guard fires ~1500 lines after content begins | Fixed — `bcs-auth-pending` flash gate added | Confirmed: `admin.html:9-10` adds `bcs-auth-pending` class + `visibility:hidden` style before any content renders, `admin.html:1755` removes it only after `guardAdmin()` resolves true |

Both carried-over issues are resolved. No regression.

---

## Issues

### [HIGH-001] `agents/index.html` uses `overflow: hidden` in 5 places — violates CLAUDE.md rule 8

**File:** `agents/index.html:29, 106, 120, 160, 213`
**Problem:** CLAUDE.md rule 8 requires `overflow-x: clip` instead of `overflow: hidden` everywhere, because `hidden` breaks `position: sticky` in descendants. This file (new to this scan's scope — it was not in the cycle-2 admin-pages scan, which only covered `admin.html` + `check-admin.html`) has 5 instances:
- Line 29: `.fx-bg` background layer (`position: fixed`, full-viewport decorative background)
- Line 106: card/panel shadow container (`box-shadow` + `overflow: hidden` combo, clipping rounded corners)
- Line 120: `.sk` skeleton-loading placeholder
- Line 160: `.cycle-bar` progress bar fill clip
- Line 213: `.finding-file` text truncation (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`)

**Impact:** Same risk class as the documented `crm/styles.css` incident (HIGH-003, fixed 2026-05-26): any descendant of these containers that later needs `position: sticky` (e.g. a sticky panel header inside a card, or a sticky stat bar) will silently fail to stick. The `agents/index.html` page is an actively evolving internal dashboard (cycle history shows frequent feature additions), so this is a live landmine, not a dormant one.
**Fix:** Replace `overflow: hidden` with `overflow-x: clip; overflow-y: hidden` (for cases needing vertical clipping, e.g. skeleton/progress-bar fills) or `overflow-x: clip` alone (for the text-truncation case at line 213, which only needs horizontal clipping for `text-overflow: ellipsis` to work — verify ellipsis still triggers with `overflow-x: clip` since `text-overflow` requires `overflow` to be non-visible on the inline axis; `overflow-x: clip` satisfies this). Test each of the 5 spots after the swap since visual clip behavior differs slightly between `hidden` and `clip` (clip does not create a new scroll container).

---

## Investigated, Not Flagged

- **`admin.html` dual auth check:** `guardAdmin()` (line 1733) calls `isStaffUser(supabase)` (imported from `supabase-auth-check.js`, which re-exports it from `supabase-member-access.js:25-41`). Implementation correctly checks `bcs_site_staff` table first, then falls back to `profiles.role IN (admin, staff, owner, super_admin)` — both paths present, OR logic confirmed, no single-path gating. Not flagged.
- **`agents/index.html` dual auth check:** `gate()` (line 491) requires a session first (redirects to sign-in if none), then calls the same `isStaffUser(supabase)` function. Same dual-check implementation as `admin.html`, shared via the single `supabase-member-access.js` source — no divergent/weaker copy. Not flagged.
- **`agents/index.html` auth-gate flash:** Page shows a `#auth-gate` spinner/login screen by default and only reveals `#app-shell` after `gate()` resolves (`$('app-shell').classList.remove('hidden')` only runs after the staff check passes). No structural pre-auth content flash equivalent to the old `admin.html` HIGH-001 issue. Not flagged.
- **Credentials:** No real Supabase URLs, anon keys, or service-role keys in either file — only the standard `getSupabase()` import from `/src/lib/supabase-browser.js`. No second client instantiation. Not flagged.
- **nav-placeholder:** Both pages use the JS nav component correctly — `admin.html:939` (`data-nav-type="internal"`), `agents/index.html:328` (`data-nav-type="internal"`). No hardcoded `<nav>`/`<footer>` HTML found in either file (grep for `^<nav `, `<footer ` returned zero matches). Not flagged.
- **`admin.html` overflow:hidden:** Zero instances. Clean (consistent with cycle-2 finding).

---

## Next Scan

Next section in checklist (cycle 3, fifth section): `member-pages` per the rotation in `.claude/MEMORY.md` cycle history, unless the scheduler specifies otherwise.

# Code Hygiene Report — CRM — 2026-05-26
**Section scanned:** crm/scripts/app.js, crm/styles.css, crm/index.html, crm/scripts/services/*.js, crm/scripts/utils/formatters.js, crm/scripts/import/csv-utils.js
**Files read:** 12
**Scanned at:** 08:05

---

## Summary
| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH | 3 |
| MEDIUM | 0 |
| **Total** | **3** |

---

## Issues

### [HIGH-001] Dead file — auth-service.js (301 lines)
**File:** `crm/scripts/services/auth-service.js`
**Problem:** `LocalAuthService` and `CRM_TEST_USERS` are exported but imported nowhere. The Supabase replacement (`supabase-auth-service.js` / `SupabaseAuthService`) has fully superseded this file. Zero matches in HTML, JS (outside own definition), CSS, and PY.
**Secondary note:** The file contains three hardcoded test passwords (`Admin!234`, `Sales!234`, `Senior!234`) for mock users on the `@bluechipsignals.local` domain. These are not production credentials, but committing any hardcoded passwords is a hygiene risk and sets a bad precedent.
**Impact:** 301 lines of unreachable code that could confuse contributors. Anyone grepping for `LocalAuthService` or `CRM_TEST_USERS` may think those symbols are used. The embedded passwords will appear in `git log` forever.
**Fix:** Delete `crm/scripts/services/auth-service.js`. Run `grep -rn "LocalAuthService\|CRM_TEST_USERS"` first to confirm nothing sneaked in.

---

### [HIGH-002] Dead file — saved-filter-service.js (85 lines)
**File:** `crm/scripts/services/saved-filter-service.js`
**Problem:** `SavedFilterService` (localStorage-backed) is exported but imported nowhere. The Supabase replacement (`supabase-saved-filter-service.js` / `SupabaseSavedFilterService`) is what `app.js` imports. Zero matches in HTML, JS (outside own definition), CSS, and PY.
**Impact:** 85 lines of dead code. The localStorage-backed implementation diverges silently from the live Supabase version — stale patterns left in the codebase.
**Fix:** Delete `crm/scripts/services/saved-filter-service.js`. The `SupabaseSavedFilterService` in `supabase-saved-filter-service.js` is the active implementation.

---

### [HIGH-003] 37 overflow:hidden violations in crm/styles.css
**File:** `crm/styles.css` — lines 38, 50, 920, 1257, 1317, 1365, 1659, 1870, 1930, 2242, 2524, 2858, 2954, 3841, 3868, 4296, 4381, 4405, 4602, 4966, 5201, 5306, 5725, 5833, 6138, 6349, 6858, 6899, 6961, 7023 + 4 `overflow-x: hidden` at 854, 1253, 1854, 1982
**Problem:** CLAUDE.md rule: "Do not use `overflow: hidden` — always `overflow-x: clip`". 37 violations exist. The most structurally risky is `.crm-table-card { overflow: hidden }` (line 2858) while `.crm-table thead th { position: sticky }` is defined in the same stylesheet (line 4999). In practice the lead-history table overrides `thead th` to `position: static`, so the bug is latent — but if any future code adds a `<table class="crm-table">` inside a `.crm-table-card` without that override, the sticky header will silently stop working.
**Impact:** Latent sticky-header breakage risk on tables; rule drift that makes the CRM a special-case exception to the codebase standard.
**Fix:** Batch-replace `overflow: hidden` with `overflow-x: clip` across `crm/styles.css`. For cases where full overflow clipping is intentional (e.g., image crop containers like `.calendar-hero-split`), use `overflow: clip` instead (clips both axes without creating a scroll container, so sticky still works). Run a visual review pass after the replace — grep for `overflow-x: clip` to confirm no visible regressions.

---

## Investigated, Not Flagged

| Symbol / File | Status | Evidence |
|---|---|---|
| `crm-time-zone-resolver.js` | **Alive** | Imported by `crm-data-service.js:2` and `supabase-crm-data-service.js:9` |
| `csv-utils.js` | **Alive** | Imported by `app.js:1` and `crm-data-service.js:1` |
| Supabase credentials | **No hardcoded keys** | All CRM services import via `getSupabase()` from `src/lib/supabase-browser.js` (which uses `%%PLACEHOLDER%%` tokens) |
| Auth guards on destructive actions | **Present** | `deleteUser`, `delete-user-account`, bulk assign, import, export all gated via `hasPermission(state.session, PERMISSIONS.*)`. `hasPermission` returns `false` when `session` is null — no bypass path found |
| Hardcoded nav/footer HTML in `crm/index.html` | **Not a violation** | CRM is a standalone SPA with its own sidebar architecture injected by `app.js`. The shared `nav-component.js` / `footer-component.js` pattern applies to main-site pages only |
| `renderClientsPanel` duplication | **No duplication** | Single parameterized function (`scope = 'leads' | 'members'`) serves both panels — not a duplicate |
| `auth-service.js` — real production credentials | **None found** | File only contains `@bluechipsignals.local` mock users and localStorage keys. No Supabase URLs, API keys, or JWT tokens |

---

## Next Scan
**Wednesday → backend** (`backend/main_flask.py`)

Known issues to verify:
1. `DELETE /api/signals/<id>` — confirm auth guard status
2. `DELETE /api/signals/all` — confirm auth guard status
3. Flask secret key (`~line 22`) — confirm if still hardcoded string
4. Duplicate edit routes (SQLite ~line 819 vs Supabase ~line 936) — confirm if both still present

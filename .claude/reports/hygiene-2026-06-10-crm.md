# Code Hygiene Report — CRM — 2026-06-10

**Section scanned:** `crm/scripts/app.js`, `crm/styles.css`, `crm/scripts/services/`
**Files read:** 8 (styles.css targeted read, app.js targeted greps, all 6 service files listed)
**Scanned at:** 14:51 UTC

---

## Summary

| Priority | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 1 |
| MEDIUM   | 0 |
| **Total**| **1** |

---

## Carried-Over Issues (Previous Cycle)

| Issue ID | Original Report | Status in Code |
|----------|----------------|----------------|
| HIGH-001 | hygiene-2026-05-26-crm.md | RESOLVED — `crm/scripts/services/auth-service.js` deleted |
| HIGH-002 | hygiene-2026-05-26-crm.md | RESOLVED — `crm/scripts/services/saved-filter-service.js` deleted |
| HIGH-003 | hygiene-2026-05-26-crm.md | PARTIALLY RESOLVED — 37 violations fixed on 2026-05-26. 3 new violations found in lead-views code added after that fix. See HIGH-001 below. |

---

## Issues

### [HIGH-001] crm/styles.css — 3 overflow:hidden violations in lead-views component

**Files:**
- `crm/styles.css:3683` — `.lead-views-trigger-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`
- `crm/styles.css:3705` — `.lead-views-menu { overflow: hidden; }` (popup container with `border-radius: 14px`)
- `crm/styles.css:3812` — `.lead-views-item-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`

**Problem:** CLAUDE.md rule 8: "Do not use `overflow: hidden` — always `overflow-x: clip`." These 3 violations are in lead-views code added after the 2026-05-26 bulk fix (which resolved 37 prior violations). All 3 classes are live — they appear in `crm/scripts/app.js` at lines 3413, 3725, and 3714.

**Impact:** The two text-truncation cases (`.lead-views-trigger-label`, `.lead-views-item-name`) use `overflow: hidden` to enable `text-overflow: ellipsis`. If any descendant ever uses `position: sticky`, it will silently stop working. The popup container (`.lead-views-menu`) clips to border-radius using `overflow: hidden` — same sticky-descendant risk. Rule drift also makes CRM a special-case exception to the codebase standard.

**Fix (automatable):**
- `.lead-views-trigger-label` (line 3683): `overflow: hidden` → `overflow-x: clip`
- `.lead-views-menu` (line 3705): `overflow: hidden` → `overflow: clip` (clips both axes without creating scroll container — correct for border-radius containers per CLAUDE.md guidance)
- `.lead-views-item-name` (line 3812): `overflow: hidden` → `overflow-x: clip`

---

## Investigated, Not Flagged

- **`crm-data-service.js` vs `supabase-crm-data-service.js`** — `CrmDataService` is a base class; `SupabaseCrmDataService extends CrmDataService`. `crm-data-service.js` imported by both `app.js` (utilities/constants at line 6) and `supabase-crm-data-service.js` (inheritance at line 2). Not duplication — intentional OOP pattern.
- **`auth-service.js`** — DELETED. Confirmed absent.
- **`saved-filter-service.js`** — DELETED. Confirmed absent.
- **Hardcoded credentials in `app.js`** — None found. All Supabase access via `getSupabase()` → `src/lib/supabase-browser.js` (%%PLACEHOLDER%% tokens).
- **Direct `fetch()` calls in `app.js`** — Zero. Fetching delegated to service files.
- **`overflow:hidden` in `app.js`** — None found. No dynamically injected CSS violations.
- **`crm-data-service.js` dead export check** — `CrmDataService` imported by `supabase-crm-data-service.js:2` and functions imported by `app.js:6`. Not dead.
- **`overflow-x: hidden` variants** — None found in `crm/styles.css`.

---

## Next Scan

Next section in checklist: `css` (`assets/css/` — global.css, signal-style.css, guide-style.css, news-style.css).

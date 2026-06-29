# CRM Decomposition — Live Progress Journal

**Branch:** `grok/2026-06-28/crm-core-state`  
**Plan doc:** `agents/shared/CRM_DECOMPOSITION_PLAN.md`  
**Monolith:** `crm/scripts/app.js` (~13,700 lines)

> Update this file at the end of every session so the next agent can resume without re-reading the whole monolith.

---

## Overall checklist

| Phase | PR slice | Status | Notes |
|-------|----------|--------|-------|
| 1a | `core/state-defaults.js` — factory functions | **DONE** | Commit pending — ~140 lines extracted, app.js 13,541 |
| 1b | `core/workspace-cache.js` — page cache + visibleClients cache | NOT STARTED | |
| 1c | `core/workspace-ui.js` — persist/restore sessionStorage | NOT STARTED | |
| 1d | `core/state.js` — `state` object init | NOT STARTED | Depends on 1a–1c |
| 2 | `core/auth-bootstrap.js` + `core/shell.js` | NOT STARTED | PR 2 in plan |
| 3 | `panels/overview.js` | NOT STARTED | |
| 4 | `panels/settings.js` | NOT STARTED | |
| 5 | `panels/imports.js` | NOT STARTED | |
| 6 | `panels/admin.js` | NOT STARTED | |
| 7 | `panels/clients.js` | NOT STARTED | May split into 2 PRs |
| 8 | `panels/lead-detail.js` | NOT STARTED | |
| 9 | `panels/email.js` | NOT STARTED | |
| 10 | `panels/calendar.js` | NOT STARTED | Last — most coupled |
| 11 | `events/delegation.js` + domain handlers | NOT STARTED | Phase 3 |

---

## Session log

### 2026-06-28 — Session 1 (start)

**Matched clusters:** crm-internal, branch-isolation  
**Route:** CRM decomposition Phase 1a → extract state factory defaults  
**Branch cut:** `grok/2026-06-28/crm-core-state` from `origin/main`

**Done this session:**
- [x] Created `crm/scripts/core/state-defaults.js` (163 lines) — all `createDefault*` + `createEmpty*` + `getDateKey` + `getMonthCursorValue` + `ADMIN_TABS`
- [x] Wired imports in `app.js`; removed duplicate definitions (~140 lines)
- [ ] Commit + push checkpoint ← **do this next if session ends**

**Doing next (1b):**
- [ ] Create `crm/scripts/core/workspace-cache.js`

**Not doing this session (deferred):**
- `workspace-cache.js` (needs `state` + `getLeadAssignmentStateForScope` wiring)
- `workspace-ui.js` persist/restore (needs `normalizeFilterState`, `LEAD_COLUMN_KEYS`, `WORKSPACE_VIEWS`)
- `state.js` full state object extraction
- Any panel extraction

**Resume instructions (if context runs out):**
1. Read this file + `CRM_DECOMPOSITION_PLAN.md`
2. `git checkout grok/2026-06-28/crm-core-state`
3. Check git log for last commit message (should mention `state-defaults`)
4. If 1a commit exists → start **1b** `workspace-cache.js` per plan
5. If 1a not committed → finish imports in `app.js`, verify CRM loads, commit

**Smoke test after each slice:**
- Staff login at `/crm/`
- Switch overview → clients → settings
- Hard refresh — session restore (filters/view persist)
- Logout

**Line-count target:** `app.js` currently ~13,681 lines. Phase 1 complete → expect ~13,200. Phase 2 complete → <4,000.

---

## Dependencies map (for extractions)

Functions that **block** workspace-cache extraction (still in app.js):
- `getLeadAssignmentStateForScope` (~524)
- `getWorkspaceContextView` (~512)
- `getDefaultScopeForView` (grep when starting 1b)
- `normalizeFilterState` (~9791) — needed for persist/restore + cache keys
- `normalizeWhitespace` — from `utils/formatters.js` (already imported)

Constants needed for 1b/1c (still in app.js ~122–127):
- `WORKSPACE_UI_STATE_STORAGE_KEY`
- `WORKSPACE_PAGE_CACHE_TTL_MS`
- `WORKSPACE_PAGE_CACHE_MAX_ENTRIES`
- `WORKSPACE_VIEWS`
- `WORKSPACE_PAGE_SIZES`
- `LEAD_COLUMN_KEYS`
- `MULTI_FILTER_LOOKUP`

**Do not delete:** `crm/scripts/services/crm-data-service.js`
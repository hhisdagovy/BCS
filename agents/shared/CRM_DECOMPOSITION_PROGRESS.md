# CRM Decomposition — Live Progress Journal

**Branch:** `grok/2026-06-28/crm-core-state`  
**Plan doc:** `agents/shared/CRM_DECOMPOSITION_PLAN.md`  
**Monolith:** `crm/scripts/app.js` (~13,450 lines after 1b)

> Update this file at the end of every session so the next agent can resume without re-reading the whole monolith.

---

## Overall checklist

| Phase | PR slice | Status | Notes |
|-------|----------|--------|-------|
| 1a | `core/state-defaults.js` — factory functions | **DONE** | `5a3bed9` |
| 1b | `core/workspace-cache.js` — page cache + visibleClients cache | **DONE** | app.js 13,455 lines |
| 1c | `core/workspace-ui.js` — persist/restore sessionStorage | NOT STARTED | Next |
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

### 2026-06-28 — Session 2 (1b)

**Route:** Phase 1b → `core/workspace-cache.js`

**Done:**
- [x] Created `crm/scripts/core/workspace-cache.js` (147 lines)
- [x] `createWorkspaceCache(deps)` factory — page cache, visibleClients memo, summary counts
- [x] Exported `visibleClientsCache` for `getVisibleClients()` direct reads in app.js
- [x] Wired in app.js after `getLeadAssignmentStateForScope`; removed ~86 lines
- [x] `resetAuthenticatedCrmState` uses `clearWorkspacePageCache()` instead of direct Map access

**Next (1c):** Extract `getSessionStorage`, `restorePersistedWorkspaceUiState`, `persistWorkspaceUiState` → `core/workspace-ui.js`

**Resume instructions:**
1. `git checkout grok/2026-06-28/crm-core-state`
2. Read this file
3. Start **1c** — workspace-ui.js (constants: `WORKSPACE_UI_STATE_STORAGE_KEY`, `WORKSPACE_VIEWS`, `WORKSPACE_PAGE_SIZES`, `LEAD_COLUMN_KEYS`, `MULTI_FILTER_LOOKUP`)

**Smoke test:** staff login → overview → clients → settings → hard refresh → logout

---

### 2026-06-28 — Session 1 (1a)

**Done:** `core/state-defaults.js` — `5a3bed9` + `1c37b67`

---

## Dependencies map (for 1c)

Still in app.js, needed by workspace-ui extraction:
- `restorePersistedWorkspaceUiState()` ~272
- `persistWorkspaceUiState()` ~332
- `getSessionStorage()` ~264
- `normalizeFilterState` (~9655 after 1b line shift)
- Constants: `WORKSPACE_UI_STATE_STORAGE_KEY`, `WORKSPACE_VIEWS`, `WORKSPACE_PAGE_SIZES`, `LEAD_COLUMN_KEYS`, `MULTI_FILTER_LOOKUP`

**Do not delete:** `crm/scripts/services/crm-data-service.js`
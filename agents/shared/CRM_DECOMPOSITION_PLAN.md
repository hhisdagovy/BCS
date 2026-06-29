# CRM Decomposition Plan

**Status:** Plan only (ponytail #9). No extraction in this PR.  
**Monolith:** `crm/scripts/app.js` (~13,700 lines, single IIFE-style module)  
**Goal:** Split by panel and concern without breaking staff workflows or the existing service layer.

---

## Current Architecture

```
crm/index.html          → shell + 9 panel DOM roots
crm/scripts/app.js      → auth, state, render, events, data orchestration
crm/scripts/services/   → supabase-auth, supabase-crm-data, crm-data-service (base), permissions, saved-filters
crm/scripts/utils/      → formatters
crm/scripts/import/     → csv-utils
```

**Panels (DOM ids → render entry points in app.js):**

| Panel | DOM id | Primary render functions (line refs approximate) |
|-------|--------|--------------------------------------------------|
| Overview | `crm-overview-panel` | `renderOverviewPanel()` ~2524 |
| Calendar | `crm-calendar-panel` | `renderCalendarPage()` + 15 calendar helpers ~2644–3312 |
| Email | `crm-email-panel` | `renderEmailWorkspacePage()` + thread/composer ~6932–7860 |
| Clients / Leads | `crm-clients-panel` | `renderClientsPanel()` + lead table/history ~3312–4206 |
| Lead detail | `crm-lead-detail-panel` | `renderLeadDetailPage()` ~4206 |
| Members | `crm-members-panel` | (within clients scope / admin views) |
| Admin | `crm-admin-panel` | `renderAdminPanel()` ~4625 |
| Imports | `crm-imports-panel` | `renderImportsPanel()` ~5061 |
| Settings | `crm-settings-panel` | `renderSettingsPanel()` ~7860 |

**Shared cross-cutting concerns still in app.js:**
- `state` object + persistence (`persistWorkspaceUiState`, cache keys)
- `bootstrap()`, `refreshData()`, `render()` dispatcher
- `renderPanels()`, `renderSidebar()`, `renderTopbar()`, drawer/modal layers
- Event delegation (single document click handler)
- Permission gates via `permissions.js`

**Do not delete:** `crm-data-service.js` (base class extended by `supabase-crm-data-service.js`).

---

## Extraction Order (lowest risk → highest)

### Phase 1 — Shared kernel (no UI change)
**Target:** `crm/scripts/core/`

| Module | Extract from app.js |
|--------|---------------------|
| `state.js` | `state` init, defaults, `createDefault*` factories |
| `workspace-cache.js` | `buildWorkspacePageCacheKey`, `get/setCachedWorkspacePage`, `invalidateWorkspacePageCache` |
| `auth-bootstrap.js` | `bootstrap`, `refreshData`, auth refresh key logic |
| `shell.js` | `syncShellState`, `setSidebarOpen`, `renderSidebar`, `renderTopbar` |

**Exit criteria:** `app.js` imports kernel; `node scripts/test-replay.mjs` unchanged; manual smoke: login, switch panel, logout.

### Phase 2 — Panel render modules (read-only split)
**Target:** `crm/scripts/panels/*.js`

One file per panel, each exports `renderXPanel(state, refs, services)`:

```
panels/overview.js
panels/calendar.js      ← largest; sub-split later if still >2k lines
panels/email.js
panels/clients.js       ← includes lead list, filters, bulk actions
panels/lead-detail.js
panels/admin.js
panels/imports.js
panels/settings.js
```

`renderPanels()` becomes a thin switch:

```js
import { renderOverviewPanel } from './panels/overview.js';
// ...
function renderPanels() {
  if (state.currentView === 'overview') renderOverviewPanel(...);
  // ...
}
```

**Exit criteria:** Line count of `app.js` < 4,000; no duplicate `escapeHtml` / formatter copies.

### Phase 3 — Event routing
**Target:** `crm/scripts/events/`

| Module | Owns |
|--------|------|
| `delegation.js` | Single `document` click/submit router |
| `calendar-events.js` | Calendar-specific handlers |
| `email-events.js` | Compose, thread, mailbox actions |
| `lead-events.js` | Row select, bulk assign, filter rail |

Keep handlers colocated with their panel where possible; delegation only maps `data-action` → handler.

### Phase 4 — Calendar sub-decomposition (if needed)
Calendar alone is ~700+ lines of render helpers. Optional split:

```
panels/calendar/
  month-view.js
  week-view.js
  event-drawer.js
  client-picker.js
```

### Phase 5 — Types + contracts (optional hardening)
- JSDoc typedefs for `Client`, `CalendarEvent`, `EmailThread` aligned with Supabase columns
- Panel modules accept `{ state, refs, dataService, authService, permissions }` — no global mutable imports

---

## What Stays in app.js (final state)

After all phases, `app.js` should be ~800–1,200 lines:

1. Import wiring and service singletons
2. `render()` orchestrator
3. `renderPanels()` view switch
4. Drawer/modal host glue
5. Supabase realtime subscription setup (if any)

---

## Testing Strategy

| Layer | How to verify |
|-------|----------------|
| Kernel extract | Login as staff, hard refresh, confirm session restore |
| Each panel | Open panel, perform one write action (note, email draft, calendar event) |
| Permissions | Sales vs admin vs senior rep — spot-check gated buttons |
| Regression | No change to Edge Functions (`crm-send-email`, `crm-sync-email`, etc.) |

No automated CRM test suite exists today. Phase 1–2 are safe to land without E2E if each PR is one panel + manual checklist.

---

## PR Slicing (recommended)

| PR | Scope | Branch pattern |
|----|-------|----------------|
| 1 | `core/state.js` + `core/workspace-cache.js` | `grok/YYYY-MM-DD/crm-core-state` |
| 2 | `core/shell.js` + sidebar/topbar | same series |
| 3 | `panels/overview.js` | one panel per PR |
| 4 | `panels/settings.js` | smallest panel first after overview |
| 5 | `panels/imports.js` | |
| 6 | `panels/admin.js` | |
| 7 | `panels/clients.js` | largest — may need 2 PRs |
| 8 | `panels/lead-detail.js` | |
| 9 | `panels/email.js` | |
| 10 | `panels/calendar.js` | last — most coupled |

Stop at open PR per BCS rules. Human merges each slice.

---

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Circular imports between panels | Panels never import each other; only `core` + `services` |
| Stale closure over `state` | Pass `state` explicitly; avoid re-exporting mutable singleton from panels |
| Event handler drift | Keep `data-action` attribute contract documented in `crm/index.html` |
| Bundle size / load order | CRM is not bundled today (native ES modules in HTML) — preserve `<script type="module">` entry in `crm/index.html` |

---

## Success Metrics

- `app.js` under 1,500 lines
- No panel file over 2,500 lines (calendar may need sub-folder)
- New CRM feature touches one panel file + optionally one service file
- Zero behavior change visible to staff users across the decomposition PRs
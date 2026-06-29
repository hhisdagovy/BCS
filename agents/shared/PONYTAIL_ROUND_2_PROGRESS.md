# Ponytail Round 2 Progress (items 11–20)

Branch: `grok/2026-06-28/ponytail-round-2`

| # | Item | Status | Notes |
|---|------|--------|-------|
| 11 | CRM handler extraction | DONE | `events/dom-handlers.js` (~1,294 lines); app.js 6,125 → 4,925 |
| 12 | Dashboard lazy loading | DONE | signal-stack, econ, fear-greed chains in `lazy-widget-loader.js` |
| 13 | FA subset on briefing pages | DONE | `briefing.html`, `briefings.html` → `fontawesome-subset.css` |
| 14 | dashboard-v2 token unification | DONE | `--v2-gold` etc. alias site tokens from `global.css` |
| 15 | Nav manifest | DONE | `assets/data/nav-manifest.json` + sync XHR in `nav-component.js` |
| 16 | Thought web → Supabase | DONE | Supabase mode skips demo preserve on load (`ThoughtWebPage.tsx`) |
| 17 | Hygiene score pipeline | DONE | `hygiene_score.py`, `hygiene-score.js`, `_shared/hygiene-score.ts` |
| 18 | CRM permissions matrix | DONE | `permissions-matrix.json` + `permissions-matrix.js` |
| 19 | Root package.json | DONE | `npm run serve`, `predeploy`, verify scripts |
| 20 | overflow:hidden → clip | DONE | `signal-channels.css`, `dashboard.html`, `briefings.html`, `thoughtWeb.css` |

## Honorable mentions

| Item | Status |
|------|--------|
| Remove `_BCS_DEMO_SIGNALS` dead path | DONE |
| `sync-nav-manifest.mjs` | DONE |
| `REPO_MEMORY.md` refresh | DONE (this session) |

## Verification

- `node --check crm/scripts/app.js` PASS
- `node --check crm/scripts/events/dom-handlers.js` PASS
- Live browser smoke: pending human pass
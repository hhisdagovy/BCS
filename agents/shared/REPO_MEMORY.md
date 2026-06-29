# BCS Repository Memory

> Generated repository intelligence for Blue Chip Signals (BCS).
> Source of truth for architecture docs remains `CLAUDE.md`. This file captures
> navigable memory for agents — what exists, how it connects, and where risk lives.
> Last scan: 2026-06-28.

---

## Current Understanding

**Blue Chip Signals** is a premium algorithmic options trading signal service. Members receive real-time alerts on large-cap tickers (AAPL, AMZN, META, NVDA, SPY, TSLA) via Telegram. The public website is the sales funnel and member portal at `bluechipsignals.online`.

The repo is a **polyglot monorepo** with no single build step for the main site:

| Tier | Tech | Deploy |
|------|------|--------|
| Frontend | Static HTML/CSS/vanilla JS (+ one Vite React island) | GitHub Pages via `.github/workflows/deploy.yml` |
| Backend | Python Flask (`backend/main_flask.py`) | Railway (nixpacks/railway.toml) |
| Database | Supabase PostgreSQL + Auth + Storage | Supabase cloud |
| Edge | Deno TypeScript functions (`supabase/functions/`) | Manual `supabase functions deploy` |
| Ops agents | Python stdlib (`agent_system/`) | Local / triggered from Flask |

**Critical invariant:** API keys never committed. Source uses `%%PLACEHOLDER%%` tokens; GitHub Actions `sed`-injects secrets at deploy. Local dev uses `scripts/serve-local.mjs` + root `.env`.

There is **no React app** for the main member site. React exists only in `src/modules/thought-web/` (staff-gated Connections graph).

---

## Architecture Map

```
BCS/
├── *.html                    # Root pages (marketing, member tools, admin)
├── pages/
│   ├── signals/              # 6 ticker signal pages (aapl, amzn, meta, nvda, spy, tsla)
│   └── guides/               # 17 educational guide pages
├── assets/
│   ├── css/                  # global.css, signal-style.css, guide-style.css, fontawesome-subset
│   ├── js/                   # Nav, footer, auth, market widgets, config (26 modules)
│   └── images/, fonts/, download/
├── src/
│   ├── lib/                  # Supabase browser client + helpers (4 files)
│   └── modules/thought-web/  # Vite/React staff tool → builds to agents/thought-web/
├── crm/                      # Standalone CRM SPA (vanilla JS, ~13.7k lines in app.js)
├── agents/
│   ├── index.html            # Staff Agents Command Center (/agents)
│   ├── thought-web/          # Built artifact (gitignored, deploy-generated)
│   └── shared/               # Cross-agent memory (constitution, this file)
├── backend/                  # Flask API + SQLite signals.db + Supabase mirror
├── supabase/
│   ├── migrations/           # 30+ SQL migrations (CRM, site, agents, thought-web, billing)
│   └── functions/            # 18 edge functions + _shared/
├── agent_system/
│   ├── scanner/              # Production Ready Agent (repo scanner)
│   └── controller/           # Agent Controller (routing + approval gate)
├── scripts/                  # Local serve, env sync, replay tests, operator mining, FA subset
├── docs/                     # Runbooks, audits, SQL helpers
├── emails/                   # HTML email templates (also duplicated in edge functions)
├── .claude/                  # Claude Code pipeline, think bank, hooks, subagent defs
├── .grok/                    # Grok rules + skills (parity with Claude/Codex discipline)
└── .deepsec/                 # Security scanning workspace (separate from main deploy)
```

**Request flow (member page):**
1. Static HTML loads `nav-component.js` + auth module
2. `requireAuth` / `requirePlan` / `fetchMemberState` gate content
3. `member-onboarding` edge function returns entitlement state
4. Widgets call Finnhub/Polygon/Twelve Data via `config.js` (injected keys)
5. Signal history reads `bcs_signals` via Supabase client

**Request flow (CRM):**
1. `crm/index.html` → `crm/scripts/app.js` (monolithic SPA)
2. `supabase-crm-data-service.js` reads/writes `leads`, `profiles`, mail tables
3. Email send/sync via edge functions (`crm-send-email`, `crm-sync-email`)
4. Permissions enforced client-side (`permissions.js`) + RLS server-side

---

## Key Files and Responsibilities

| File | Responsibility |
|------|----------------|
| `CLAUDE.md` | Single source of truth: architecture, design system, auth, rules |
| `AGENTS.md` | Cross-AI operating protocol (Codex/Grok parity) |
| `agents/shared/ENGINEERING_CONSTITUTION.md` | Staff engineering review constitution |
| `index.html` | Marketing homepage (~244 KB, performance-sensitive) |
| `dashboard.html` | Member mission control (~5.1k lines, heaviest member page) |
| `dashboard-v2.html` | Beta desktop terminal UI (uses `v2-pure.js`) |
| `admin.html` | Staff admin panel (~3.7k lines) |
| `agents/index.html` | Agents Command Center — hygiene scores, run queue |
| `crm/scripts/app.js` | Entire CRM UI + routing (~13.7k lines) |
| `backend/main_flask.py` | Flask API, Telegram webhook, signal ingest, SQLite+Supabase mirror |
| `assets/js/nav-component.js` | Shared nav injection (public/internal/v2 brand) |
| `assets/js/supabase-auth-check.js` | `requireAuth`, maintenance gate, re-exports staff helpers |
| `assets/js/supabase-member-access.js` | `fetchMemberState`, `isStaffUser`, entitlement evaluation |
| `assets/js/config.js` | Central API key placeholders (Polygon, Finnhub, etc.) |
| `src/lib/supabase-browser.js` | Singleton Supabase client, CRM remember-me, `/.env` fallback |
| `src/lib/member-state-unwrap.js` | Normalizes edge function response shapes |
| `src/lib/parse-functions-http-error.js` | Edge function error parsing |
| `.github/workflows/deploy.yml` | Secret injection, think-bank build, thought-web build, Pages deploy |
| `scripts/serve-local.mjs` | Local dev server with `.env` injection |
| `scripts/test-replay.mjs` | 54-assertion regression canary for replay engine math |
| `agent_system/scanner/main.py` | Production readiness scan → fix plan JSON |
| `agent_system/controller/main.py` | Request/fix-plan routing with approval gate |

---

## Agent System

Three overlapping "agent" layers exist. They are **not** the same system.

### 1. Claude Code dev pipeline (`.claude/agents/`)
Markdown definitions for subagents: `orchestrator`, `researcher`, `spec-writer`, `frontend-builder`, `backend-builder`, `database-agent`, `validator`, `reviewer`, `fix-orchestrator`, `codehygiene`, `debug`, `legal-reviewer`. Invoked via Claude Code `/ship`, `/hygiene`, etc. Memory in `.claude/agents/memory/*.md`.

### 2. Python ops pipeline (`agent_system/`)
- **Scanner** (`agent_system/scanner/`): Read-only repo scan → `production_fix_plan.json`. Triggered from Flask (`PRODUCTION_READY_COMMAND`) or CLI.
- **Controller** (`agent_system/controller/`): Routes requests or fix-plan tasks to canonical agent slugs. Mock dispatch only (Stage 1). `agent_map.py` unifies three vocabularies (DB, Codex, controller).
- Tests: `test_queue_router` (8/8), scanner smoke checks.

### 3. Agents Command Center (`agents/index.html` + Supabase)
Staff-gated UI at `/agents` that:
- **Registers** agents in `agent_registry` table (seeded by migrations + `SEED_AGENTS` fallback in HTML)
- **Displays** hygiene scores from `platform_snapshots`, open findings, score history sparkline
- **Queues** work via `agent_run_requests` (insert + realtime subscription)
- **Logs** runs in `agent_runs`
- **Actions:** scan, fix, review, build, production-ready (some hit Flask `BACKEND_URL` directly)

**Auth gate:** `isStaffUser()` — dual check (`bcs_site_staff` OR `profiles.role`).

**Routing:** `ACTIONABLE` map in `agents/index.html` binds agent slugs to actions. Production-ready bypasses queue and calls Railway Flask endpoint.

**Execution:** Most agent work is **not auto-executed** from the dashboard. Requests are queued for human/AI pickup. Exception: `production-ready` can trigger Flask subprocess scan.

---

## CRM System

**Entry:** `crm/index.html` → `crm/scripts/app.js` (monolithic vanilla JS SPA).

**Panels:** overview, calendar, email, clients, members, admin, lead detail, imports, settings.

**Data layer:**
- Primary: `crm/scripts/services/supabase-crm-data-service.js` (~4.4k lines) — Supabase queries for `leads`, `profiles`, dispositions, notes, mail
- Legacy/local: `crm/scripts/services/crm-data-service.js` — `CrmDataService` class (CSV export, field normalization); appears to be pre-Supabase or fallback patterns
- Auth: `crm/scripts/services/supabase-auth-service.js`
- Permissions: `crm/scripts/services/permissions.js` — role → permission Set (`admin`, `sales`, `senior`, `support`)
- Timezone: `crm-time-zone-resolver.js` + `us-area-code-time-zones.js`

**Supabase tables (from migrations):** `leads`, `profiles`, `crm_email_*` tables (mailboxes, templates, signatures), disposition/tag tables, saved filters.

**RLS pattern:** Helper functions `crm_current_active_profile_role()`, `crm_can_access_lead_record()`, `crm_has_global_workspace_read_access()` — security definer functions gate row access by role and assignment.

**Edge functions:**
- `crm-send-email`, `crm-sync-email` — outbound email
- `crm-save-mailbox`, `crm-save-profile-preferences` — workspace config
- `admin-create-member`, `admin-delete-member`, `admin-create-employee` — staff provisioning

**Risk:** `app.js` is 13,681 lines — single point of failure for all CRM behavior. Client-side permission checks must always be backed by RLS.

---

## Dashboard System

**Primary:** `dashboard.html` — member "Mission Control" after login.
- Auth: `requireAuth` + `fetchMemberState` + plan/ticker gating
- Widgets: market pulse, fear/greed, earnings calendar, BLS data, signal channels, backend signals, charts
- Scripts: 10+ deferred JS modules, `demo-data.js` (defer added per perf audit)
- Staff bypass: `isStaffUser` for maintenance/entitlement edge cases
- Link to beta: `dashboard-v2.html` (hidden until eligible)

**Beta:** `dashboard-v2.html` — desktop terminal layout.
- Uses `assets/js/v2-pure.js` for pure functions (verified by `scripts/verify-v2-pure.mjs`)
- Nav brand in `nav-component.js` links to v2 route
- Separate CSS token system (`--v2-*` variables) — parallel design system

**Routing:** No server router. GitHub Pages serves flat HTML. `scripts/serve-local.mjs` maps extensionless paths locally.

---

## Thought Web System

**Purpose:** Staff-only "Connections" graph — paste daily briefing → extract entities/edges → persist graph.

**Source:** `src/modules/thought-web/` (React 19 + Vite + TypeScript).
- `ThoughtWebPage.tsx` — main page orchestration
- `components/` — GraphView, BriefingInput, NodeDetailPanel, FilterPanel, TopThemesPanel
- `services/graphApi.ts` — Supabase persistence API
- `services/graphMerge.ts`, `mockExtraction.ts` — graph logic
- `prod-main.tsx` — production bootstrap with staff auth gate
- Tests: `tests/graphApi.test.ts`, `tests/pipeline.test.ts` (tsx --test)

**Build/deploy:**
- `npm run build` in `src/modules/thought-web/` → copies to `agents/thought-web/` (gitignored)
- Deploy workflow runs `npm ci && npm run build` on every push to main
- Served at `/agents/thought-web/` (staff-gated)

**Database:** Migrations `20260620160551_connections_thought_web.sql`, `20260620172957_thought_web_snapshot_rpc.sql`.
- Tables: `briefings`, `nodes`, `edges`, `graph_snapshots`
- RLS: `bcs_is_staff_user()` for authenticated staff

**Integration:** Loads shared `supabase-browser.js`, `supabase-auth-check.js`, nav/footer components. No separate auth system.

---

## Supabase/Data Layer

### Browser client
- `src/lib/supabase-browser.js` — ESM import from esm.sh, singleton, `%%VITE_*%%` placeholders
- `src/lib/supabase.ts` — typed variant (limited usage)
- Local dev: reads `/.env` endpoint from `serve-local.mjs` when placeholders present

### Key tables (non-exhaustive)
| Table | Purpose |
|-------|---------|
| `profiles` | User profiles, CRM roles, setup state |
| `bcs_site_staff` | Public-site staff gate (admin.html, agents, thought-web) |
| `bcs_entitlements` | Subscription entitlements (plan, ticker, status) |
| `bcs_signals` | Public signal history (mirrored from Flask) |
| `bcs_site_documents` | Maintenance mode, signal toggles, public stats JSON |
| `bcs_faq_items`, `bcs_roadmap_*` | CMS-like public content |
| `leads` + CRM tables | CRM workspace |
| `agent_registry` | Agent catalog for Command Center |
| `agent_runs`, `agent_run_requests` | Agent execution queue |
| `platform_snapshots`, `hygiene_reports`, `finding_states` | Hygiene/production-ready scores |
| `briefings`, `nodes`, `edges`, `graph_snapshots` | Thought Web |
| `think_bank_*` | Think bank nodes (migration `20260622000000_think_bank.sql`) |

### RLS assumptions
- **Staff:** `bcs_is_staff_user()` checks `profiles.role` (admin/staff/owner/super_admin)
- **Site staff:** `bcs_site_staff` table — separate from CRM roles; used by admin.html and public staff pages
- **CRM:** Role-based via `crm_*` helper functions; reps see assigned leads only
- **Signals:** Public read policies on `bcs_signals` (marketing stats)
- **Service role:** Flask backend and edge functions bypass RLS — never expose service key to browser

### Edge functions (18)
`member-onboarding`, `stripe-checkout-fulfillment`, `stripe-lifecycle`, `telegram-bot`, `send-password-reset`, `admin-create-member`, `admin-delete-member`, `admin-create-employee`, `crm-send-email`, `crm-sync-email`, `crm-save-mailbox`, `crm-save-profile-preferences`, `briefing-desk-send`, `briefing-desk-unsubscribe`, `morning-brief-notify`, `hygiene-notify`, `operator-model`, `platform-snapshot`

Shared: `_shared/cors.ts`, `stripe.ts`, `crm-email.ts`, `telegram.ts`

---

## Known Patterns

### Naming
- HTML pages: `kebab-case.html` at root or `pages/signals/{ticker}-signal.html`
- JS modules: `kebab-case.js` in `assets/js/`
- CSS: `global.css` variables `--primary-gold`, `--dark-bg`, etc.
- Supabase tables: `bcs_*` prefix for site tables, `crm_*` for CRM helpers
- Agent slugs: `snake_case` in DB (`code_agent`, `bcs_ops_agent`)

### File organization
- **No bundler** for main site — each page declares its own `<script>` tags
- **Shared injection** via `nav-component.js` + `footer-component.js` placeholders
- **Member gating** via ES module imports from `/assets/js/` and `/src/lib/`
- **Staff gating** via `isStaffUser()` inline in page scripts
- **Generated artifacts** gitignored: `think-bank.html`, `agents/thought-web/`, `.claude/think-bank.json`

### State management
- No global state library. Per-page IIFE/module scope.
- CRM: monolithic `app.js` module state
- Auth state: Supabase session + `member-onboarding` fetch_state payload
- Think bank: `window.THINK_BANK` JSON injected at deploy render time

### Styling
- Dark luxury aesthetic — CSS variables from `global.css`
- Signal pages: `signal-style.css` (imports global)
- Guide pages: `signal-style.css` + `guide-style.css`
- Rule: `overflow-x: clip` not `overflow: hidden` (sticky breakage)
- Self-hosted Font Awesome subset (`assets/css/fontawesome-subset.css`)

### Data fetching
- Supabase client for auth, entitlements, signals, CRM, agents
- Edge functions via `supabase.functions.invoke()`
- Market data: direct browser calls to Polygon/Finnhub/Twelve Data/Alpha Vantage/BLS
- Flask backend: `backend-signals.js`, econ-engine → `https://bluechipsignals-production.up.railway.app`

---

## Reusable Components

| Component | Path | Use for |
|-----------|------|---------|
| Supabase client | `src/lib/supabase-browser.js` | All auth/data (never instantiate twice) |
| Auth guards | `assets/js/supabase-auth-check.js` | `requireAuth`, `requirePlan`, maintenance |
| Member access | `assets/js/supabase-member-access.js` | Entitlements, staff checks |
| Nav | `assets/js/nav-component.js` | All pages via `#nav-placeholder` |
| Footer | `assets/js/footer-component.js` | All pages via `#footer-placeholder` |
| API config | `assets/js/config.js` | Central key placeholders |
| Error parsing | `src/lib/parse-functions-http-error.js` | Edge function errors |
| Member unwrap | `src/lib/member-state-unwrap.js` | Normalized onboarding state |
| CRM formatters | `crm/scripts/utils/formatters.js` | Email/phone/tag normalization |
| CRM permissions | `crm/scripts/services/permissions.js` | Role-capability checks |
| V2 pure functions | `assets/js/v2-pure.js` | Dashboard v2 logic (testable) |
| Graph API | `src/modules/thought-web/services/graphApi.ts` | Thought web persistence |

---

## Duplicate or Overlapping Code

| Area | Duplication | Notes |
|------|-------------|-------|
| CRM data services | `crm-data-service.js` vs `supabase-crm-data-service.js` | Legacy local/CSV vs live Supabase; verify which paths still call `CrmDataService` |
| Dashboard versions | `dashboard.html` vs `dashboard-v2.html` | Parallel UI systems with separate CSS tokens |
| Email templates | `emails/*.html` vs `supabase/functions/*/.*-email.html` | Welcome/reset templates duplicated across deploy surfaces |
| Thought web artifacts | `src/modules/thought-web/dist/` vs `agents/thought-web/` | Build output copied; dist may be stale locally |
| Staff check logic | `bcs_is_staff_user()` SQL vs `isStaffUser()` JS | Must stay in sync (dual check in JS adds `bcs_site_staff`) |
| Agent naming | `.claude/agents/` vs `agent_registry` DB vs `agent_system/controller/data/` | Unified by `agent_map.py` + migration `20260614010000` but drift risk remains |
| Auth documentation | `CLAUDE.md` references `requireMember` | Documented but not defined — actual pattern is `fetchMemberState` + `evaluateMemberStateAccess` |
| Think bank render | `.claude/think-bank.html` vs root `think-bank.html` | Generated; only deploy artifact matters |
| Config injection | `deploy.yml` sed vs `serve-local.mjs` | Two pipelines must stay aligned on placeholder names |

---

## Dead Code / Suspicious Code

| Item | Location | Concern |
|------|----------|---------|
| `demo-data.js` | Loaded on dashboard, trading-journal, signal-history, trade-planner | May be dead weight for non-demo users; perf audits flagged |
| `dashboard-v2.html` | Beta page | Parallel system; unclear production timeline |
| `crm-data-service.js` | CRM services | Possibly legacy pre-Supabase; may be unused paths |
| `src/modules/thought-web/dist/` | Local build output | May be stale; production uses `agents/thought-web/` |
| `8038b4365a8fcdc5af7eb4e66fa6d1f8.txt` | Root | IndexNow key file — intentional but looks orphaned |
| `.claude/worktrees/` | 30+ worktree dirs | Local Claude artifacts; not app code but adds repo noise |
| `scripts/node_modules/` | Present despite README saying removed | Large vendored tree |
| `dd.html` | Root | Minimal redirect/stub page |
| Bundled thought-web JS | `agents/thought-web/assets/index.prod-*.js` | Vendored production bundle — not hand-maintained; scanner noise |
| `CLAUDE.md` `requireMember` | Documentation | References nonexistent export — doc drift |

---

## Ponytail Opportunities

1. **CRM `app.js` (13.7k lines)** — Split into route-level modules without adding a framework; use native ES modules already established elsewhere.
2. **Dashboard widget loading** — IntersectionObserver lazy-init already partially done; extend to all below-fold widgets instead of custom loaders.
3. **`demo-data.js`** — Gate behind a query flag or staff-only instead of loading on every member page.
4. **Email templates** — Single source HTML partial included at edge function build time instead of duplicating `emails/` and `supabase/functions/`.
5. **`dashboard-v2` CSS tokens** — Map `--v2-*` to existing `--primary-gold` / `--dark-bg` variables instead of parallel token set.
6. **Staff check** — One shared `isStaffUser` is already exported; audit pages that reimplement partial checks.
7. **CRM permissions** — RLS already encodes rules; client `permissions.js` could be generated from a single capability matrix file.
8. **Think bank build** — Already uses Node scripts; could be a `package.json` script at repo root instead of inline deploy.yml steps.
9. **Font Awesome** — Subset build already exists (`build-fa-subset.mjs`); audit pages still linking cdnjs (guide pages).
10. **Agent seed data** — `SEED_AGENTS` in `agents/index.html` duplicates `agent_registry` migration; rely on DB-only with empty-state UI.
11. **Config injection** — `serve-local.mjs` and `deploy.yml` share sed logic; extract one `inject-config.mjs` script.
12. **Thought web** — Mock extraction service could be replaced by edge function when ready (Supabase already has graph tables).
13. **Navigation** — Static nav links could be data-driven from one JSON manifest instead of string concat in `nav-component.js`.
14. **Signal pages** — 6 nearly identical ticker pages; template generation from one manifest (HTML, not React).
15. **Hygiene snapshots** — `platform-snapshot` edge function + Flask scan; consolidate trigger path.

---

## Risk Areas

1. **`backend/main_flask.py`** — Telegram webhook, signal ingest, admin routes, production-ready subprocess, SQLite+Supabase dual-write
2. **`crm/scripts/app.js`** — All CRM business logic client-side; RLS is the real gate
3. **`supabase/functions/stripe-*`** — Payment fulfillment and subscription lifecycle
4. **`supabase/functions/telegram-bot`** — Member channel access + auto-kick
5. **`supabase/functions/member-onboarding`** — Entitlement source of truth for member gating
6. **`supabase/migrations/*.sql`** — Append-only; never edit old migrations
7. **`assets/js/config.js`** — Placeholder tokens; real keys injected at deploy
8. **`src/lib/supabase-browser.js`** — Publishable key only, but still sensitive to misconfiguration
9. **`agents/index.html`** — Queues production-ready scans against live Railway backend
10. **`.github/workflows/deploy.yml`** — Secret injection pipeline; one wrong sed pattern leaks placeholders to production
11. **`admin.html`** — Staff operations (member management, site config)
12. **Dual staff models** — `bcs_site_staff` vs `profiles.role` vs CRM roles — easy to miswire
13. **Flask `CORS(app, resources={r"/api/*": {"origins": "*"}})`** — Open CORS on API routes
14. **Signal dual-write** — SQLite on Railway + Supabase mirror; drift if Supabase env missing

---

## Do Not Touch Without Approval

| Category | Files/Systems |
|----------|---------------|
| Secrets | `assets/js/config.js`, `src/lib/supabase-browser.js`, `.env`, GitHub Secrets, Railway env |
| Migrations | `supabase/migrations/*` (append new only) |
| Auth/RLS | `supabase/migrations/*crm*`, `*staff*`, `*entitlement*`, `supabase-auth-check.js`, `supabase-member-access.js` |
| Payments | `supabase/functions/stripe-checkout-fulfillment/`, `stripe-lifecycle/`, `_shared/stripe.ts` |
| Webhooks | `backend/main_flask.py` (Telegram), `supabase/functions/telegram-bot/` |
| Edge deploys | All `supabase/functions/*` (manual deploy, not CI) |
| Live Algo | Signal posting logic, Telegram alert formatting, `bcs_signals` write paths |
| Production deploy | `.github/workflows/deploy.yml`, `main` branch |
| Generated | `think-bank.html`, `agents/thought-web/` (rebuilt by CI) |
| Legal/compliance | `terms.html`, `disclaimer.html`, `privacy.html`, `legal.html`, `refund.html`, `cancellation.html` |

---

## Recommended Next Reviews

1. **CRM `app.js` decomposition audit** — Map panels to extractable modules; identify RLS-only vs client-logic boundaries (Ponytail: ES modules, no new framework).
2. **Auth path consistency audit** — Verify every member-gated page uses `fetchMemberState` + `evaluateMemberStateAccess`; fix `requireMember` doc drift.
3. **Stripe + entitlement lifecycle review** — Trace checkout → fulfillment → telegram kick → dashboard access end-to-end.
4. **Dashboard performance pass** — Complete lazy-init from `reports/mobile-performance-audit.md`; validate `demo-data.js` necessity.
5. **Agent system identity sync** — Verify `agent_map.py`, `agent_registry` migration, and `SEED_AGENTS` are aligned after any agent rename.

---

## Environment Variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `VITE_SUPABASE_URL` | GitHub Secrets, `.env`, deploy sed | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | GitHub Secrets, `.env`, deploy sed | Browser anon key |
| `SUPABASE_URL` | Railway | Flask + edge service role client |
| `SUPABASE_SERVICE_ROLE_KEY` | Railway | Flask signal mirror (bypasses RLS) |
| `FLASK_SECRET_KEY` | Railway | Session signing (boot fails if empty) |
| `POLYGON_API_KEY`, `POLYGON_API_KEY_2` | GitHub Secrets | Market data + charts |
| `ALPHA_VANTAGE_KEY`, `BLS_API_KEY` | GitHub Secrets | TSLA financials, econ data |
| `TWELVE_DATA_API`, `FINNHUB_API` | GitHub Secrets | Market pulse, earnings |
| `TELEGRAM_*` | Railway | Bot webhook secrets |
| `STRIPE_*` | Supabase edge secrets | Payment webhooks |
| `PRODUCTION_READY_TIMEOUT_SECONDS` | Railway (optional) | Agent scan timeout |

**Never in browser:** `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, Telegram secrets.

---

## Scripts

| Script | Purpose |
|--------|---------|
| `scripts/serve-local.mjs` | Local dev server with env injection |
| `scripts/sync-api-env.mjs` | Copy keys from deployed config to `.env` |
| `scripts/test-replay.mjs` | 54-assertion replay engine regression |
| `scripts/verify-v2-pure.mjs` | Dashboard v2 pure function tests |
| `scripts/verify-v2-nav.mjs` | Nav rendering verification |
| `scripts/build-fa-subset.mjs` | Font Awesome subset regeneration |
| `scripts/operator-mine.mjs`, `operator-sync.mjs` | Operator model mining |
| `scripts/think-bank-pull.mjs` | Think bank sync |
| `scripts/preflight-harness.mjs` | Pre-ship checks |
| `scripts/check-secrets.sh` | Secret leak prevention |
| `.claude/hooks/think-bank*.mjs` | Think bank assemble/render/push |

---

## Deployment / Runtime

| Surface | Runtime | Trigger |
|---------|---------|---------|
| Static site | GitHub Pages | Push to `main` |
| Flask API | Railway (nixpacks) | Push to `main` |
| Edge functions | Supabase Deno | Manual CLI deploy |
| Thought web | Built in CI, served as static | `deploy.yml` build step |
| Think bank page | Rendered in CI from JSONL | `deploy.yml` |
| Local dev | `node scripts/serve-local.mjs` | Manual |

**CNAME:** `bluechipsignals.online` → GitHub Pages.
**Backend URL:** `https://bluechipsignals-production.up.railway.app` (hardcoded in agents/index.html, backend-signals.js).

---

## Testing Setup

| Layer | Tool | Coverage |
|-------|------|----------|
| Replay engine | `scripts/test-replay.mjs` | 54 assertions (mandatory before engine changes) |
| Thought web | `tsx --test` in `src/modules/thought-web/` | graphApi, pipeline unit tests |
| Agent system | `python -m agent_system.*.tests.*` | Queue router 8/8, scanner smoke |
| V2 dashboard | `verify-v2-pure.mjs`, `verify-v2-nav.mjs` | Pure function + nav checks |
| Perf | `lighthouserc.json` | Performance budget CI (0.95 score targets) |
| E2E | Playwright in `scripts/package.json` | Available but no formal CI wiring found |
| Main site | None | No automated test suite for 50+ HTML pages |

**Gap:** No integration tests for auth gating, Stripe flows, or CRM RLS.
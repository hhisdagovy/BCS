# CLAUDE.md — Blue Chip Signals

## Architecture

**Frontend** — Static HTML/vanilla JS, deployed to GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`.

**Backend** — Python Flask API (`backend/main_flask.py`) deployed on Railway. Reads/writes Supabase (primary) and Firebase Firestore (legacy, still partially active). Config: `railway.toml` / `nixpacks.toml`.

**Database** — Supabase (PostgreSQL). Firebase Firestore is being phased out; see `docs/MIGRATE_FIRESTORE_TO_SUPABASE.md`.

**Two function systems** — both currently active:
- `supabase/functions/` (Deno/TypeScript, deployed via Supabase CLI) — **the modern path**. Handles member onboarding, admin user create/delete, CRM email, and the active Stripe fulfillment (`stripe-checkout-fulfillment`). Shared utilities in `supabase/functions/_shared/` (`cors.ts`, `stripe.ts`, `crm-email.ts`).
- `functions/` (Firebase Cloud Functions, Node 20) — **legacy**, still receives Stripe webhooks for older flows and writes to Firestore. New work goes in Supabase Edge Functions, not here.

## Secrets — Critical Pattern

API keys are **never committed**. Source files contain `%%PLACEHOLDER%%` tokens; GitHub Actions replaces them at build time:

```
assets/js/config.js          ← POLYGON_API_KEY, ALPHA_VANTAGE_KEY, BLS_API_KEY, TWELVE_DATA_API, FINNHUB_API
src/lib/supabase-browser.js  ← VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
assets/js/trend-strength.js  ← POLYGON_API_KEY (inlined directly)
assets/js/power-hour-momentum.js ← POLYGON_API_KEY (inlined directly)
```

**Never hardcode real keys.** If adding a new API key: add the placeholder token to the source file, add the secret to GitHub Secrets, and add a `sed` injection step in `.github/workflows/deploy.yml`.

Railway env vars for the Flask backend: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`.

## Navigation Component

All pages use a shared nav injected via `assets/js/nav-component.js`. To include it in an HTML page:

```html
<div id="nav-placeholder" data-nav-type="public"></div>   <!-- public/marketing pages -->
<div id="nav-placeholder" data-nav-type="internal"></div> <!-- member/admin pages -->
<script src="/assets/js/nav-component.js"></script>
```

Nav changes belong in `nav-component.js`, not in individual HTML files.

## Auth Pattern

Protected pages use `assets/js/supabase-auth-check.js` (ES module import). The Supabase browser client lives in `src/lib/supabase-browser.js`. Member access/plan gating is in `assets/js/supabase-member-access.js`.

Staff/admin status is checked two ways (either grants access):
1. Membership in `bcs_site_staff` (public site staff)
2. CRM `profiles.role` ∈ `{admin, staff, owner, super_admin}`

Edge Functions like `admin-create-member` enforce this dual check server-side. Do not gate admin-only logic on one path alone.

## Page Map

| Type | Files |
|------|-------|
| Public | `index.html`, `about.html`, `pricing.html`, `legal.html`, `terms.html`, `privacy.html`, `disclaimer.html`, `faq.html`, `contact.html`, `book-demo.html`, `roadmap.html` |
| Auth | `login.html`, `reset-password.html` |
| Member | `dashboard.html`, `signal-history.html`, `account.html`, `trade-planner.html`, `trading-journal.html`, `track-record.html`, `upgrade.html`, `welcome-setup.html` |
| Admin | `admin.html`, `check-admin.html` |

## Key Directories

```
assets/js/       — Shared frontend modules (config, nav, auth, market data)
assets/css/      — Stylesheets (global.css + page-specific)
src/lib/         — Supabase browser client + shared utilities
backend/         — Flask API (main_flask.py, requirements.txt, Procfile)
functions/       — Firebase Cloud Functions (Stripe webhooks)
supabase/        — Supabase config, migrations, CRM
docs/            — Migration docs, SQL scripts, architecture notes
crm/             — CRM sub-app (Supabase-backed)
pages/           — Additional sub-pages
```

## Deployment

- **Frontend**: push to `main` → GitHub Actions → GitHub Pages. No manual step.
- **Flask backend**: Railway auto-deploys from `main` using `nixpacks.toml`.
- **Supabase Edge Functions**: `supabase functions deploy <name>` from repo root. Not auto-deployed.
- **Supabase migrations**: `supabase db push`, or paste into SQL Editor. Filename convention: `YYYYMMDD_description.sql` (add `HHMMSS` suffix when multiple land the same day, e.g. `20260319000001_*`).
- **Firebase Functions** (legacy): `firebase deploy --only functions` — only when touching the legacy Stripe webhook path.

## Migrations — Do Not Delete

Files in `supabase/migrations/` are the schema history. **Never `git rm` an old migration** — it breaks reproducible setup, `supabase db push`, and teammates' local DBs. To revert a schema change, write a new migration that undoes it. For local resets, use `supabase db reset` (dev only).

## Development Rules

- **Mobile first**: check responsive layout on every UI change. Recent commits show frequent mobile fixes.
- **Admin isolation**: admin logic lives in `admin.html` + `check-admin.html`. Never expose admin state to public pages.
- **No secret leaks**: `assets/js/config.js` and `src/lib/supabase-browser.js` must only contain `%%PLACEHOLDER%%` tokens — never real values.
- **Nav changes are global**: editing `nav-component.js` affects every page simultaneously.
- **Supabase over Firestore**: new features write to Supabase. Firestore writes in `backend/main_flask.py` and `functions/index.js` are legacy.
- **HTML files contain inline `<style>` and `<script>`**: most pages are large self-contained files (e.g. `trading-journal.html` ~3.7k lines, `trade-planner.html` ~1.5k lines). Page-specific JS/CSS lives inline; only genuinely shared code goes in `assets/`. Don't blindly extract — match the existing pattern for the page you're editing.

## Project Memory

Two layers exist — read both at session start, update when warranted:

1. **`.claude/MEMORY.md`** (manual, gitignored) — north star, current focus, goals, key decisions, open questions. Edit it directly when priorities shift, a meaningful decision is made, or a milestone lands. Don't log every session here; this is the durable signal.
2. **Auto-memory** (`~/.claude/projects/<this-project>/memory/`, managed by Claude Code) — enabled via `autoMemoryEnabled: true` in `.claude/settings.local.json`. Captures session context automatically and consolidates in the background (`autoDreamEnabled: true`). No manual maintenance needed.

When ending a session that involved a decision, a goal change, or a notable milestone, update `.claude/MEMORY.md` before stopping. Routine implementation work goes in auto-memory only.

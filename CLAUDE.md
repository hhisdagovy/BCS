# CLAUDE.md — Blue Chip Signals

Read this file fully before touching anything. It is the source of truth.

---

## What This Is

**Blue Chip Signals** — premium algorithmic options trading signal service. Members get real-time alerts on large-cap tickers (AAPL, AMZN, META, NVDA, SPY, TSLA) via Telegram. The website is the sales funnel and member portal.

**Domain:** `bluechipsignals.online`
**Support:** `support@bluechipsignals.online`
**Founder:** `hamza@bluechipsignals.online`

---

## Architecture

Three tiers. Keep them cleanly separated.

```
FRONTEND (GitHub Pages)
  Static HTML/CSS/vanilla JS — no build step, no bundler
  Deployed via .github/workflows/deploy.yml on push to main
  Files live at root and in pages/, crm/

BACKEND (Railway)
  Python Flask — backend/main_flask.py
  Auto-deploys from main via nixpacks.toml / railway.toml / Procfile
  Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

DATABASE (Supabase)
  PostgreSQL + Auth + Storage
  Browser client: src/lib/supabase-browser.js
  Typed client: src/lib/supabase.ts
  Migrations: supabase/migrations/

EDGE FUNCTIONS (Supabase / Deno)
  supabase/functions/ — TypeScript/Deno, deployed via Supabase CLI
  Handles: member onboarding, admin-create-member, admin-delete-member,
           CRM email, Stripe checkout fulfillment (stripe-checkout-fulfillment),
           Stripe subscription lifecycle / access revocation (stripe-lifecycle),
           Telegram identity linking + auto-kick (telegram-bot)
  Shared utilities: supabase/functions/_shared/ (cors.ts, stripe.ts, crm-email.ts, telegram.ts)
  Deploy: supabase functions deploy <name>  ← NOT auto-deployed, manual only
```

---

## Secrets — Critical Pattern

**API keys are NEVER committed.** Source files contain `%%PLACEHOLDER%%` tokens.
GitHub Actions replaces them at build time via `sed` steps in `.github/workflows/deploy.yml`.

Files that contain placeholder tokens:
```
assets/js/config.js          ← %%POLYGON_API_KEY%%, %%ALPHA_VANTAGE_KEY%%,
                                %%BLS_API_KEY%%, %%TWELVE_DATA_API%%, %%FINNHUB_API%%
src/lib/supabase-browser.js  ← %%VITE_SUPABASE_URL%%, %%VITE_SUPABASE_PUBLISHABLE_KEY%%
assets/js/trend-strength.js  ← %%POLYGON_API_KEY%% (inlined directly)
assets/js/power-hour-momentum.js ← %%POLYGON_API_KEY%% (inlined directly)
assets/js/signal-chart.js        ← %%POLYGON_API_KEY_2%% (dedicated charting key, inlined directly)
```

**Rules:**
- Never write a real API key into any source file
- When adding a new API key: use a new `%%TOKEN_NAME%%` placeholder in the source file,
  add the real value to GitHub Secrets, and add a `sed` step in deploy.yml
- Railway env vars for Flask backend are set in Railway dashboard — never in code
- `assets/js/config.js` must only ever contain `%%PLACEHOLDER%%` tokens — check before editing

---

## Design System

BCS aesthetic is **dark luxury**. Do not deviate.

### CSS Variables (defined in global.css — use these everywhere)
```css
--primary-gold:   #b3a17d
--secondary-gold: #E2CFB5
--dark-bg:        #080B0F
--darker-bg:      #050810
--light-text:     #FFFFFF
--gray-text:      #A0A0A0
--field-bg:       rgba(26, 31, 46, 0.7)
--success-green:  #2a571f
--danger-red:     #FF3B3B
```

### Per-signal-page variables (inline `<style>` on each signal page)
```css
--signal-accent: [per-ticker color]
--signal-glow:   [per-ticker rgba glow]
```

### Stylesheet Rules
- `signal-style.css` **@imports global.css** — signal pages only need one stylesheet link
- `guide-style.css` does **not** import global.css — guide pages load both
- Do not introduce new CSS frameworks or external stylesheets
- Do not use `overflow: hidden` — always `overflow-x: clip` (hidden breaks position:sticky)
- Body and html use `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- Guide pages use `'Inter'` font (loaded from system/CDN)

---

## Standard Page Boilerplate

Every HTML page follows this structure:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>[Page Title] - Blue Chip Signals</title>
    <link rel="icon" href="assets/images/favicon.ico" sizes="any">
    <link rel="apple-touch-icon" href="assets/images/apple-touch-icon.png">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <link rel="stylesheet" href="assets/css/signal-style.css">
    <!-- For guide pages, add: <link rel="stylesheet" href="assets/css/guide-style.css"> -->
    <style>
        /* Page-specific styles live here inline */
    </style>
</head>
<body>
    <div id="nav-placeholder" data-nav-type="public"></div>  <!-- or "internal" for member pages -->
    <script src="assets/js/nav-component.js"></script>

    <main>
        <!-- page content -->
    </main>

    <script src="assets/js/footer-component.js"></script>
    <!-- Page-specific scripts below, auth scripts first if member-gated -->
</body>
</html>
```

**Nav type values:**
- `data-nav-type="public"` — marketing, public, auth pages
- `data-nav-type="internal"` — member dashboard, account, member tools, admin

---

## Navigation and Footer Components

Nav and footer are JavaScript components injected at runtime.

- `assets/js/nav-component.js` — injects the nav using `#nav-placeholder`
- `assets/js/footer-component.js` — injects the footer (script tag at bottom of `<body>`)

**Never hardcode nav or footer HTML in a page.**
**Nav changes affect every page — edit nav-component.js only when the task is explicitly about nav.**

---

## Auth Pattern

```javascript
// Logged-in check (public page that adapts for auth state)
import { redirectIfLoggedIn, updateAuthButton } from '/assets/js/supabase-auth-check.js';

// Member-only page (redirect to login if not logged in)
import { requireAuth } from '/assets/js/supabase-auth-check.js';

// Paid member / plan gating (fetch state, then evaluate access)
import { fetchMemberState, evaluateMemberStateAccess } from '/assets/js/supabase-member-access.js';

const { session, state } = await fetchMemberState(supabase);
const access = evaluateMemberStateAccess(state, { requireSetup: true });
if (access.status !== 'ok') {
  // redirect using access.code: account_issue | setup_incomplete | inactive | plan_required
}
```

There is no `requireMember` export. Use `fetchMemberState` + `evaluateMemberStateAccess`
(or `requirePlan` from `supabase-auth-check.js` for ticker/plan pages).

Auth scripts must load before any member-gated content renders.
Use `type="module"` on script tags that use ES imports.

Supabase browser client — always import from the existing client:
```javascript
import { supabase } from '/src/lib/supabase-browser.js';
```
Never instantiate a second Supabase client.

### Admin Access — Dual Check
Staff/admin status is granted if EITHER condition is true:
1. User exists in `bcs_site_staff` table (public site staff)
2. User's `profiles.role` is one of: `admin`, `staff`, `owner`, `super_admin`

Never gate admin logic on only one of these paths. Edge Functions enforce this server-side.

---

## CSS Classes — Quick Reference

### Global (global.css)
- `.login-btn`, `.logout-btn` — gold gradient pill button
- `.nav-dashboard-link` — gold colored nav link
- `.footer-shell`, `.footer-copy`, `.footer-actions`, `.footer-social`, `.footer-trust`
- `.sd-ticker`, `.sd-name` — dropdown ticker/name text

### Signal Pages (signal-style.css)
- `.sp-hero`, `.sp-hero-inner` — 2-col grid hero (stacks on mobile)
- `.sp-badge` — outline pill badge
- `.sp-ticker` — large gold gradient ticker symbol
- `.sp-subtitle`, `.sp-description` — hero text
- `.sp-stat-chips`, `.sp-stat-chip` — small data pills
- `.sp-cta-btn` — gold gradient CTA button
- `.sp-phone`, `.sp-phone-screen`, `.sp-tg-header`, `.sp-tg-body`, `.sp-signal-card` — phone mockup
- `.sp-strat`, `.sp-strat-ribbon`, `.sp-strat-col` — 4-col strategy ribbon
- `.sp-why`, `.sp-why-marquee-wrap`, `.sp-why-track`, `.sp-why-card` — marquee card strip
- `.sp-example`, `.sp-mockup-wrap`, `.sp-feature-list` — signal example section
- `.sp-strategy`, `.sp-strategy-grid`, `.sp-strategy-card` — 3-col strategy cards
- `.sp-tools`, `.sp-tools-grid`, `.sp-tool-card`, `.sp-tool-btn` — tools section
- `.sp-cta-section`, `.sp-cta-card`, `.sp-cta-stats`, `.sp-cta-stat` — bottom CTA
- `.btn-primary`, `.btn-outline` — CTA buttons
- `.sp-reveal`, `.sp-visible` — scroll reveal (JS adds `.sp-visible`)
- Animations: `sp-fade-up`, `sp-grid-drift`, `sp-shimmer-sweep`, `sp-pulse`

### Guide Pages (guide-style.css)
- `.guide-hero`, `.guide-hero-content` — hero section
- `.guide-badge` — outline pill badge
- `.guide-title`, `.guide-subtitle` — hero typography
- `.guide-content` — max-width 1200px wrapper
- `.content-section` — card: `rgba(26,31,46,0.55)` bg, gold border, 20px radius
- `.gp-reveal`, `.gp-visible` — scroll reveal
- `.alert-box` — red warning callout (left border `--danger-red`)
- `.guide-highlight-box` — gold info callout (left border `--primary-gold`)
- `.back-button` — pill back link

---

## Page Code Layout — Two Conventions

**App pages split by concern.** The member app pages (dashboard.html, trading-journal.html, admin.html, signal-history.html) keep markup in the HTML shell and load their page-specific code from per-page files:

```
assets/css/pages/<page>.css      page styles (linked in <head>)
assets/js/pages/<page>.js        classic scripts (no imports)
assets/js/pages/<page>-app.js    ES modules (type="module")
```

These files belong to exactly one page. They are not shared libraries — do not import them from another page. When extracting a module script, rewrite page-relative imports (`./src/...`, `./assets/...`) to root-absolute (`/src/...`, `/assets/...`); import specifiers resolve against the script file, not the page. The tiny `bcs-auth-pending` gate always stays inline in `<head>`.

**Split public pages** (same `assets/css|js/pages/` pattern as app pages): `about.html`, `roadmap.html`, `track-record.html`, `briefing.html`, plus `index.html` JS only (see below).

**Marketing and signal pages stay inline** unless explicitly told to split or they are in the split list above. Page-specific JS and CSS lives in `<style>` and `<script>` blocks inside the HTML file.

**index.html — permanent CLS exception (do not extract CSS).** This is a standing rule, not a temporary deferral.
- JS is extracted: `assets/js/pages/index.js`, `index-app.js`.
- CSS stays in a large inline `<style>` block in `index.html` (~3k lines). Do not move it to `assets/css/pages/index.css` without new Lighthouse proof.
- Why: the homepage is the funnel's cold first view. Measured Jul 2026: externalizing index CSS roughly doubled CLS on prod. First-paint layout for the iris hero, risk simulator shell, and tape sections depends on CSS arriving in the initial HTML response.
- Allowed changes: edit the inline block in place, add small critical inline snippets for new above-fold UI, extract *new* below-fold CSS only if a before/after Lighthouse run on live `https://bluechipsignals.online/` shows median CLS ≤ 0.1 and perf score does not drop.
- Forbidden without Hamza sign-off: linking a full external index stylesheet, `@import` of page CSS in `<head>`, or bundling index styles into `global.css`.

When adding a new section to an existing page: follow that page's convention. Split page: styles to its `pages/` css file, code to its `pages/` js file. Inline page: styles to the `<style>` block in `<head>`, scripts to the `<script>` block(s) at the bottom. Never extract to *shared* files unless the code is genuinely reused across multiple pages.

---

## File Map

```
Root HTML (public/marketing):
  index.html, about.html, pricing.html, faq.html, roadmap.html,
  contact.html, book-demo.html, disclaimer.html, legal.html,
  terms.html, privacy.html, refund.html, cancellation.html,
  track-record.html

Auth:
  login.html, reset-password.html

Member (require auth + paid membership):
  dashboard.html, signal-history.html, account.html, upgrade.html,
  trade-planner.html, trading-journal.html

Admin (require staff/admin status — dual check):
  admin.html

Due Diligence:
  about/due-diligence.html, dd.html

Signal pages (one per ticker):
  pages/signals/{ticker}-signal.html

Guide pages (educational/SEO):
  pages/guides/{ticker}-{topic}.html

CRM (internal staff tool — Supabase-backed):
  crm/index.html, crm/scripts/app.js, crm/styles.css

Backend:
  backend/main_flask.py, backend/requirements.txt, backend/Procfile

Agent system (Python — internal ops tooling, not user-facing):
  agent_system/scanner/    — Production Ready Agent: scans the repo, emits fix plans (producer)
  agent_system/controller/ — Agent Controller: routes work to the right agent + approval gate (router)

Agents Command Center (frontend — staff-gated dashboard at /agents):
  agents/index.html        — UI over the agent_run_requests queue

Supabase:
  supabase/migrations/ — schema history (never delete files)
  supabase/functions/  — Edge Functions (Deno/TypeScript)
  supabase/config.toml

Key JS:
  assets/js/config.js           — API key placeholders ONLY
  assets/js/nav-component.js    — shared nav (touches every page)
  assets/js/footer-component.js — shared footer
  assets/js/supabase-auth-check.js
  assets/js/supabase-member-access.js
  src/lib/supabase-browser.js   — Supabase browser client (single instance)
  assets/js/bcs-replay.mjs      — shared risk-replay engine (see below)

Risk Replay Engine:
  scripts/replay-fixture-206.json — 206-trade workbook fixture (source of truth)
  scripts/test-replay.mjs         — 54 assertions against workbook reference numbers
```

### Agent folders — what owns what

There are agent-named folders on **three different tiers**. They are not duplicates, do not merge them:

| Folder | Tier | Job |
|--------|------|-----|
| `.claude/agents/` | Harness | Claude Code subagent definitions (researcher, reviewer, builders). The CLI only finds them here — never move. |
| `agents/` | Frontend | Deployed staff-gated "Agents Command Center" page (URL `/agents`). Frontend, like `crm/`. |
| `agent_system/scanner/` | Backend | **Producer** — scans the repo, emits `production_fix_plan.json`. |
| `agent_system/controller/` | Backend | **Router** — consumes the fix plan + dashboard queue, decides agent/risk/approval. |

The two Python halves live under one `agent_system/` parent because they are one pipeline:
`scanner (scan) -> production_fix_plan.json -> controller (route) -> dispatch`.
Run from repo root: `python -m agent_system.controller.main`, `python -m agent_system.scanner.main`.

---

## The Front Door — Request Routing

Every request is classified before it is acted on. Read the ask, decide what kind
of work it is, hand it to the skill or agent that makes the job easiest, and say
the decision in one line first: `route: "<request>" → <skill/agent> (<why>)`.

- Free-text requests route via the **`/route` skill** (`.claude/commands/route.md`) — the intent→skill/agent table.
- Structured dashboard rows route via **`agent_system/controller/queue_router.py`** — the same decision, in code.

Both end in the same place, and both obey the **branch-isolation posture**:

> A route that edits files never works on `main`. It auto-runs on an isolated
> branch `<agent>/<date>/<topic>` (e.g. `ux_agent/2026-06-16/pricing-mobile`),
> cut from `main`, and stops at an open PR. The agent never pushes to or merges
> into `main` — a human performs the merge. Legal review is not a per-PR gate; it
> runs as a weekly batch over the week's PRs (Rule 13).

The branch is the blast radius: a bad auto-fix sits on a throwaway branch you can
delete. What still parks for a human even on a branch (touches live systems):
security/auth, compliance/legal posture, trading-engine or live-alert behavior,
**running** a migration, **deploying** an edge function, secrets/`config.js`, and
anything that would push to `main`.

### The merge lane — `/merge-routines`

The agent still never merges its own PR. The merge is a separate, later pass with
its own gates: the **`/merge-routines`** sweep (`scripts/merge-routine-prs.mjs`),
run by a daily scheduled session at 10:00. Owner-accepted 2026-08-18.

It lands **only scheduled-routine branches** — `perf_agent/`, `fix/hygiene-`,
`legal/`, `distill/`, `operator_review/`, `codehygiene/`, `chore/reports`. These
are near-entirely append-only bookkeeping under `.claude/`, they pile up, and they
conflict with each other on the same handful of state files. Interactive branches
(`claude/`, `grok/`, `codex/`, `frontend-builder/`, `debug_agent/`, `ux_agent/`)
are never auto-merged — Hamza reviews those himself.

Every PR must clear four gates or it parks, labelled `needs-human`, untouched:
1. **branch** — a scheduled-routine prefix
2. **path** — nothing on the sensitive surface above (`supabase/`, `backend/`,
   `agent_system/`, `.github/`, `config.js`, the auth helpers, `nav-component.js`,
   `src/lib/`, `bcs-replay.mjs`, the replay fixture, the admin pages)
3. **CI** — the PR's own checks green on its head commit
4. **guards** — `verify:think-bank`, `legal-guards.mjs`, `check-secrets.sh` re-run
   against the *merged* tree, since the PR's CI only covered its head commit

The sweep also resolves the collisions the routines always produce. The
rotation-state JSONs (`perf-state`, `hygiene-state`, `distill-state`) merge by
cycle: the newer `cycle_start` owns `visited`, receipts union newest-first, and an
archived cycle's empty `clean_log` is a deliberate reset, not an absence. The
markdown logs (agent memory, `self-grades.md`, `operator-profile.md`,
`.claude/reports/`) get a three-way merge at `##`/`###` chunk granularity — **never
a line union**: log entries routinely share a body line, so git aligns it as common
context outside the conflict hunk and any hunk-level patch severs that body onto
the wrong entry. Any other conflict parks the PR. The decision table is tested by
`scripts/test-merge-routine-prs.mjs`, which runs in CI as the `automerge-resolver`
job — **run it after any change to the resolver**; a regression there silently
rewinds a routine's rotation state.

Accepted trade-off: a routine PR can reach `main` without a human reading its
diff. The sensitive surface is what makes that safe, so never widen the allowed
paths to force a merge through.

---

## Deployment

| Layer | How |
|-------|-----|
| Frontend | Push to `main` → GitHub Actions → GitHub Pages automatically |
| Flask backend | Push to `main` → Railway auto-deploys |
| Supabase migrations | `supabase db push` — manual, review before running |
| Edge Functions | `supabase functions deploy <name>` — manual, never auto |

---

## Database Conventions

Migration naming: `YYYYMMDD_description.sql`
Multiple same-day: `YYYYMMDDHHMMSS_description.sql` (e.g. `20260319000001_*`)

- **Never delete or modify existing migration files** — they are the schema history
- To revert: write a new migration that undoes the change
- Every new table needs RLS enabled and at least one policy
- Use `IF NOT EXISTS` clauses for idempotency
- Check `docs/sql/` for reference scripts and grant patterns

---

## Copy and Writing Style

- Short declarative sentences. One idea per sentence.
- No em dashes (—). Use a comma or new sentence instead.
- No hedge words: "might", "could potentially", "perhaps"
- No fake testimonials or fabricated social proof
- Signal logs always include some losing trades — authenticity is non-negotiable
- Numbers beat adjectives: "6 tickers" not "multiple tickers"
- Narrative arcs that circle back to their opening for long-form copy
- Never call the signal channels "bots". They are referred to as the "Algo" (the algorithm that generates and confirms signals). This applies to user-facing copy and code comments alike.

---

## Memory System

Three layers — read the relevant ones at session start:

1. **`.claude/MEMORY.md`** (manual, gitignored) — north star, current focus, goals, key decisions, open questions. Update when priorities shift, a meaningful decision is made, or a milestone lands. Durable signal only.
2. **Auto-memory** (`~/.claude/projects/<this-project>/memory/`) — enabled via `autoMemoryEnabled: true` in `.claude/settings.local.json`. Captures session context automatically. No manual maintenance.
3. **Agent memory** (`.claude/agents/memory/<agent-name>.md`) — protocol for **every** agent. Each subagent keeps an append-only log of the session and a quick summary of the request it handled. One file per agent, committed to the repo. Spec and template live in `.claude/agents/memory/README.md`. Every agent definition in `.claude/agents/` carries a `## Memory Log — Protocol` section enforcing this.

When ending a session involving a decision, goal change, or notable milestone: update `.claude/MEMORY.md`. Routine implementation work goes in auto-memory only. Each agent logs its own invocation to its agent-memory file.

**Cross-AI parity (`AGENTS.md`).** Non-Claude-Code AIs (Codex) read `AGENTS.md` at the repo root, not this file. `AGENTS.md` points them back to this file as the shared source of truth, then defines the flywheel they must run **by hand** because they have no SessionStart/SubagentStop hooks: scan the think-bank context card, self-grade, and feed the shared think bank every response. Their grades live in their own log (`.claude/codex/codex-self-grades.md`), never in `.claude/self-grades.md` or `.claude/agents/memory/`. The **think bank is the one shared brain** — every AI writes nodes to it (Codex tags `source: "codex-self-grade"`). If you change the self-grade/think-bank protocol here, mirror it in `AGENTS.md` so the surfaces stay indistinguishable.

### The Memory Flywheel (enforced, not just documented)

The point of memory is compounding: each run needs less context and makes better calls than the last because it stands on distilled prior runs. Four mechanisms close that loop (1–3 wired in `.claude/settings.json`, 4 a weekly scheduled session):

1. **Digest in (SessionStart).** `.claude/hooks/session-start-context.sh` injects the front-door rule plus a digest of every agent's curated `## Operating Lessons` at session start. The session boots already knowing what was learned, so it does not re-derive it.
2. **Distillation enforced (SubagentStop).** `.claude/hooks/subagent-memory-check.sh` blocks a role-agent from resting until it has touched its memory file (Log entry + self-grade + any durable lesson promoted to Operating Lessons). Agents with no memory file (read-only search/utility agents) are never gated.
3. **Outcome learning (controller).** `agent_system/controller/outcomes.py` records what happened after a routed branch shipped (PR merged clean vs reverted / CI red / rejected). `queue_router` brakes a normally-auto agent+action back to human approval once it shows a real failure pattern, and surfaces a `trust` score. This bends the autonomy curve with evidence. Hard carve-outs stay policy: trust only brakes, it never bypasses a gate.
4. **Consolidation (weekly `/distill-lessons`, Sun 00:30).** Raw grade logs are write-only memory. Once a week a scheduled session reads every grade log (main, Grok, Codex, agents), tallies repeated point-losses, sharpens/merges/promotes/demotes think-bank nodes, enforces the tier-1 cap (max 15 — attention is the scarce resource), trims each agent's Operating Lessons to ≤12 bullets, and rebuilds the card. When a lesson was cited but still violated, the fix is a rail (script/hook/template), not a rewording. State: `.claude/distill-state.json`.

The compounding target: as Operating Lessons sharpen and trust accrues, more work resolves correctly on the isolated-branch lane without human intervention, while the genuinely sensitive surface stays gated by design.

### Self-Grading Protocol (every response, every agent)

After every response, grade your own work before moving on. The target is **10/10 (A+)**; anything less means name the gap out loud. The goal is compounding: each run is more critical and more efficient than the last because it stands on what was already learned.

- **Read first.** At the start of related work, read your memory's `Operating Lessons` (curated heuristics) and skim recent grades, so the same points are never lost twice. Agents read `.claude/agents/memory/<agent-name>.md`; the main assistant reads `.claude/self-grades.md`.
- **Read-receipt.** State in one line which prior lessons you are applying this run. If you can cite none, that is itself a signal you have not learned yet.
- **Score 1–10 across four axes:** did it fully solve the ask, fit BCS conventions, avoid the AI-premium tells (glow/gradient-on-data/flash), and was it **efficient** (best work in the fewest moves, no wasted calls or rework). Be genuinely critical of your own decisions; this is the job, not a formality.
- **If below 10,** write one line on what cost the points and the concrete fix that would have earned them.
- **Persist and distill.** Agents append a `Log` entry (with `Self-grade:`) to their memory file; the main assistant logs to `.claude/self-grades.md`. If the run produced a durable, reusable insight, promote it into `Operating Lessons` so memory compounds instead of piling up. See `.claude/agents/memory/README.md` for the two-part model and the closed loop.
- **Feed the think bank — every self-grade, every time.** This is mandatory and not a judgment call: every self-grade becomes a node in the knowledge-web think bank (`.claude/think-bank.json`, `source: "self-grade"` or `"agent-lesson"`), categorized and linked to related thoughts, then `bash .claude/hooks/think-bank.sh build`. Do it automatically on every graded response; never ask whether to bank it. If a grade restates an existing lesson, sharpen that node and bump its `updated` date instead of adding a duplicate. The think bank is the cross-cutting graph view the SessionStart hook injects every session; the per-agent `Operating Lessons` and `.claude/self-grades.md` stay the per-source logs. See the `/think` skill (`.claude/commands/think.md`).
  - **Write nodes to the JSONL. Never hand-edit `.claude/think-bank.json`.** The versioned source of truth is the three append-only files `.claude/think-bank.nodes.jsonl`, `.claude/think-bank.edges.jsonl`, and `.claude/think-bank.categories.jsonl` — one object per line, carrying a `merge=union` gitattribute so concurrent appends from parallel branches all survive a merge. To bank a node, append a line to the relevant file, then run `bash .claude/hooks/think-bank.sh build`.
  - **`.claude/think-bank.json` is a generated artifact and is gitignored**, alongside the three rendered viewers (`.claude/think-bank.html`, `.claude/think-bank-3d.html`, root `think-bank.html`) and `.claude/think-bank-context.md`. Never `git add -f` any of them. `think-bank-assemble.mjs` rebuilds the JSON from the JSONL at the start of every `card` / `build` / `push`, so **a direct edit to the JSON is silently erased on the next build with no error** — the node count changes but nothing tells you which node was dropped. A monolithic JSON was the original design; it merged badly line-by-line on every parallel push and broke the deploy, which is why it moved to JSONL.
  - **Verify after banking.** `build` prints a node count, not a diff. After appending, re-read `.claude/think-bank.json` and assert your node `id` is actually present before claiming it was saved. The local viewers are dev-only; the deployed `/think-bank` page is built fresh from the JSONL in `deploy.yml`.

---

## Risk Replay Engine

`assets/js/bcs-replay.mjs` is a pure ES module (no DOM, no fetch). It runs unchanged in the browser and in Node. Do not add side effects.

**Exports:**
- `DEFAULT_ASSUMPTIONS` — frozen config object (account size, risk %, exposure caps, outcome ranges)
- `normalizeSignals(rows)` — maps raw `bcs_signals` rows to the replay data contract, drops rows with null/zero premium or missing timestamps
- `runReplay(trades, assumptions)` — chronological, contract-aware portfolio replay; returns `{rows, summary, equitySeries, stressSeries, oneContract}`

**Data contract shape** (input to `runReplay`):
```
{ entry_at, closed_at, ticker, contract_type, premium, exit_reason, tp1_hit, tp2_hit }
```

**Exit models (`assumptions.exitMode`):** `'actual'` (default, the locked workbook
behavior — never change its math), `'tp1'` (full exit at TP1), `'tp2'` (hold full for
TP2, strict), `'scaled'` (50% TP1 / 25% TP2 / 25% TP3, strict on the runner). Every
non-`actual` mode is a **hypothetical illustration**, not a measured fill — keep it
fenced wherever it is shown. Losers (no target reached) always keep their actual loss
bucket; the engine never invents losing trades.

**Resolved-data window — do NOT hardcode dates.** Closed-signal data only exists from
**~March 2026** onward (the closing logic did not exist before then); earlier `bcs_signals`
rows are on record but lack closing data and are filtered out by `normalizeSignals`. Any
date label on the simulator (axis "Start" label, receipt range) must be **derived from the
actual resolved data** at runtime, never written as a literal like "Nov 2025".

**Two return models on this site — never merge them:**
1. `track-record.html` headline stats: historical delta-estimate of contract P&L from underlying price moves (`bcs_signals_marketing_stats`). Measured from market data.
2. Risk Simulator (`#risk-simulator` section on `track-record.html`): modeled-outcome replay that buckets each trade and applies stated return ranges. It is "modeled outcome", not a measured fill.

**Self-update rule:** if you change the engine math, run `node scripts/test-replay.mjs` and confirm 54/54 pass before committing. Never edit the reference targets in the test file to match the code — if the test fails, the engine is wrong.

**Page wiring:** `track-record.html` has a single Supabase fetch for closed signals. The result is passed to both `renderTable()` and `setSimulatorData()` in the same `init()` block. The simulator never issues a second query.

---

## Rules That Must Never Be Broken

1. Never commit real API keys — use `%%PLACEHOLDER%%` tokens only
2. Never add fake testimonials, fake reviews, or fabricated social proof
3. Never remove auth guards from member or admin pages
4. Never modify existing migration files — always write a new one
5. Never introduce a new CSS framework or external JS library without explicit instruction
6. Never hardcode nav or footer HTML — use the JS components
7. Never run a database migration automatically — always flag for manual review
8. Never use `overflow: hidden` — use `overflow-x: clip` to avoid breaking position:sticky
9. Never gate admin logic on one auth path alone — always enforce the dual check
10. Never write copy that makes guarantees about trading returns
11. Never deploy Edge Functions automatically — manual `supabase functions deploy` only
12. Never refer to the signal channels as "bots" — always "Algo"
13. Never skip the weekly `legal-reviewer` batch over the week's PRs. Legal review is a weekly cadence, not a per-PR gate — PRs may open and merge without a pre-merge legal review (see PR Gate — Legal Review)
14. Before diagnosing any issue or starting any task, scan the think-bank trigger index (`.claude/think-bank-context.md`, section `◆ SCAN BEFORE STARTING`) against the task description or symptom keywords. State which clusters match before the first tool call. If a cluster matches, apply the inline insight — do not re-derive a solution we have already learned.
15. **Client service need first.** Before any upgrade (UI, feature, copy, tool, page), form a concrete mental image of the potential client and name the single service need the change serves. Who is this for, and what decision or outcome does it improve for them in under a minute of attention? If you cannot answer both, do not ship. Engineer jargon, research dumps, and decoration without a service need are failures. See think-bank node `client-service-need-first`.

---

## PR Gate — Legal Review

Legal review runs **once a week as a batch**, not as a per-PR gate. PRs open and merge on their normal flow without waiting on `legal-reviewer`.

- **Cadence:** once per week, run `legal-reviewer` (or `/legal-review`) over **every** pull request from the past 7 days (opened or merged). It reviews the combined change set for legal liability (return guarantees, financial-advice framing, modeled-vs-measured fencing, fabricated proof, substantiation, options-risk disclosure, IP/trademark, privacy/PII, contract consistency, marketing compliance), fixes CRITICAL and HIGH issues it finds, and writes a report to `.claude/reports/legal-YYYY-MM-DD-weekly.md`.
- **No pre-merge gate.** Opening a PR no longer requires a legal review first. The accepted trade-off: the review is post-merge, so a legal issue can be live for up to a week before the batch catches it. Owner-accepted 2026-06-19.
- **Findings:** any CRITICAL or HIGH the weekly batch surfaces is fixed on the spot (or escalated to the owner when it needs a judgment call) and shipped as a follow-up PR.
- **Scheduling:** a **Claude Code scheduled session** runs `/legal-review` once a week (the same mechanism as the daily `bcs-code-hygiene` scan). The schedule lives in Claude Code's scheduled sessions, not an in-repo cron or GitHub Action. The session just invokes the command; the command does the rest.
- The agent self-grades and keeps a running memory (`.claude/agents/memory/legal-reviewer.md`) so it sharpens each run. It reduces risk; it does not replace a licensed attorney.

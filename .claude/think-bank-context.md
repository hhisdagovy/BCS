━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BCS CONTEXT CARD  2026-06-24  |  101 nodes / 147 edges
Full graph: .claude/think-bank.json  |  Visual: .claude/think-bank.html
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

◆ WHAT BCS IS
See CLAUDE.md.

◆ ALWAYS-ON  (tier 1 — hold for every response)
  • No unnecessary icons: The user dislikes decorative icons.
  • Default to smaller text: I have a standing tendency to size text larger than needed — reverse that bias and pick the …
  • Density is a feature: Empty or under-used space reads as unfinished, not premium.
  • Verify it renders, do not assume: The recurring point-loss is calling work done without seeing it render.
  • Bank every self-grade, always: Every self-grade goes into the think bank as a node, every time, automatically.
  • A self-grade must be saved, not spoken: A self-grade only counts when written to its store in the same turn it is given: .claude/sel…
  • Reach for the bold concept on the first pass: Hamza wants the bold, complete, on-brand solution on the FIRST pass.
  • You will check the render — never claim done unseen: Hamza inspects the actual rendered/real result and will catch 'sound by construction'.
  • You propose the simpler root fix when I layer band-aids: When I stack band-aids (sticky over aspect-ratio over a max-height hack), Hamza proposes the…
  • Fix the firing mechanism, not the resting state: When something appears 'every time X happens', find the code that runs on X and gate THAT, r…
  • Clarify the full scope of a visual complaint before fixing a slice: When a user complains about a visual/animation, confirm WHERE and WHEN they want it changed …
  • Inspect the data model before writing a query against it: Before writing a count/filter against an unfamiliar table, check the column semantics first …

◆ WHAT EXISTS  (feature inventory)
  • PUBLIC pages (15): about, book-demo, cancellation, contact, dd, disclaimer, faq, index, legal, pricing, privacy, refund, roadmap, terms, track-record
  • AUTH pages: login, reset-password, welcome-setup
  • MEMBER pages (auth + paid): account, dashboard, signal-history, trade-planner, trading-journal, upgrade
  • ADMIN pages (dual staff check): admin
  • SIGNAL pages (6): pages/signals/ — aapl-signal, amzn-signal, meta-signal, nvda-signal, spy-signal, tsla-signal
  • GUIDE pages (17): pages/guides/ — aapl-options-volume, aapl-orderly-pullbacks, aapl-product-cycles, amzn-aws-news, amzn-prime-day, amzn-support-resistance, meta-ad-revenue-growth, meta-earnings-trading, meta-regulatory-news, nvda-ai-sector-news, nvda-earnings-history, nvda-parabolic-moves, spy-economic-data, spy-support-resistance, spy-vix, tsla-delivery-production, tsla-trend-following
  • STAFF tools: crm/index.html (CRM), agents/index.html (Agents Command Center, staff-gated)
  • EDGE FUNCTIONS (13): admin-create-employee, admin-create-member, admin-delete-member, crm-save-mailbox, crm-save-profile-preferences, crm-send-email, crm-sync-email, hygiene-notify, member-onboarding, morning-brief-notify, operator-model, platform-snapshot, stripe-checkout-fulfillment
  • KEY JS: nav-component.js (every page nav), footer-component.js, supabase-auth-check.js, supabase-member-access.js, supabase-browser.js (single Supabase client), bcs-replay.mjs (risk replay engine), config.js (%%PLACEHOLDER%% tokens only)
  • BACKEND: backend/main_flask.py (Railway/Python Flask), 28 Supabase migrations
  • AGENT SYSTEM: agent_system/scanner/ (producer), agent_system/controller/ (router), .claude/agents/ (Claude Code subagent defs)

◆ LOOK UP WHEN RELEVANT  (tier-2 node IDs → read from think-bank.json for full detail)
  [dates] → dont-hardcode-derived-data
  [track-record] → modeled-disclaimer-outside-the-skin, performance-numbers-must-be-fenced, modeled-replay-is-substantiated, bcs-replay-engine, track-record-two-models
  [guide] → guide-pages-auth-loads-late, seo-guide-page-strategy
  [backend] → backend-secrets-fail-open
  [auth] → client-gating-hides-ui-not-source
  [signal] → six-ticker-depth, signal-pages-as-landing-pages, signal-pages-six-structure
  [telegram] → telegram-signal-delivery
  [member] → member-retention-value-stack
  [agent] → software-factory-goal
  [due-diligence] → due-diligence-trust-builder
  [stripe] → stripe-payment-stack
  [agents] → agents-command-center-goal
  [supabase] → supabase-single-client, supabase-auth-cutover
  [edge-function] → edge-functions-never-auto
  [migration] → migrations-append-only
  [css] → overflow-x-clip-rule
  [dashboard] → member-portal-features
  [crm] → crm-internal
  [nav] → nav-footer-injection
  [hygiene] → hygiene-scan-pipeline
  [legal] → weekly-ops-cadence
  [testimonial] → authenticity-refactor
  [admin] → dual-admin-check
  [perf] → perf-routine-staged-sweep
  [pricing] → iris-cls-root-cause
  [operator] → operator-prompt-style, operator-enforces-protocol, operator-text-sizing-nuance, operator-anticipation-axis
  [inline style] → mcp-edge-function-imports
  [json] → json-structural-break-repair
  [hook] → chore-memory-hook-exemption
  [worktree] → hook-worktree-project-dir
  [deploy] → deploy-resilient-to-bad-memory-json
  [ttfb spike] → github-pages-cdn-cold-cache-ttfb
  (search think-bank.json by .id for any node listed above)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

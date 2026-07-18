━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BCS CONTEXT CARD  2026-07-18  |  246 nodes / 421 edges
Full graph: .claude/think-bank.json  |  Visual: .claude/think-bank.html
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

◆ WHAT BCS IS
See CLAUDE.md.

◆ ALWAYS-ON  (tier 1 — hold for every response)
  • No Unnecessary Icons: The user dislikes decorative icons.
  • Default to Smaller Text: I have a standing tendency to size text larger than needed — reverse that bias and pick t…
  • Density Is A Feature: Empty or under-used space reads as unfinished, not premium.
  • Verify in A Real Browser: Never claim done unseen; verify with the cheapest real signal before reporting.
  • Persist Self Grades: A self-grade counts only when persisted in the same turn as the work: an entry in your su…
  • Operator Reach on First Pass: Hamza wants the bold, complete, on-brand solution on the FIRST pass.
  • Operator Prefers Simplest Root Fix: When I stack band-aids (sticky over aspect-ratio over a max-height hack), Hamza proposes …
  • Operator Thinks in Systems: Hamza invests in compounding systems and automation: the think bank, the memory flywheel,…
  • Fix The Mechanism Not The Symptom: When something appears 'every time X happens', find the code that runs on X and gate THAT…
  • Inspect Data Before Querying: Read the actual thing before writing against it — schema, code path, object shape, existi…
  • Scan Triggers Before First Tool: Before making any tool call — and especially when an issue, bug, or unexpected behavior i…
  • Operator Net Positive Gate: Do not be a yes-man.
  • Weak Model Strong Rails: Design every routine for the weakest model that will run it.
  • First Principles First: Before any action, drop to first principles: what is actually true here, what is the real…
  • Client Service Need First: Before any BCS upgrade (UI, feature, copy, tool), form a concrete mental image of the pot…

◆ MEMORY HEALTH  (derived from the current graph build)
  • 100% in the main web · 0 unlinked · 0 unresolved links · 12 retired links · 4 archived thoughts · tier 1: 15/15

◆ SCAN BEFORE STARTING  (match task keywords → apply insight before first tool call)
  For features: match the task description. For issues/bugs: match the symptom keywords
  (error text, broken component, affected area). State which clusters apply, then proceed.
  [dates / data / labels] → Labels that come from data (dates, ranges, counts) must be derived at runtime, ne… (dont-hardcode-derived-data)
  [track-record / simulator / legal] → A stylized or skinned disclaimer is not an adequate sole legal fence. (modeled-disclaimer-outside-the-skin; +5: performance-numbers-must-be-fenced, modeled-replay-is-substantiated, bcs-replay-engine, track-record-two-models, bs-chronology-closed-at-guard)
  [guide / auth / member] → Member-gated guide pages place the auth check at the end of body; type=module def… (guide-pages-auth-loads-late; +1: seo-guide-page-strategy)
  [backend / flask / admin] → In main_flask.py, FLASK_SECRET_KEY, ADMIN_PASSWORD, and TELEGRAM_WEBHOOK_SECRET d… (backend-secrets-fail-open)
  [auth / gating / staff] → Client-side auth gating hides the rendered UI, not the page source. (client-gating-hides-ui-not-source)
  [signal / ticker / googl] → BCS covers AAPL, AMZN, META, NVDA, SPY, TSLA — large-cap, high-liquidity names wi… (six-ticker-depth; +2: signal-pages-as-landing-pages, signal-pages-six-structure)
  [telegram / signal / algo] → The Algo fires signals via Telegram. (telegram-signal-delivery)
  [member / retention / tools] → Members stay for the signals, but they stay longer because of the tools: trade pl… (member-retention-value-stack)
  [agent / automation / factory] → The agent system, /commands (/ship /quick /hygiene /legal-review /new-signal /new… (software-factory-goal)
  [due-diligence / dd / trust] → A high-intent trust page should lead with verifiable facts, distinguish public ev… (due-diligence-trust-builder)
  [stripe / payment / checkout] → Payments flow through Stripe checkout → stripe-checkout-fulfillment Edge Function… (stripe-payment-stack)
  [agents / ops / command-center] → The Agents Command Center (/agents/) is the staff-facing control plane for the fu… (agents-command-center-goal)
  [supabase / auth / client] → There is exactly one Supabase browser client instance, in /src/lib/supabase-brows… (supabase-single-client; +1: supabase-auth-cutover)
  [edge-function / deploy / stripe] → Supabase Edge Functions (supabase/functions/) are never auto-deployed. (edge-functions-never-auto)
  [migration / supabase / database] → Files in supabase/migrations/ are the schema history. (migrations-append-only)
  [css / overflow / sticky] → overflow:hidden creates a new containing block that breaks position:sticky in all… (overflow-x-clip-rule)
  [dashboard / journal / planner] → The member portal has five pages, each auth + membership gated: (1) dashboard.htm… (member-portal-features)
  [crm / email / staff] → The CRM (crm/index.html, crm/scripts/app.js, crm/styles.css) is internal-only, st… (crm-internal; +3: crm-factory-orphan-deps, crm-shell-before-bootstrap, crm-panel-explicit-deps)
  [nav / footer / navigation] → Nav and footer are JavaScript components injected at runtime. (nav-footer-injection; +1: hover-bridge-pseudo-doesnt-catch-hits)
  [hygiene / scan / report] → Code hygiene runs as a monthly sequential scan across sections (root-html → js → … (hygiene-scan-pipeline)
  [legal / hygiene / schedule] → Four recurring ops run weekly as scheduled Claude Code sessions: (1) /hygiene [ne… (weekly-ops-cadence)
  [testimonial / social-proof / signal-log] → BCS originally had fabricated testimonials and cherry-picked social proof. (authenticity-refactor)
  [admin / auth / staff] → Admin/staff access grants if EITHER condition is true: (1) user exists in bcs_sit… (dual-admin-check)
  [perf / performance / lighthouse] → A daily 'optimize the whole site' routine must be a staged sweep, not a per-run l… (perf-routine-staged-sweep)
  [pricing / CLS / iris] → The #bcs-pt-iris overlay used transform:scale(50)→scale(0) for the enter animatio… (iris-cls-root-cause)
  [operator / prompt / scope] → Hamza's prompts are short, ambitious, and open-ended ('run in a loop until 10/10'… (operator-prompt-style; +3: operator-enforces-protocol, operator-text-sizing-nuance, operator-anticipation-axis)
  [inline style / cssText / nav-component] → Supabase MCP deploy_edge_function tool does not resolve relative imports (e.g., .… (mcp-edge-function-imports)
  [json / SyntaxError / JSON.parse] → When a JSON SyntaxError involves a missing closing bracket or brace (not just a m… (json-structural-break-repair)
  [hook / self-grade gate / chore(memory)] → The SubagentStop hook fires on every commit touching production files. (chore-memory-hook-exemption)
  [deploy / JSON.parse / build step] → A single malformed .claude/think-bank.json crashed think-bank-render.mjs (unguard… (deploy-resilient-to-bad-memory-json; +1: pages-rerun-duplicate-artifacts)
  [ttfb spike / lighthouse variance / perf score drop] → Lighthouse runs on GitHub Pages pages show wide TTFB variance between run 1 (cold… (github-pages-cdn-cold-cache-ttfb)
  [perf report / HAR / pingdom] → When a speed report (HAR / Pingdom / Lighthouse) lands, do NOT propose fixes off … (perf-report-triage)
  [overflow / hidden / css scan] → CLAUDE.md rule 8 prohibits overflow:hidden (the shorthand). (overflow-single-axis-scan; +1: hygiene-cycle2-complete-overflow-chart)
  [briefing_type / post-market / conditional branch] → A handler branch gated on today_row (or any prerequisite DB state) is invisible t… (conditional-branch-prerequisite-test)
  [find prune / path prune / worktree] → When using `find <dir> -path '*/.claude/*' -prune` to exclude the .claude config … (hook-worktree-path-prune-bug)
  [password reset / PKCE / exchangeCodeForSession] → With detectSessionInUrl:true (Supabase default), the SDK auto-exchanges the PKCE … (pkce-double-exchange-race; +1: recovery-pkce-landing-redirect)
  [perf cycle / state file / perf-state.json] → Before a staged performance or hygiene sweep, read the committed state from the b… (perf-state-check-head-vs-disk)
  [dashboard-v2 / bottom nav / floating nav] → dashboard-v2 bottom tabs looked like they floated over content because CSS used p… (v2-nav-in-flow-not-fixed-overlay)
  [market intelligence map / v2-map / command view] → The v2 command map used absolute % positioning and ::before rotated bars for conn… (v2-map-grid-svg-spokes)
  [border / panel / card border] → A 1px gold border plus a thick gold top stripe on a dark panel reads as generic A… (no-gold-outline-panel-borders; +1: play-cards-spine-not-stripe)
  [lazy / loading forever / DOMContentLoaded] → Modules injected by lazy-widget-loader.js (defer/dynamic script append) load afte… (lazy-script-missed-domcontentloaded)
  [carousel / loading / SPY] → signal-channels carousel auto-selects SPY and reparents the detail panel into .sc… (carousel-dom-scope-moves)
  [briefing / paragraph / sentence] → briefing.html renderSegment used a naive sentence regex that treated the period i… (briefing-decimal-sentence-split; +1: briefing-holiday-header-detection)
  [favicon / shield / tab icon] → BCS Favicon Shield PNG is a thin white outline on black with ~64% dead canvas mar… (favicon-shield-tab-bold-pipeline; +1: favicon-opaque-png-brightness-mask)
  [ico / favicon / pillow] → Pillow IcoImagePlugin._save skips any size larger than im.size of the primary ima… (pillow-ico-largest-first)
  [economic dashboard / CPI loading / BLS] → econ-engine fetchAll returned partial results when BLS failed (invalid browser BL… (econ-partial-cache-invalid-bls-key)
  [codex / AGENTS.md / session start] → For Codex sessions in BCS, when the trigger scan itself requires reading .claude/… (codex-first-tool-context-loading)
  [casual / greeting / how are you] → Even a casual conversational turn in BCS still needs the lightest valid route, no… (codex-casual-turns-still-route)
  [simulator / equity curve / chart clip] → index.html Risk Simulator SVG maps data to a plot box, not the full viewBox. (sim-chart-plot-insets)
  [distill / lessons / self-grades] → Raw grade logs are write-only memory; lessons compound only when periodically con… (weekly-lesson-distillation)
  [orphan edge / think bank edge / node id] → When adding think-bank edges, copy the target id from think-bank.nodes.jsonl — ne… (edge-ids-from-jsonl-not-display-names)
  [retry / not ready / polygon] → The post-market briefing script exited 2 ('bar not rolled, retry in a few minutes… (retry-loops-mask-entitlement-errors)
  [edge function / migration / deploy drift] → When BCS rules forbid the agent from running the dangerous action, such as `supab… (human-gated-ops-need-ci-drift-contracts)
  [grok / self-grade / bank] → Demoted to tier-2 2026-07-12 (narrow to Grok's own grade/bank enforcement, not a … (grok-memory-git-gates)
  [memory-flywheel / merge commit / deployment skipped] → Treat production changes as memory debt across the introduced commit range. (range-gates-not-head-commits)
  [mobile / nav / footer] → A fixed mobile overlay inside a transformed ancestor can stop behaving like a vie… (fixed-overlays-need-viewport-containing-block; +1: mobile-split-labels-have-two-surfaces)
  [roadmap / q3 / goals] → For BCS roadmap work, do not treat a public status card as the deliverable. (roadmap-receipts-require-product-proof)
  [scheduled task / automated pipeline / git checkout -b] → Recurred a 7th+8th time in the 2026-07-08→11 window despite last week's distillat… (shared-working-tree-collisions-need-isolation)
  [earnings / catalyst / calendar] → The Earnings tool exists so a busy BCS member can answer in under a minute: when … (earnings-desk-not-research-page; +2: earnings-desk-scan-then-expand, earnings-hybrid-hero-blotter-cards)
  [AIish / hero / design] → For member decision tools, avoid AI-template patterns: radial gold glow heroes, g… (member-tool-not-saas-landing)
  [pages artifact / static hosting / rsync] → Build static-hosting artifacts from an explicit public file set. (static-hosting-artifacts-use-allowlists)
  [proof data / fallback trades / live metric] → When live proof data is empty or unavailable, render an explicit unavailable stat… (proof-surfaces-fail-empty-not-fake)
  [readiness scan / production score / false positive] → A readiness score is trustworthy only when generic heuristics are calibrated agai… (readiness-scanners-need-domain-invariants)
  [git checkout -b / shared working directory / commit race] → When two Claude Code sessions share the same non-worktree repo checkout, a `git c… (shared-repo-commit-race-not-worktree)
  [legal review weekly batch / fallback trade data / known_floor] → When a week's diff REMOVES a liability (fake fallback trade data, a hardcoded flo… (legal-guard-fence-removal-vs-addition)
  [distill-lessons / tier-1 cap / tier1_count] → The 2026-07-07 distillation report asserted tier-1 was held at 15, but a fresh de… (distill-command-should-verify-its-own-invariants)
  [svg arrowhead / marker-end / stroke width data] → SVG marker-end defaults to markerUnits=strokeWidth, so when stroke width encodes … (svg-marker-userspace-for-data-strokes)
  [local nav / sticky index / transparent navigation] → global.css styles the bare nav element as the fixed site header. (global-nav-selector-collides-with-local-nav)
  [page feels static / scroll animation / reveal] → On long evidence and trust pages, intersection motion must never set unseen conte… (scroll-motion-must-degrade-visible)
  [dropdown blends / menu background / box around options] → A dropdown over a complex page must own a solid neutral surface, but that surface… (floating-menus-need-owned-surfaces)
  [knowledge graph / think bank / 3D graph] → A useful knowledge graph separates three operator jobs. (graph-needs-map-ledger-health)
  [stale think bank link / retire node / append-only correction] → An append-only knowledge store still needs a first-class way to correct history. (append-only-memory-needs-retirement-events)
  [why we exited / exit reason / signal story] → Member-facing signal reasoning has two composers with different trust models. (signal-story-two-composers)
  [black screenshot / pane timeout / state changed between calls] → When verifying stateful UI through a remote browser pane, run the whole interacti… (atomic-js-verification-in-flaky-panes)
  [LAN preview / blank member page / local preview] → HTTP 200 only proves that a member page file was served. (lan-member-preview-needs-render-proof)
  [mobile card collision / ticker overlap / three-part header] → In a compact three-part header such as ticker, counters, and total, equal 1fr edg… (compact-three-part-header-intrinsic-edges)
  [chrome not found / lighthouse chrome-launcher error / no chrome binary] → When no system chrome/chromium/google-chrome binary is on PATH but a cached Playw… (perf-cli-chrome-path-env)
  [avatar menu / member dropdown / account nav] → Member name, plan, connected-channel identity, settings, workspace switchers, and… (member-identity-one-surface)
  [memory flywheel / memory check / grade without node] → A CI memory gate is too late if local rails cover only one AI or only direct push… (memory-rails-all-branches)
  [overflow: hidden / assets/css/pages / page split css scan] → When a page migrates from inline styles to a split assets/css/pages/<page>.css fi… (css-page-split-overflow-drift)
  [perf-state.json / KeyError visited / JSONDecodeError] → perf-state.json on main was invalid JSON (missing comma between two clean_log arr… (perf-state-json-merge-corruption)
  [single fed funds number / stale rate date / target range midpoint] → When a service returns a policy target range and the interface needs one number, … (display-current-rate-not-range-start)
  [old website code / stale localhost / browser shows old changes] → A long-running local preview that serves changing HTML, CSS, or JavaScript should… (preview-cache-must-not-mask-code)
  [mobile row alignment / ticker columns / status columns] → Repeated mobile rows only align when every row uses the same explicit column trac… (mobile-rows-need-shared-explicit-tracks)
  [move admin into avatar / admin member menu / duplicate admin nav] → When an avatar disclosure is the canonical identity surface, role-specific destin… (admin-tools-belong-with-member-identity)
  [duplicate loading / empty skeleton background / loading activity] → When adjacent panels load the same dataset, show one explicit loading message and… (one-owner-for-loading-feedback)
  [filter overlap / collapsed popover / popover too narrow] → Anchor a compact popover to its icon only when the panel should match that icon's… (popover-anchor-must-match-panel-scope)
  [titles same size / inconsistent headings / mobile typography] → A shared heading class can still render inconsistently when contextual selectors … (one-mobile-heading-token)
  [desktop search missing / mobile search stays open / details responsive state] → A details element can retain its open state when the viewport crosses breakpoints… (breakpoint-state-should-not-persist-native-open)
  [create a new pr / pr already open / same head branch] → GitHub treats a pull request head branch as its identity. (new-pr-needs-new-head-branch)
  [generated context conflict / rebase think bank / repeated generated conflict] → When a rebase conflicts only in a generated context file while append-only source… (rebase-generated-context-from-sources)
  [pages artifact failed / undefined category / think bank health] → Validate append-only Think Bank node categories against the staged category sourc… (validate-think-bank-sources-before-ci)
  [next trade blank gap / carousel card moves down / hidden card occupies space] → A carousel that switches visibility among stacked cards must keep every card abso… (carousel-hidden-cards-stay-out-of-flow)
  [small fix / debugging / over-verification] → Start with the narrowest likely root cause, run the cheapest focused test that ca… (conclusive-evidence-is-the-stop-condition)
  [edge function 500 / webhook failed / customer email missing] → supabase functions deploy bundles with esbuild and never runs the TypeScript chec… (edge-function-deploy-skips-type-check)
  [generate design options / mockup images / No site is open in this tab] → For visual design options, build one HTML file carrying the real BCS tokens with … (design-mockups-headless-chrome-render)
  [sector flow not updating / empty feed table / no snapshots] → sector-flow.html reads sector_flow_snapshots/sector_flow_edges from Supabase, but… (sector-flow-producer-on-vps)
  [preview member page / localhost redirects to login / verify gated page UI] → Member-gated pages redirect to login on localhost when the in-app browser has no … (localhost-preview-auth-gated-pages)
  [looks tinted / overlay stuck / clicks not registering] → The HTML hidden attribute is only a UA-stylesheet display:none, so any author rul… (hidden-attr-loses-to-display-rule)

◆ WHAT EXISTS  (feature inventory)
  • PUBLIC pages (21): about, book-demo, briefing, briefings, cancellation, contact, dashboard-v2, dd, disclaimer, earnings-calendar, faq, index, legal, pricing, privacy, refund, roadmap, sector-flow-preview.local, sector-flow, terms, track-record
  • AUTH pages: login, reset-password, welcome-setup
  • MEMBER pages (auth + paid): account, dashboard, signal-history, trade-planner, trading-journal, upgrade
  • ADMIN pages (dual staff check): admin
  • SIGNAL pages (6): pages/signals/ — aapl-signal, amzn-signal, meta-signal, nvda-signal, spy-signal, tsla-signal
  • GUIDE pages (17): pages/guides/ — aapl-options-volume, aapl-orderly-pullbacks, aapl-product-cycles, amzn-aws-news, amzn-prime-day, amzn-support-resistance, meta-ad-revenue-growth, meta-earnings-trading, meta-regulatory-news, nvda-ai-sector-news, nvda-earnings-history, nvda-parabolic-moves, spy-economic-data, spy-support-resistance, spy-vix, tsla-delivery-production, tsla-trend-following
  • STAFF tools: crm/index.html (CRM), agents/index.html (Agents Command Center, staff-gated)
  • EDGE FUNCTIONS (20): admin-create-employee, admin-create-member, admin-delete-member, briefing-desk-send, briefing-desk-unsubscribe, crm-save-mailbox, crm-save-profile-preferences, crm-send-email, crm-sync-email, hygiene-notify, member-onboarding, morning-brief-notify, operator-model, platform-snapshot, send-password-reset, send-test-welcome-email, stripe-checkout-fulfillment, stripe-lifecycle, telegram-bot, tests
  • KEY JS: nav-component.js (every page nav), footer-component.js, supabase-auth-check.js, supabase-member-access.js, supabase-browser.js (single Supabase client), bcs-replay.mjs (risk replay engine), config.js (%%PLACEHOLDER%% tokens only)
  • BACKEND: backend/main_flask.py (Railway/Python Flask), 37 Supabase migrations
  • AGENT SYSTEM: agent_system/scanner/ (producer), agent_system/controller/ (router), .claude/agents/ (Claude Code subagent defs)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BCS CONTEXT CARD  2026-06-24  |  102 nodes / 149 edges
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
  • BCS north star: convert and retain: BCS exists to convert free visitors into paying members and retain them with authentic signa…
  • The BCS member funnel: Visitors enter at public pages (index, signal pages, guide pages, about, FAQ), convert at pr…
  • Authenticity is the competitive moat: BCS shows real losing trades, never fabricated testimonials or social proof.
  • Dark luxury is the entire vibe: Every pixel should feel premium: #080B0F background, gold (#b3a17d / #E2CFB5) accents, restr…
  • It's the Algo, never a bot: 'Bot' implies commodity automation and raises suspicion.
  • Copy style: declarative, numerical, no hedges: BCS copy follows strict rules: short declarative sentences, one idea per sentence, numbers o…
  • Three-tier stack: FE / BE / DB never blur: BCS has three cleanly separated tiers: Frontend (GitHub Pages, static HTML/CSS/JS, no build …
  • No bundler — adding a page means adding an .html file: The frontend has no build step and no bundler (no npm, no webpack, no Vite).
  • %%PLACEHOLDER%% tokens — secrets never touch source: API keys never appear in source files.
  • All mutations on isolated branches, never main: Every file-mutating change runs on an isolated branch named {agent}/{date}/{topic} cut from …
  • Poll-Refreshed Counters Must Animate From Current Value, Not 0: animateStatText (and any stat counter driven by a setInterval poll) must read the currently …
  • Near-Black rgba Values Silently Introduce Blue Tint: rgba values like (5,8,16) or (8,12,22) look black but have a visible blue cast on dark pages…
  • Preview Screenshots Return Black After Reload; Use getComputedStyle Instead: After calling window.location.reload() in preview_eval, preview_screenshot captures before t…
  • undefined: 
  • Reach for the bold concept on the first pass: Hamza wants the bold, complete, on-brand solution on the FIRST pass.
  • You will check the render — never claim done unseen: Hamza inspects the actual rendered/real result and will catch 'sound by construction'.
  • You propose the simpler root fix when I layer band-aids: When I stack band-aids (sticky over aspect-ratio over a max-height hack), Hamza proposes the…
  • Page-transition iris scale() causes CLS — use clip-path instead: The #bcs-pt-iris overlay used transform:scale(50)→scale(0) for the enter animation.
  • Read related JS before hypothesizing an inline-style fix: Before adding a property to an element's inline cssText, read ALL JS files that touch that e…
  • Stop hooks run with CLAUDE_PROJECT_DIR = worktree path, not main repo: When Claude Code runs inside a git worktree, CLAUDE_PROJECT_DIR is the worktree path.
  • Fix the firing mechanism, not the resting state: When something appears 'every time X happens', find the code that runs on X and gate THAT, r…
  • Clarify the full scope of a visual complaint before fixing a slice: When a user complains about a visual/animation, confirm WHERE and WHEN they want it changed …
  • Inspect the data model before writing a query against it: Before writing a count/filter against an unfamiliar table, check the column semantics first …
  • Edge fn auth: SUPABASE_SERVICE_ROLE_KEY now injects sb_secret_*, breaking JWT string-compare: Don't authenticate an internal edge function by string-comparing the bearer to Deno.env SUPA…

◆ WHAT EXISTS  (feature inventory)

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
  [operator] → operator-prompt-style, operator-enforces-protocol, operator-text-sizing-nuance, operator-anticipation-axis
  [inline style] → mcp-edge-function-imports
  [json] → json-structural-break-repair
  [hook] → chore-memory-hook-exemption
  [deploy] → deploy-resilient-to-bad-memory-json
  [ttfb spike] → github-pages-cdn-cold-cache-ttfb
  (search think-bank.json by .id for any node listed above)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# Self-Grades — Codex

Running self-assessment log for **Codex** (and any non-Claude-Code AI that runs under
`AGENTS.md`). After every response, grade 1–10 (target 10/10), name what cost the points,
and the fix. Append-only, newest at the bottom.

This file is Codex's alone. The Claude Code main assistant grades in `.claude/self-grades.md`
and its subagents grade in `.claude/agents/memory/<agent>.md` — never write to those. The
**think bank is shared**: every grade here also becomes a node in `.claude/think-bank.json`
(via the JSONL sources) tagged `"source": "codex-self-grade"`, so one brain holds what all
AIs learn. See the Self-Grading Protocol in `AGENTS.md` and `CLAUDE.md`.

Entry format (mirror the main log so the two are indistinguishable in quality):

```
### YYYY-MM-DD · <short task title>
- Task: <what was asked>
- Self-grade: **N/10**
- Applied prior lessons: <which Operating Lessons / think-bank nodes you used this run>
- What I did: <the substance>
- What cost the points: <the gap, and the concrete fix that would have earned 10>
```

---

## Operating Lessons

- For broad BCS work, ask first: what is the efficient path, who owns each slice best, and what can be delegated in parallel without overlapping write sets. Delegate concrete, disjoint work before doing everything serially.
- Every delegated agent must finish by asking: what one thing would make this more in tune with the BCS ecosystem? If it is within scope and safe, implement it before handing back.
- For major UI work, check modern spacing systems before designing. Use a 4/8px token scale, compact app typography, and verified desktop/mobile spacing instead of guessing by eye.

<!-- Codex appends its first graded entry below this line. -->

### 2026-07-02 · GitHub Pages deploy diagnosis
- Task: Check the PR and GitHub deploy logs and explain why Pages did not deploy.
- Self-grade: **9/10**
- Applied prior lessons: `deploy-resilient-to-bad-memory-json`, `github-pages-cdn-cold-cache-ttfb`, and always verify the real logs before diagnosing.
- What I did: Read the BCS startup context, checked PR #401 status, inspected recent GitHub Actions runs, opened the failed Pages deploy logs, identified the first failure as a Pages deployment queue timeout and the rerun failure as duplicate `github-pages` artifacts in one workflow run.
- What cost the points: I did not trigger a fresh deploy because the ask was diagnostic, not remediation. A 10/10 remediation pass would add workflow hardening so reruns cannot create duplicate Pages artifacts.

### 2026-07-04 · BCS 93 to 100 execution brief
- Task: Execute the attached multi-phase BCS improvement brief, open isolated PRs, and preserve migration and Edge Function deploy gates.
- Self-grade: **9/10**
- Applied prior lessons: `codex-first-tool-context-loading`, `overflow-x-clip-rule`, `backend-secrets-fail-open`, `migrations-append-only`, `edge-functions-never-auto`, `money-path-test-foundation`, `perf-routine-staged-sweep`, and `weekly-lesson-distillation`.
- What I did: Shipped six isolated PRs: overflow CSS hygiene (#427), dashboard-v2 split (#428), Flask modularization (#429), CI/member test depth (#432), perf sweep reports (#433), and ops hardening (#434). Verified the changed surfaces with backend pytest, Deno edge tests, smoke E2E, focused Playwright passes, Lighthouse runs, manifest checks, and diff checks. Did not run migrations, deploy Edge Functions, merge to main, or touch real secrets.
- What cost the points: True 100 is not achieved until the PRs merge, production deploys finish, Hamza runs the migration and Edge deploy gates, and the remote Supabase migration history is reconciled from a linked CLI. A 10 would include post-merge live verification plus a linked Supabase branch comparison.

### 2026-07-04 · Homepage split-pane badge overlap
- Task: Fix the WITHOUT/WITH BLUE CHIP SIGNALS badge covering the Options Signals headline on a 13-inch M1 MacBook Safari viewport.
- Self-grade: **8/10**
- Applied prior lessons: `codex-first-tool-context-loading`, `verify-in-a-real-browser`, `read actual thing before writing`, `default to smaller text`, and `index-inline-css-cls-exception`.
- What I did: Kept the homepage CSS inline, made a one-line hero offset adjustment so the anatomy headline sits below the split-pane badge at laptop viewport heights, and verified the exact CSS target plus the overflow rule statically.
- What cost the points: Browser screenshot verification was blocked because Playwright installed but Chromium download returned 403 from the CDN. A 10/10 pass would include a real 13-inch viewport screenshot proving no overlap in Safari or Chromium.

### 2026-07-04 · Homepage badge overlap root fix follow-up
- Task: Address the unsatisfactory prior homepage badge overlap fix on a new branch and open a new PR.
- Self-grade: **9/10**
- Applied prior lessons: `verify-in-a-real-browser`, `laptop-hero-overlap-needs-browser-proof`, `index-inline-css-cls-exception`, and `fix the firing mechanism, not the resting state`.
- What I did: Created a new isolated branch, replaced the broad hero-stage shift with a root CSS fix that moves desktop pane labels out of the centered headline lane, restored the anatomy stage offset, and verified the label/title rectangles in a real Chrome 1280x800 viewport with a screenshot captured.
- What cost the points: The available browser was Linux Chrome, not Safari on the actual 13-inch M1 device. A 10/10 pass would include Safari verification on the target MacBook.

### 2026-07-04 · Homepage centered pill correction
- Task: Keep the WITHOUT/WITH pill centered, make it thinner, and add top/bottom buffer instead of moving it to the sides.
- Self-grade: **9/10**
- Applied prior lessons: `default to smaller text`, `verify-in-a-real-browser`, `index-inline-css-cls-exception`, and `laptop-hero-overlap-needs-browser-proof`.
- What I did: Restored the centered split-pill pattern, reduced its font size, padding, line-height, and letter spacing, and nudged the hero anatomy stage only enough to create measured top and bottom clearance around the thinner pill. Verified the centered pill geometry in Chrome at 1280x800 with a screenshot.
- What cost the points: Verification used Linux Chrome instead of Safari on the user's actual M1 MacBook. A 10/10 pass would include target-device Safari verification.

### 2026-07-04 · Shared centered homepage pill layer
- Task: Center both WITHOUT/WITH pills above Options Signals and below the nav with cushion, after the clipped-pane positioning still rendered left/right.
- Self-grade: **9/10**
- Applied prior lessons: `verify-in-a-real-browser`, `read actual thing before writing`, `default-to-smaller-text`, and `laptop-hero-overlap-needs-browser-proof`.
- What I did: Moved the desktop pills into a shared `.tape-label-layer` so both labels use the full hero coordinate space, kept the thin pill sizing, split the two labels with label-level clip paths, and verified in Chrome at 1280x800 that both labels share the title center with measured top and bottom cushion.
- What cost the points: I still could not verify on the exact Safari/M1 hardware. A 10/10 pass would include that target-device check.

### 2026-07-05 · Memory flywheel merge-aware verifier
- Task: Investigate why the `memory-flywheel` GitHub Actions job kept failing, fix it, push a branch, and open a PR.
- Self-grade: **9/10**
- Applied prior lessons: `hook/self-grade gate/chore(memory)`, `grok-memory-git-gates`, `worktree-scoped-hooks-not-main`, `fix-the-mechanism-not-the-symptom`, and `edge-ids-from-jsonl-not-display-names`.
- What I did: Reproduced the failed GitHub Actions ranges, used a focused explorer agent, traced the verifier mismatch, changed the CI gate to walk `BASE..HEAD` in commit order, changed `pre-push` to call the same verifier, updated stale hook guidance to point at JSONL sources, and verified the historical failing PR/push ranges now pass while an uncovered production commit still fails.
- What cost the points: The PR's own remote CI has not run yet in this turn. A 10/10 pass would include the opened PR's green `memory-flywheel` check after GitHub runs it.

### 2026-07-07 · Mobile index and Q3 roadmap recovery
- Task: Continue the delegated mobile footer, mobile index header, and Q3 roadmap report work after the session resumed.
- Self-grade: **9/10**
- Applied prior lessons: `css / overflow / sticky`, `overflow-single-axis-scan`, `nav-footer-injection`, `clipped-pane-coordinate-space`, `verify-in-a-real-browser`, `fix-the-mechanism-not-the-symptom`, `member-retention-value-stack`, and `edge-ids-from-jsonl-not-display-names`.
- What I did: Rebuilt the lost uncommitted agent patches in a clean recovery worktree, fixed the mobile nav overlay so it no longer inherits the transformed nav containing block or `100vh + 60px` sizing, removed both mobile With/Without label surfaces on `index.html`, removed the contact page's 80px decorative after-footer scroll, added a briefing loading-state footer fallback, and created the Q3 roadmap implementation report. Verified mobile footer gaps, mobile nav dimensions, and index label computed styles in Chrome.
- What cost the points: The original uncommitted agent patches disappeared when the checkout moved to an unrelated distill branch, so I had to recover the work in a sibling worktree instead of continuing in the original root. A 10/10 pass would checkpoint delegated patches before any context or branch transition can strand them.

### 2026-07-09 · Nav dropdown hover flicker fix
- Task: User reported nav dropdown menus flicker (open, vanish, reappear) on every hover. Find and fix.
- Self-grade: **9/10**
- Applied prior lessons: `nav-footer-injection`, `fix-the-firing-mechanism-not-the-resting-state`, `verify-in-a-real-browser`, `codex-first-tool-context-loading`.
- What I did: Cut branch `codex/2026-07-09/nav-hover-flicker` from origin/main. Probed with Playwright headless against a local serve, instrumented MutationObservers on every `.magnetic-dropdown` to record class + aria churn, and per-event mouse listeners on the trigger / menu / dropdown to capture `relatedTarget` at every mouseenter/leave. Traced the flicker to a 615ms-window where the mouse bounces in and out of the trigger at its bottom edge (the trigger hit-area extends ~3px below its `boundingClientRect`): each bounce sets the 380ms close timer with `relatedTarget=UL.nav-links` (the gap strip shows through the `::before` bridge, which does not catch hit-tests in Chromium), then cancels it a frame later. Eventually the close timer fires mid-hover. Fixed in `isMovingWithinDropdown` by accepting `dropdown.parentElement` when it IS the relatedTarget (the gap strip), not just descendants — moves to other triggers or out of the nav still arm the close. Bumped `nav-dropdown.js?v=11` cache. Verified with 6 Playwright scenarios (hover + still, jitter, slow-down-to-menu, slow-right, leave-nav, descend-to-first-item): bounce case now stays open, leave-nav still closes within ~1.1s. Visual screenshots at rest / open / gap-dwell / menu / left confirm. PR #466 opened on the isolated branch.
- What cost the points: First attempted a CSS-only fix (`pointer-events: auto` on the bridge pseudo) which did not change the hit-test result — `elementFromPoint` in the gap still returned `UL.nav-links`. Wasted ~5 minutes before instrumenting `elementFromPoint` and confirming the pseudo doesn't participate in hit-testing. A 10/10 would have started with `elementFromPoint` along the gap strip to rule out the CSS-only path before touching the JS. Also did not verify on the user's exact M1 Safari — only Linux Chromium via Playwright.
### 2026-07-10 · Public artifact boundary hardening
- Task: Audit the codebase, stop GitHub Pages from publishing internal source, and harden the deploy path without touching live systems.
- Self-grade: **9/10**
- Applied prior lessons: `pages-rerun-duplicate-artifacts`, `human-gated-ops-need-ci-drift-contracts`, `verify with the cheapest real signal`, and `branch isolation`.
- What I did: Replaced repo-wide Pages rsync with an explicit public allowlist, added protected-path and placeholder gates, moved config injection into `_site`, gated automatic deploys on green tests, normalized Railway startup, added dependency readiness, and fixed Font Awesome scanning for generated artifacts and JS class strings.
- What cost the points: Production Pages and Railway remain unchanged until a human merges and deploys the PR. A 10/10 pass requires post-merge 404 checks on protected URLs and a green live readiness check.

### 2026-07-10 · Truthful public proof failure states
- Task: Remove synthetic proof and edited live totals discovered during the full codebase audit.
- Self-grade: **9/10**
- Applied prior lessons: `authenticity-refactor`, `dont-hardcode-derived-data`, `performance-numbers-must-be-fenced`, and `verify-in-a-real-browser`.
- What I did: Removed six curated fallback trades, made proof surfaces fail to an unavailable state, removed the 713 alert floor, replaced stale date claims with a live-total label, and added legal guards that prevent either pattern from returning.
- What cost the points: The failure path and deterministic audits are verified, but the branch cannot prove the live Supabase success path until it runs against production data after merge.

### 2026-07-10 · Readiness scanner truth repair
- Task: Make the Production Ready Agent report the real BCS risks found by the codebase audit instead of generic false positives.
- Self-grade: **9/10**
- Applied prior lessons: `software-factory-goal`, `hygiene-scan-pipeline`, `weak-model-strong-rails`, and `fix the firing mechanism, not the resting state`.
- What I did: Limited scans to real repository inputs, corrected stack, secret, deploy, test, and code-quality heuristics, isolated scheduled outputs, made scanner tests execute in CI, and encoded 10 BCS-specific proof, access, signal, Telegram, mailer, queue, and Pages invariants. The same repository moved from a false 0/100 to a justified blocked report with 15 evidence-backed findings.
- What cost the points: Static invariants cover the highest-confidence audit findings but do not replace live RLS, Edge deployment, Stripe ordering, or authenticated journey verification.

### 2026-07-12 · Per-ticker modeled replay scope
- Task: Let visitors isolate modeled returns to one ticker on the homepage Risk Simulator and Track Record page.
- Self-grade: **9/10**
- Applied prior lessons: `bcs-replay-engine`, `track-record-two-models`, `performance-numbers-must-be-fenced`, `dont-hardcode-derived-data`, `sim-chart-plot-insets`, `index-inline-css-cls-exception`, and `verify-in-a-real-browser`.
- What I did: Added one shared ticker-scope helper before the chronological replay, wired a 7-option single-select control into the homepage receipt, chart, counts, and labels, made the existing Track Record ticker tabs recompute the modeled total, added pressed states, and verified exact All-to-META totals at 1440x900 and 390x844. The replay suite passed 60 checks, the Track Record audit passed 1,883 assertions, and the legal and methodology guards passed.
- What cost the points: Browser verification used the committed 206-trade fixture because this isolated worktree had no usable live Supabase rows. A 10 requires a post-merge production check against the current live dataset in Safari on the target Mac.

### 2026-07-12 · Due diligence evidence brief redesign
- Task: Modernize the canonical Blue Chip Signals due-diligence page because the existing presentation felt outdated.
- Self-grade: **9/10**
- Applied prior lessons: `due-diligence-trust-builder`, `default-to-smaller-text`, `density-is-a-feature`, `no-gold-outline-panel-borders`, `member-tool-not-saas-landing`, `refine-deletes-before-it-polishes`, `track-record-two-models`, and `verify-in-a-real-browser`.
- What I did: Replaced the oversized logo hero and 9-section promotional card stack with a fact-first evidence brief. The new page has 6 indexed chapters, an actual alert artifact, explicit measured-versus-modeled evidence, a status register, a compact founder section with the full story preserved in a native disclosure, consolidated policies, and a plain risk block. Removed glow, shimmer, floating CTA, lift-on-hover cards, decorative icons, and reveal-driven blank states. Verified the canonical and redirect routes, all 14 internal destinations, sticky index offsets, founder disclosure, nav/footer injection, legal guards, console state, and horizontal overflow at 1440x900 and 390x844. Page height fell about 40% at both widths.
- What cost the points: Verification used Chromium rather than Safari on the target Mac, and production rendering still depends on the human merge and deploy. A 10 requires the post-merge Safari check on the live route.

### 2026-07-12 · LAN preview
- Task: Open the current due-diligence preview on the local network.
- Self-grade: **10/10**
- Applied prior lessons: `codex-casual-turns-still-route` and `verify with the cheapest real signal`.
- What I did: Started the project server on all interfaces and exposed the current worktree at the Mac's LAN address.
- What cost the points: Nothing. The server started successfully on the requested interface.

### 2026-07-12 · Opaque due-diligence section index
- Task: Stop the sticky due-diligence section index from blending into page text.
- Self-grade: **9/10**
- Applied prior lessons: `due-diligence-trust-builder`, `css / sticky`, `fix-the-mechanism-not-the-symptom`, and `verify-in-a-real-browser`.
- What I did: Traced the apparent transparency to the local semantic nav inheriting the site-wide fixed `nav` rules. Replaced it with a scoped navigation container, gave the sticky wrapper a solid background, removed backdrop transparency, and verified a 47px opaque sticky bar at the user's 993x908 viewport.
- What cost the points: The first CSS-only opacity patch did not catch the collapsed 2px wrapper. Browser geometry exposed the global selector collision immediately afterward. A 10 would inspect the wrapper height before assuming opacity was the only cause.

### 2026-07-12 · Due diligence motion layer
- Task: Add animation to the modernized due-diligence page without making it distracting or fragile.
- Self-grade: **9/10**
- Applied prior lessons: `due-diligence-trust-builder`, `verify-in-a-real-browser`, `no-gold-outline-panel-borders`, and `never claim done unseen`.
- What I did: Added staggered hero entrance, progressive chapter settling, an index reading-progress line, restrained hover feedback, and alert-image scale motion. Kept pre-intersection content 86% visible, preserved the solid sticky index, and disabled every animation and transition under reduced-motion. Verified the actual computed animation states at 993x908 and 390x844 with no console errors or overflow.
- What cost the points: Verification used Chromium instead of Safari on the target Mac. A 10 requires confirming the same timing and reduced-motion behavior in live Safari after merge.

### 2026-07-12 · GitHub push verification
- Task: Push the current due-diligence branch to GitHub.
- Self-grade: **10/10**
- Applied prior lessons: `verify with the cheapest real signal` and branch isolation.
- What I did: Confirmed the worktree was clean and the local, remote, and draft PR head revisions matched before recording this grade and republishing the branch.
- What cost the points: Nothing. The GitHub branch and draft PR are current.

### 2026-07-12 · Boxed desktop nav dropdowns
- Task: Add a visible box around the Supported Equities dropdown because the uncontained options blended into the page background.
- Self-grade: **9/10**
- Applied prior lessons: `nav-footer-injection`, `no-gold-outline-panel-borders`, `explicit-bg-and-match-the-neighbor`, and `verify-in-a-real-browser`.
- What I did: Gave all 3 desktop dropdown decks a solid near-black surface, neutral 1px border, 12px radius, balanced padding, minimum width, and grounded shadow while preserving the existing magnetic and staggered motion. Verified the selected equities menu at 1150x964, its full open and close cycle, the Company dropdown, mobile navigation, legal guards, and horizontal overflow.
- What cost the points: Verification used Chromium instead of the user's Safari browser. A 10 requires a final Safari hover check after merge.

### 2026-07-12 · Unified nav dropdown surface motion
- Task: Make the dropdown panel grow and retract with its options instead of flashing at full height.
- Self-grade: **10/10**
- Applied prior lessons: `floating-menus-need-owned-surfaces`, `nav-deck-reverse-close`, `nav-footer-injection`, `verify-in-a-real-browser`, and `fix-the-firing-mechanism-not-the-resting-state`.
- What I did: Animated the panel boundary from the nav downward on open and upward on close, matched its duration to each menu's item count, shortened the stagger to 570ms for the 6-ticker menu, preserved reduced-motion behavior, and bumped the shared script cache version. Verified the open and reverse-close frames at 1150x964, the finished visual state, mobile navigation at 390x844, zero horizontal overflow, legal guards, and diff hygiene.
- What cost the points: Nothing material. The known local Supabase placeholder errors remain unrelated to navigation and are expected outside the deployed environment.

### 2026-07-13 · Think Bank knowledge explorer
- Task: Redesign the Think Bank so quick titles, connection direction, retained learning, organization, and system health are understandable while preserving the 3D cluster.
- Self-grade: **10/10**
- Applied prior lessons: `client-service-need-first`, `web-shaped-memory`, `declutter-labels-on-a-canvas`, `no-gold-outline-panel-borders`, and `verify-in-a-real-browser`.
- What I did: Split the page into a 3D Map, searchable Learning ledger, and computed System Health view. Derived compact display titles from stable node IDs without deleting full lessons, normalized category and relationship vocabulary, skipped invalid source edges, surfaced graph coverage and cleanup debt, and made selection reduce the map to a directed one-hop neighborhood with plain-language incoming and outgoing explanations. Brought tier 1 back to its 15-node cap. Verified the local explorer at desktop and mobile widths, search and selection behavior, connection labels, mobile detail sheet, health metrics, deployed security-node stripping, staff gate failure behavior, Pages artifact, syntax, graph integrity, secrets scan, and horizontal overflow.
- What cost the points: Nothing material. The authenticated staff success path requires deployed credentials and remains human-gated, but the unchanged gate, failure state, and protected payload boundary were verified locally.

### 2026-07-13 · Think Bank graph health repair
- Task: Fix the 84% main-web coverage, 32 unlinked thoughts, and 12 stale source links exposed by the redesigned Think Bank.
- Self-grade: **9/10**
- Applied prior lessons: `graph-needs-map-ledger-health`, `edge-ids-from-jsonl-not-display-names`, `weekly-lesson-distillation`, `weak-model-strong-rails`, and `verify-in-a-real-browser`.
- What I did: Audited every disconnected component and stale edge, archived 4 duplicate or contradictory captures, added 30 defensible semantic links, introduced append-only retirement events for nodes and edges, taught the assembler and Supabase sync to honor explicit retirements, added a CI health gate, and verified the active graph at 100% coverage with 0 unlinked thoughts and 0 unresolved links. Confirmed the gate rejects a broken 99% fixture, synced all active records, removed only explicit retired records, read the result back from Supabase, and verified System Health at 1440x900 and 390x844 with no console or overflow errors.
- What cost the points: I initially routed through the generic hygiene and distillation commands before recognizing that the complete repair crossed their documented file boundaries and required the broad orchestrator lane. A 10/10 run would classify that cross-boundary ownership immediately and avoid the route correction plus two minor inspection retries.

### 2026-07-15 · Dashboard Signal Channels refinement
- Task: Move View Guide beside Grid View, remove earnings tags and favorites, improve card title spacing, and move quotes into the former star position only on wide screens.
- Self-grade: **10/10**
- Applied prior lessons: `client-service-need-first`, `compact-over-stacked`, `density-is-a-feature`, and `verify-in-a-real-browser`.
- What I did: Added a selected-ticker-aware header guide action, removed 2 earnings tags and all 6 favorite controls, standardized ticker/name spacing, and added a 1201px quote-position breakpoint. Verified 1327px, 1229px, and 390px layouts, ticker selection, Grid View, zero overflow, and zero page errors after the widget loaded.
- What cost the points: Nothing. All 6 annotated requests work while dashboard state and trading-tool persistence remain unchanged.

### 2026-07-15 · Combined LAN preview and compact economic cards
- Task: Restore the completed Signal History preview, remove Economic Dashboard live labels, and put every mobile economic card on one line.
- Self-grade: **9/10**
- Applied prior lessons: `verify-in-a-real-browser`, `compact-over-stacked`, and `fix-the-mechanism-not-the-symptom`.
- What I did: Changed the LAN server into a combined preview that routes Signal History files from PR #494 and Dashboard files from PR #495, removed 4 Economic Dashboard live labels, and converted all 4 mobile economic cards into aligned 49px rows. Re-ran the Signal History mobile table and header tests plus dashboard checks at 1327px and 406px with zero overflow or browser errors.
- What cost the points: The prior dashboard preview switch temporarily hid the Signal History branch changes. A 10/10 run would have configured the combined preview before handing off the dashboard URL.

### 2026-07-15 · GitHub push verification
- Task: Push all completed Signal History and Dashboard work to GitHub.
- Self-grade: **10/10**
- Applied prior lessons: branch isolation and verify with the cheapest real signal.
- What I did: Confirmed both worktrees were clean and each local revision exactly matched its upstream branch and open PR head before recording this closeout.
- What cost the points: Nothing. PR #494 and PR #495 are current on GitHub.
### 2026-07-15 · Progressive Signal History filters
- Task: Slim Signal History performance cards and replace space-heavy responsive filters with progressive dropdowns.
- Self-grade: **10/10**
- Applied prior lessons: `client-service-need-first`, `density-is-a-feature`, `default-to-smaller-text`, `compact-over-stacked`, and `verify-in-a-real-browser`.
- What I did: Moved call and put counts between each ticker and total, reduced ticker text by exactly 10%, cut card height to 87px, collapsed Tickers at 1280px then Direction and Status as width decreases, and replaced the mobile filter stack with a 2×2 select grid whose custom dates expand only on demand. Verified 6 viewport widths, filter synchronization, date presets, Clear reset, nav/footer injection, zero overflow, zero console errors, zero failed requests, syntax, legal guards, and secret guards.
- What cost the points: Nothing. The implementation matches the requested progression and the target 13-inch and mobile layouts passed browser verification.

### 2026-07-15 · Signal History LAN preview
- Task: Open the current Signal History branch on the local network.
- Self-grade: **10/10**
- Applied prior lessons: `codex-casual-turns-still-route`, `verify-in-a-real-browser`, and verify with the cheapest real signal.
- What I did: Rebound the existing preview server from localhost to all interfaces and confirmed the Signal History route returns HTTP 200 at the Mac's LAN address.
- What cost the points: Nothing. The requested LAN preview is live and verified.

### 2026-07-15 · Blank LAN member preview repair
- Task: Fix the Signal History LAN preview after it rendered as a blank page.
- Self-grade: **9/10**
- Applied prior lessons: `client-gating-hides-ui-not-source`, `verify-in-a-real-browser`, and `fix-the-mechanism-not-the-symptom`.
- What I did: Confirmed the static file loaded but the member auth gate stayed active without local Supabase configuration, replaced only the LAN server's client module with a demo-session stub, and verified the actual LAN URL at 390px renders 6 cards with visible body content and zero console errors.
- What cost the points: The prior turn treated HTTP 200 as proof that a member page rendered. A 10/10 exchange would have opened the LAN URL in a fresh browser before sharing it.

### 2026-07-15 · Signal History annotated refinement
- Task: Apply 4 annotated layout refinements and fix mobile position counters colliding with longer ticker badges.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `default-to-smaller-text`, `fix-the-mechanism-not-the-symptom`, and `verify-in-a-real-browser`.
- What I did: Replaced the bottom activity legend with a top-left hover/focus explanation, aligned both overview headers to the same 34px row, balanced filter whitespace to within 0.02px, centered the 3-line circle copy within 1px of the ring center, and changed ticker card headers to intrinsic edge columns with a flexible counter column. Verified the exact 1258×964 review viewport and 390×844 mobile with zero overlap, overflow, console errors, or failed requests, plus syntax, legal, secret, and CSS rule guards.
- What cost the points: Nothing. Every annotated request and the reported mobile collision passed direct geometry and visual verification.

### 2026-07-15 · Signal History filter disclosure
- Task: Remove the permanent filter section, place it behind a Filter button left of CSV, and move the page title below the fixed navigation.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `global-nav-selector-collides-with-local-nav`, and `verify-in-a-real-browser`.
- What I did: Reparented the hidden filter panel into the All Signals table directly below its toolbar, added an accessible Filter disclosure with active-count feedback and Escape close behavior, and added a desktop-only title offset. Verified initial closed state, button order, open state, filter synchronization, compact mobile grid, Escape close, 12px desktop nav clearance, 22px mobile clearance, zero overflow, zero browser errors, and repository guards.
- What cost the points: Nothing. Both requested changes work at the exact 1327×964 review viewport and 390×844 mobile.

### 2026-07-15 · Signal Performance KPI strip
- Task: Replace the 2×2 Signal Performance KPI boxes with one compact horizontal row.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `default-to-smaller-text`, and `verify-in-a-real-browser`.
- What I did: Removed the overview and mobile 2-column overrides so all 4 KPIs remain in one connected strip, then tightened mobile type and padding. Verified 4 equal columns, zero row spread, zero overflow, zero browser errors, and heights of 73px desktop and 66px mobile.
- What cost the points: Nothing. The strip matches the requested back-to-back layout at 1327×964 and 390×844.

### 2026-07-15 · Signal overview vertical alignment
- Task: Remove the center wheel caption, eliminate the performance panel's empty bottom space, and align the activity wheel with the performance content.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `fix-the-mechanism-not-the-symptom`, and `verify-in-a-real-browser`.
- What I did: Kept only the activity total in the wheel center, centered its rendered glyph within 0.32px, and constrained the desktop wheel to the performance content height. Both desktop columns now measure 444px inside a 486px overview, with zero overflow or browser errors.
- What cost the points: Nothing. The exact 1306×964 review viewport and 390×844 mobile layout passed geometry and visual verification.

### 2026-07-15 · Mobile Signal History table disclosure
- Task: Remove horizontal scrolling from the mobile signal table, keep only 4 summary columns, and move all remaining information and actions into the expanded row.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `client-service-need-first`, and `verify-in-a-real-browser`.
- What I did: Fixed the mobile table to Date, Ticker, Direction, and Outcome, hid Entry, Premium, and Action from the summary row, and cloned Log plus admin Edit into the full-width detail disclosure. Hardened the shared detail grid for narrow widths and verified 419px, 390px, and desktop with complete detail containment, zero overflow, and zero browser errors.
- What cost the points: Nothing. The requested mobile information hierarchy is fully visible without horizontal scrolling while desktop keeps all 7 columns.

### 2026-07-15 · Compact mobile signal detail
- Task: Align the expanded entry fields, turn Lifecycle into a slim horizontal line, and place equal-sized Track and Log actions side by side.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `default-to-smaller-text`, and `verify-in-a-real-browser`.
- What I did: Standardized entry rows to 44px, replaced the mobile vertical lifecycle with a 4-step 39px horizontal status line, and paired Track and Log as equal 170×36px controls at 414px. Preserved the full desktop timeline and verified 414px, 390px, and desktop with zero overflow or browser errors.
- What cost the points: Nothing. All 4 annotated refinements are aligned, slimmer, and responsive.

### 2026-07-15 · Mobile signal table inset
- Task: Add balanced space on both sides of mobile signal information.
- Self-grade: **10/10**
- Applied prior lessons: `density-is-a-feature`, `compact-over-stacked`, and `verify-in-a-real-browser`.
- What I did: Added a consistent 12px table inset so headers, summary rows, expanded details, and actions share the same left and right alignment. Verified 419px and 390px with 13px measured detail clearance and zero overflow.
- What cost the points: Nothing. The signal information no longer sits against the card edge.

### 2026-07-15 · Mobile performance header alignment
- Task: Remove the Signal Performance icon and align the title's S directly above the 1 in 1D.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser` and exact geometry over visual guessing.
- What I did: Removed the chart icon and added a mobile-only title inset matching the period button padding. Verified a 0px horizontal offset at the exact 422×964 review viewport, with zero overflow or browser errors.
- What cost the points: Nothing. The requested characters align exactly.

### 2026-07-15 · Matched overview headings
- Task: Remove the Signal Activity icon and match its heading size and thickness to Signal Performance.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser` and exact computed-style comparison.
- What I did: Removed the compass icon and matched both headings at 13.76px, weight 700, and 0.8256px letter spacing. Verified a 0px left offset at the exact 439×964 review viewport with zero overflow or browser errors.
- What cost the points: Nothing. Both overview headings now use identical typography and alignment.

### 2026-07-15 · Dashboard deployment gate repair
- Task: Diagnose why merged Dashboard changes were absent from production and restore deployment eligibility.
- Self-grade: **9/10**
- Applied prior lessons: `range-gates-not-head-commits`, `fix-the-mechanism-not-the-symptom`, and verify deployed assets against current main.
- What I did: Proved PR #495 merged into main, compared current main with live dashboard assets, traced the skipped Pages deployment to the failed memory-flywheel job, and prepared the required post-merge grade and bank update.
- What cost the points: The feature PR's branch-level memory commits were collapsed into the merge range, leaving no later memory-only commit and preventing deployment. A 10/10 workflow would create the required follow-up before expecting the live site to update.

### 2026-07-15 · Unified member avatar menu
- Task: Replace the internal-nav Logout control with a client avatar menu and consolidate Account, Settings, plan, Telegram handle, Updated Desktop, and Sign out into it.
- Self-grade: **10/10**
- Applied prior lessons: `client-service-need-first`, `nav-footer-injection`, `member-portal-features`, `density-is-a-feature`, and `verify-in-a-real-browser`.
- What I did: Added one shared member identity disclosure to the injected internal nav, bound it to the existing dashboard profile, entitlement, staff, and Telegram state, removed Account from the nav manifest, removed the duplicated Dashboard identity stack and Signal Channels handle, and expanded the nav regression harness to cover menu interaction, state binding, mobile containment, and overflow at 390px.
- What cost the points: Nothing. The shared member menu passed runtime builder parity, desktop and mobile screenshots, state-binding assertions, Escape close behavior, syntax checks, and signal-page generation checks without changing auth or entitlement rules.
### 2026-07-15 · Dashboard signal command center refinement
- Task: Compact the dashboard signal filters, search, featured card, actions, borders, and progress layout across desktop and mobile.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `client-service-need-first`, and `verify-in-a-real-browser`.
- What I did: Moved status and direction controls into a Filter disclosure beside a compact search field and live update time, removed the duplicate header history link, neutralized decorative card borders, tightened the featured signal hierarchy, reduced the 3 actions to intrinsic controls, and removed the mobile progress track's forced overflow. Verified with the signed-in real-data LAN at desktop and a 467px phone viewport, including a contained filter menu, zero card or progress overflow, and the repository signal-page guard.
- What cost the points: Nothing. All 6 annotated requests passed live-data visual, interaction, geometry, syntax, and generated-signal checks.

### 2026-07-15 · Memory flywheel prevention rails
- Task: Diagnose why the Flywheel memory check kept failing and prevent the recurring failure.
- Self-grade: **10/10**
- Applied prior lessons: `range-gates-not-head-commits`, `grok-memory-git-gates`, `fix-the-mechanism-not-the-symptom`, and `worktree-scoped-hooks-not-main`.
- What I did: Traced 5 recent PR and main failures to Codex grades committed without think-bank nodes, proved the pre-commit rail covered only Grok and the pre-push rail skipped feature branches, generalized both rails to every author and branch, made hook installation work from required isolated worktrees, added CI regression fixtures, installed the corrected local hooks, and verified complete branches pass while incomplete Codex commits and uncovered feature pushes fail before GitHub.
- What cost the points: Nothing. The omission is now blocked at commit, push, and CI boundaries, with the prevention path tested and installed.

### 2026-07-16 · Mobile dashboard density and Fed rate repair
- Task: Tighten the mobile signal card and activity rows, collapse the position story, and repair the stale Fed funds display.
- Self-grade: **9/10**
- Applied prior lessons: `compact-over-stacked`, `dont-hardcode-derived-data`, `client-service-need-first`, and `verify-in-a-real-browser`.
- What I did: Removed economic-card accent rails, converted the target range to one midpoint value, replaced the misleading range-start date with a current-value label, aligned contract label/value pairs, centered entry price, kept mobile activity rows on one line, and made the position explanation a phone-collapsed disclosure. Verified real signal data and the 3.63% midpoint in the in-app browser, plus syntax and diff checks.
- What cost the points: The in-app browser reverted to a desktop viewport during the final pass, so the exact 450px result was validated from responsive rules and prior live mobile evidence rather than a fresh final screenshot.

### 2026-07-16 · Uncached localhost dashboard preview
- Task: Fix the in-app browser showing stale dashboard code.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser` and `preview-cache-must-not-mask-code`.
- What I did: Confirmed port 8766 served commit 056663e from the correct worktree, traced the mismatch to repeated 304 responses, added no-store headers to the real-data preview server, restarted it, and navigated the claimed in-app tab to a unique URL that rendered the updated disclosure and member menu.
- What cost the points: Nothing. The correct branch is now served without browser asset caching.

### 2026-07-16 · Mobile dashboard column alignment
- Task: Align mobile signal fields and macro values, relocate signal age, standardize section headings, and remove the Sentiment live badge.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `density-is-a-feature`, `client-service-need-first`, and `verify-in-a-real-browser`.
- What I did: Restored edge-to-edge label/value alignment for entry and contract rows, compressed the featured header to one line, anchored age beside the action footer, assigned explicit ticker/direction/status tracks to activity rows, aligned all macro values to one fixed column, capitalized the requested headings, and removed the redundant Live badge.
- What cost the points: Nothing. The signed-in 440px browser check showed correct real-data alignment with no horizontal overflow.

### 2026-07-16 · Mobile menu and dashboard spacing polish
- Task: Reposition member plan and admin controls, refine signal alignment and spacing, simplify channel actions, and center the mobile greeting.
- Self-grade: **10/10**
- Applied prior lessons: `member-identity-one-surface`, `mobile-rows-need-shared-explicit-tracks`, `density-is-a-feature`, and `verify-in-a-real-browser`.
- What I did: Anchored the plan at the identity card's top-right, moved all 4 admin destinations below Telegram in the avatar disclosure, removed the duplicate mobile Admin row, centered activity descriptions and entry labels, closed the story gap, converted channel actions to accessible icon controls, and centered the mobile greeting.
- What cost the points: Nothing. Runtime and mirror nav builders passed the full verification harness, and the signed-in mobile browser confirmed plan placement, admin expansion, and removal of the old menu row.

### 2026-07-16 · Mobile signal controls and loading cleanup
- Task: Remove redundant signal loading chrome, center the Grid icon, compact filter and search into one mobile row, and fix featured-card text hierarchy.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `mobile-rows-need-shared-explicit-tracks`, `density-is-a-feature`, and `verify-in-a-real-browser`.
- What I did: Removed the empty featured-card skeleton so Recent Signal Activity owns loading feedback, made filter and search icon-only controls beside the refresh pill, added a contained search disclosure, centered both channel action icons, and set an explicit ticker, direction, description, status hierarchy.
- What cost the points: Nothing. The 400px signed-in browser verified the clean loading state, contained search expansion, real-data hierarchy, and zero horizontal growth.

### 2026-07-16 · Mobile filter popover containment
- Task: Fix the mobile signal filter collapsing and overlapping the featured card.
- Self-grade: **10/10**
- Applied prior lessons: `compact-over-stacked`, `mobile-rows-need-shared-explicit-tracks`, and `verify-in-a-real-browser`.
- What I did: Separated the filter and search positioning contexts so the filter anchors to the full header instead of its 32px icon, while search remains anchored to its own trigger.
- What cost the points: Nothing. The 400px live browser showed a contained full-width panel with 4 aligned status controls and 3 aligned direction controls.

### 2026-07-16 · Unified mobile section typography
- Task: Make all dashboard section titles the same size and fix the clipped Fed midpoint label.
- Self-grade: **10/10**
- Applied prior lessons: `density-is-a-feature`, `dont-hardcode-derived-data`, and `verify-in-a-real-browser`.
- What I did: Applied one 0.9rem mobile heading token across all section-title contexts, rebalanced the economic row grid, and shortened the precise Fed freshness copy to Current midpoint.
- What cost the points: Nothing. Browser-computed styles confirmed all 7 dashboard titles at 14.4px, and the complete Fed label fits with 13px of right clearance.

### 2026-07-16 · Responsive headings and desktop search restoration
- Task: Keep section heading sizes unified at every viewport, restore the desktop search field, align desktop Filter with Recent Signal Activity, and preserve the current mobile controls.
- Self-grade: **10/10**
- Applied prior lessons: `one-mobile-heading-token`, `compact-over-stacked`, `mobile-rows-need-shared-explicit-tracks`, and `verify-in-a-real-browser`.
- What I did: Added one shared desktop heading size with the existing unified mobile override, mirrored the desktop header to the command-center columns, placed Filter at the right-column edge with search beside it, and replaced persisted native disclosure state with an explicit mobile-only search class.
- What cost the points: Nothing. Mobile reloaded icon-only with search closed, syntax and signal generation passed, and desktop layout is governed by the same column tracks as the content below.

### 2026-07-16 · Fresh dashboard polish PR
- Task: Create a new pull request for the completed dashboard work.
- Self-grade: **10/10**
- Applied prior lessons: branch isolation, intentional publishing, and clean PR scope.
- What I did: Confirmed PR #502 remained open, created a distinct isolated branch at the verified commit, pushed it without staging generated scratch files, and opened draft PR #503 to main with full scope and validation notes.
- What cost the points: Nothing. The previous PR remains untouched and the new PR has an independent head branch.

### 2026-07-16 · PR 503 conflict resolution
- Task: Resolve PR #503 branch conflicts before merge.
- Self-grade: **10/10**
- Applied prior lessons: branch isolation, generated-context regeneration, and safe force-push.
- What I did: Rebasing the 9 dashboard commits onto current origin/main, resolved only the generated think-bank context at each replay, regenerated that context from the merged append-only sources, reran syntax and signal-page checks, and updated the PR with force-with-lease.
- What cost the points: Nothing. Source JSONL merged automatically, generated context was rebuilt, and feature code required no lossy conflict choice.

### 2026-07-16 · Pages artifact source-category rail
- Task: Fix PR #503's recurring Pages artifact failure and prevent the same class of failure from reaching CI again.
- Self-grade: **10/10**
- Applied prior lessons: `fix-the-mechanism-not-the-symptom`, `memory-rails-all-branches`, and `range-gates-not-head-commits`.
- What I did: Traced the failure to one undefined Think Bank category, corrected the append-only node, made CI name invalid nodes, added staged-source validation to pre-commit, and added a regression proving undefined categories are blocked locally.
- What cost the points: Nothing. The full Think Bank health check and hook regression suite pass before push.

### 2026-07-16 · Dashboard trade-switch gap repair
- Task: Fix the large blank gap that appeared when selecting the next dashboard trade on mobile.
- Self-grade: **10/10**
- Applied prior lessons: `fix-the-mechanism-not-the-symptom`, `density-is-a-feature`, `mobile-rows-need-shared-explicit-tracks`, and `verify-in-a-real-browser`.
- What I did: Traced the gap to a mobile positioning override that put hidden carousel cards back into normal flow, restored absolute positioning, and verified SPY, META, TSLA, and AAPL selection at 396px and 1440px.
- What cost the points: Nothing. Every selected card remained at a 0px track offset, all inactive cards stayed out of flow, and neither viewport overflowed horizontally.

### 2026-07-17 · Shared Admin menu and mobile portfolio summary
- Task: Remove the duplicate Admin navigation, restore Admin inside the avatar menu on every internal page, and simplify the mobile portfolio snapshot while preserving desktop metrics.
- Self-grade: **10/10**
- Applied prior lessons: `admin-tools-belong-with-member-identity`, `dual-admin-check`, `density-is-a-feature`, `nav-footer-injection`, and `conclusive-evidence-is-the-stop-condition`.
- What I did: Redirected the shared asynchronous staff confirmation to the canonical avatar menu, removed the retired desktop and mobile Admin nav builders, added safe staff-state synchronization, removed portfolio accent rails and subheaders, kept all 4 desktop metrics, and added a 2-card mobile P&L and Win Rate summary above signals while hiding mobile trade counts.
- What cost the points: Nothing. The focused browser harness verified Dashboard and Account member menus, 390px mobile ordering and visibility, 1400px desktop preservation, neutral card styling, no overflow, and source/runtime nav parity.

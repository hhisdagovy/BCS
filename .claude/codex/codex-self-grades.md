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

### 2026-07-15 · Premium brand video standard and audio reset
- Task: Research premium brand-video quality with an agent, turn the result into a reusable skill and Think Bank trigger, then rebuild the narration and excessive sound design in the existing 45-second BCS video.
- Self-grade: **8/10**
- Applied prior lessons: `client-service-need-first`, `operator-prompt-style`, `operator-anticipation-axis`, `software-factory-goal`, `refine-deletes-before-it-polishes`, `verify-in-a-real-browser`, and branch isolation.
- What I did: Routed the task through a research agent, built and validated the global `craft-premium-brand-video` skill with an evidence-backed standard and storyboard audit script, forward-tested and tightened the skill, added the `premium-brand-video-is-controlled-coherence` Think Bank node with 5 graph links and remote sync, reduced the video's sound plan from about 30 effect motifs across 2 SFX layers to 6 semantic cues in 1 track, replaced the rhythmic UI pulse with an evolving score, shortened the narration from 98 to 77 words, added per-beat pace targets, and set a voice-led loudness hierarchy. HyperFrames check passed with 0 errors and 0 runtime, motion, or contrast warnings.
- What cost the points: ElevenLabs still requires the user's sign-in, so the selected voice has not been generated, auditioned, assembled, or verified in the final preview. A 10/10 requires the 7 scene reads from the supplied voice, audio-only and phone-speaker review, a final mix check, user approval in Studio, and the approved high-quality render.

### 2026-07-15 · ElevenLabs David narration generation
- Task: Use the user's signed-in ElevenLabs session to generate the revised 7-scene narration with the supplied David voice and continue the premium audio rebuild.
- Self-grade: **8/10**
- Applied prior lessons: `premium-brand-video-is-controlled-coherence`, `client-service-need-first`, `refine-deletes-before-it-polishes`, `verify-in-a-real-browser`, and branch isolation.
- What I did: Verified David with Eleven Multilingual v2 at 0.95 speed, 0.50 stability, 0.81 similarity, 0.02 style, and speaker boost. Generated all 7 final scene reads and confirmed them in ElevenLabs History in scene order. Preserved the 6-cue sound plan and prepared the local normalization and assembly path.
- What cost the points: The in-app browser keeps ElevenLabs audio in protected blob URLs and does not expose its download artifact to the shared filesystem. The final 7 reads still need one user download pass before local normalization, audio-only review, Studio approval, and render. A 10 requires completing those checks with the exact David files.

### 2026-07-15 · Updated HyperFrames Studio preview
- Task: Open the existing HyperFrames video and show the current premium-audio updates.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser`, `client-service-need-first`, `operator-reach-on-first-pass`, and `premium-brand-video-is-controlled-coherence`.
- What I did: Ran the required HyperFrames check, confirmed 0 runtime, motion, layout, and contrast errors with all 300 WCAG checks passing, started the Studio server on port 3017, verified it was reachable, and opened the exact project timeline for review. Clearly identified that the preview contains the revised score and 6-cue sound design while the local narration remains provisional pending the David downloads.
- What cost the points: Nothing for the requested preview operation. Final render approval remains a separate gate after the David files are assembled.

### 2026-07-15 · David narration integration and lint verification
- Task: Integrate the downloaded ElevenLabs David reads, recreate the final narration mix, resolve the reported HyperFrames lint issues, and show the updated video.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser`, `client-service-need-first`, `operator-reach-on-first-pass`, and `premium-brand-video-is-controlled-coherence`.
- What I did: Identified and transcribed the downloaded takes, recovered the missing seventh read from the signed-in ElevenLabs history, normalized all 7 lines to a consistent voice-led target, assembled the 77-word narration against the 45-second scene map, preserved the 6-cue sound budget, and registered the narration, music, and sound-design masters. Reproduced the supplied lint report against the current CLI instead of changing valid composition structure from stale findings. The current gate passes with 0 errors, 0 runtime failures, 0 layout errors, 0 motion errors, and 246 of 246 contrast checks. I inspected the fresh snapshots and opened the complete Studio preview with all 3 audio tracks active.
- What cost the points: Nothing in the integration or verification pass. The 4 remaining file-size warnings are maintainability notes, not render failures. Final render remains correctly gated on user approval after listening.

### 2026-07-15 · HyperFrames Studio lint repair
- Task: Fix the 9 live Studio lint errors reported for the Blue Chip Signals video without regressing the approved 45-second composition.
- Self-grade: **10/10**
- Applied prior lessons: `verify-in-a-real-browser`, `fix-the-mechanism-not-the-symptom`, `client-service-need-first`, and `premium-brand-video-is-controlled-coherence`.
- What I did: Reproduced the difference between the focused CLI lint and Studio's full project catalog. Preserved the captured website source while removing its unused `.html` composition classification, added the required document shell to Scene 1, and declared the host-owned GSAP dependency inertly in Scenes 3 and 5. Cleared all 9 errors, reran the full runtime, layout, motion, and contrast gate, and verified the 43-second brand resolve with a fresh targeted capture. Studio now reports 0 errors.
- What cost the points: Nothing material. The 4 file-size warnings and 34 advisory notices remain because splitting approved scenes or making decorative layers interactive would add regression risk without improving the client-facing video.

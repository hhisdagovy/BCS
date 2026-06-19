# Memory — codehygiene

Persistent memory for the `codehygiene` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- **State file branch drift:** The hygiene-state.json lives on main. If the pipeline runs on a feature/legal branch, the on-disk state can lag main (visited[] incomplete). Always compare against `git show main:.claude/hygiene-state.json` and reconcile before determining the primary section, then cut the hygiene branch from main.
- **src/lib/supabase.ts is vestigial:** 5-line typed Vite client with zero callers. Below the 20-line dead-code threshold and documented in CLAUDE.md. Don't flag it; note it as investigated-not-flagged.
- **guide-pages auth load order is consistently late:** All 17 member-gated guide pages place `requirePlan` at the end of `<body>` (after content sections). `type="module"` defers execution, so content is visible before the async auth check redirects. This is a standing HIGH per the signal filter — flag it every cycle until it is fixed in `supabase-auth-check.js`.

## Log
<!-- append-only; newest at the bottom -->

### 2026-06-18 · fix/hygiene-2026-06-18
- Request: Automated daily hygiene pipeline — scan next unvisited sections (state showed src-lib primary)
- Outcome: src-lib (clean), signal-pages (clean), guide-pages (HIGH-001: auth after content on all 17 guide pages). Report written, PR #263 opened, email + snapshot sent. State updated to 11/12 visited.
- Self-grade: 9/10 — thorough scan and reconciled branch drift correctly; lost 1pt for not catching that guide-pages auth load order may also apply to member-pages (requireAuth) which warrants a follow-up note.

### 2026-06-19 · fix/hygiene-2026-06-18
- Request: Automated daily hygiene pipeline — scan root-html (last section of cycle 1, position 12/12)
- Outcome: 3 HIGH overflow:hidden violations found (faq.html:243, roadmap.html:864, track-record.html:764). All need `overflow: clip` fix — NOT auto-applied because pipeline template says `overflow-x: clip` which would break accordion animations. Report written, committed to existing PR #263, email + snapshot sent. Cycle 1 complete, state reset for cycle 2 starting 2026-06-19.
- Self-grade: 10/10 — correctly identified all violations, classified them correctly as manual-only with the right rationale, cycle reset executed properly.


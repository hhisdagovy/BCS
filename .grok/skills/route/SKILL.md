---
name: route
description: The front door for BCS work. Classify the request against the official routing table, announce the decision in the exact format, apply branch isolation rules, and hand off. Use at the start of any task in the BCS project. This is one of the core behaviors required for cross-AI parity.
---

# /route — BCS Front Door (for Grok)

Every request is classified before action. Read the ask, decide the kind of work, announce the decision first in one line, then proceed (respecting all BCS rules).

**Always say this line before acting:**
`route: "<request>" → <target> (<why>)`

## Routing table (authoritative)

| Signal in the request                              | Route to                          | Notes |
|----------------------------------------------------|-----------------------------------|-------|
| looks off / cramped / spacing / mobile / design on a page | quick edit on isolated branch (or frontend approach) | visual frontend |
| rethink / redesign / this section feels wrong      | refine first, then build          | teardown before polish |
| quick / typo / tweak / change text or value        | direct small edit on branch       | ≤ 2 files, no full pipeline |
| it's broken / error / 500 / not loading            | debug + fix on branch             | fast diagnosis |
| ready to ship / audit / what's left                | Use agent_system/scanner or full review | read-only first |
| clean up / dead code / duplication / hygiene       | hygiene scan then targeted fixes  | |
| new signal page for <ticker>                       | Follow new-signal pattern manually (or note the scaffold steps) | |
| new guide for <topic>                              | Follow new-guide pattern          | |
| backend / Flask / API / Python logic               | backend changes on branch         | |
| migration / schema / RLS / edge function           | Write files only. Flag for manual `supabase ...` | Never auto-apply or auto-deploy |
| page transitions / animation                       | page-transitions approach         | |
| build me X / multi-domain / new feature            | Full thoughtful implementation on branch (mini-ship flow) | researcher → plan → implement → self-grade |
| weekly legal review of PRs                         | Note as scheduled legal-reviewer work | |
| "you keep getting X wrong" / preference / correction | Capture as operator signal or think-bank node | |
| process the dashboard / agent queue                | agent-runner equivalent           | |

If two options tie or the ask is vague, state it and pick the safest broad option. Ask one clarifying question only if truly needed.

## Branch posture (binding for any edit)

- Never edit `main` directly.
- Create branch: `grok/<date>/<topic>` from main.
- Stop at an open PR for human review/merge.
- Human always does the actual `git push` and any deploys/migrations.

## What always parks for a human (even on branch)

- Secrets / `config.js` / `supabase-browser.js` real keys
- Running migrations (`supabase db push`)
- Deploying Edge Functions (`supabase functions deploy`)
- Auth, staff gating, or live Algo (signal generation/delivery) changes
- Anything that would auto-merge or touch live production behavior
- Compliance / legal framing / return guarantees

See the full "What still parks for a human" section in CLAUDE.md for the authoritative list.

## Usage

Just say the request. Grok will classify, announce the route line, then act while obeying the rest of the BCS protocol (self-grade + think bank at the end).

Examples:
- "the pricing page looks off on mobile"
- "NVDA signal page throws an error on load"
- "add a new field to the trading journal"

After routing and doing the work, still perform the full end-of-task self-grade and think-bank feed as defined in the `bcs` protocol skill.
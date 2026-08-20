# /merge-routines — Land the scheduled routines' PRs into main

The scheduled routines (`/perf-optimize`, `/hygiene` + `/fix-hygiene`, `/distill-lessons`,
`/legal-review`, `/operator-review`) each stop at an open PR, per the CLAUDE.md front-door
rule. This command is the human-side counterpart: it sweeps those PRs and merges the safe
ones so the backlog does not pile up.

It only ever touches **scheduled-routine branches**. Interactive work (`claude/`, `grok/`,
`codex/`, `frontend-builder/`, `debug_agent/`, `ux_agent/`) is never auto-merged — those
carry real feature work and Hamza reviews them himself.

## Usage

```
/merge-routines              # sweep every open routine PR, oldest first
/merge-routines --dry-run    # report what would happen, change nothing
```

## What the sweep does

`node scripts/merge-routine-prs.mjs` does the mechanical work. For each open routine PR,
oldest first (so each merge becomes the base the next one resolves against):

1. **Branch gate** — the head branch must match a scheduled-routine prefix.
2. **Path gate** — parks the PR if it touches the sensitive surface: `supabase/`,
   `backend/`, `agent_system/`, `.github/`, `config.js`, the auth helpers,
   `nav-component.js`, `src/lib/`, `bcs-replay.mjs`, the replay fixture, or the admin
   pages. These are the CLAUDE.md front-door carve-outs; a branch does not exempt them.
3. **CI gate** — the PR's own checks must be green on its head commit. Pending means
   "retry next sweep", failing or missing means park.
4. **Merge main in**, resolving the files the routines always collide on:
   - **rotation-state JSONs** (`perf-state`, `hygiene-state`, `distill-state`) — the
     newer `cycle_start` owns `visited`; receipts are unioned newest-first; an archived
     cycle's empty `clean_log` is a deliberate reset and is left empty.
   - **markdown logs** (agent memory, `self-grades.md`, `operator-profile.md`,
     `.claude/reports/`) — a three-way merge at `##`/`###` chunk granularity, not a
     line union. Entries routinely share a body line, so git leaves only the headings
     inside the conflict hunk and patching that hunk severs a body onto the wrong entry.

   Anything else conflicting parks the PR untouched, as does a chunk both sides edited
   differently.
5. **Re-run the fast guards** on the merged tree (`verify:think-bank`, `legal-guards.mjs`,
   `check-secrets.sh`) — the PR's CI covered its head commit, not the merge result.
6. **Push the branch, then merge it to main** with a `Merge PR #N: <title>` commit,
   matching the existing history convention.

Parked PRs are labelled `needs-human`, left open, and listed in the summary. Nothing is
force-pushed and nothing is closed.

## Your job around the script

- Run the sweep. If it exits 2, some PRs parked.
- **For each parked PR, say in one line why it parked and what it would take to land it.**
  That summary is the whole point of the run for Hamza — do not just paste the log.
- If a PR parked on an *unhandled merge conflict*, resolve it by hand, push, and re-run
  the sweep for that PR (`--pr N`). If the conflict shape is one that will recur, teach
  the resolver instead of hand-fixing it again: add the case to
  `scripts/merge-routine-prs.mjs` and a matching assertion to
  `scripts/test-merge-routine-prs.mjs`.
- If a PR parked on the **path gate**, do not merge it yourself. Summarize what it changes
  and leave the call to Hamza.
- If a PR parked on **failing CI**, read the failure and say which of three it is: the
  PR's own bug, drift from main, or infrastructure flake. Flake is common on the
  Playwright jobs (`e2e-smoke`, `e2e-member`) — the browser CDN intermittently 403s by
  runner region. For a flake, `gh run rerun --failed <run-id>` and re-run the sweep for
  that PR once it is green; do not treat a flake as a finding.
- After the sweep, confirm `main`'s Test run is green. A red main blocks the Pages deploy,
  which is the actual thing that matters.

Run `node scripts/test-merge-routine-prs.mjs` after any change to the resolver.

## Non-negotiable

- Never widen the sensitive-path list to force a merge through.
- Never merge a PR whose CI is red or unreported.
- Never auto-merge an interactive branch, even when asked to "merge everything".
- Never `--force` push, and never close a PR the sweep could not land.

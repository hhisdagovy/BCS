# /legal-review — Weekly legal-liability review

Run the `legal-reviewer` agent as a weekly batch over every pull request from the past 7 days. This is **not** a per-PR gate — PRs open and merge on their own; this command (and its weekly schedule) is the safety net that reviews the week's changes after the fact.

## Usage

```
/legal-review              # review everything merged into main in the last 7 days
/legal-review [range]      # review an explicit git range or base (e.g. a date or commit)
```

## What it does

Invokes the `legal-reviewer` agent, which:
1. Scopes the past 7 days of changes on `main` (every PR merged in the window), or the explicit range if given.
2. Runs the BCS legal-risk lenses (return guarantees, financial-advice framing, modeled-vs-measured fencing, substantiation, fabricated proof, options-risk disclosure, IP/trademark, privacy/PII, contract consistency, marketing compliance, defamation).
3. Fixes CRITICAL and HIGH issues on the spot, leaving MEDIUM/LOW as recommendations and escalating owner-decision items as BLOCK.
4. Writes a report to `.claude/reports/legal-YYYY-MM-DD-weekly.md`.
5. Self-grades and appends to its memory at `.claude/agents/memory/legal-reviewer.md`.
6. Commits the report to the long-lived `chore/legal` branch, pushes it, and hands the PR to the orchestrating session to open or update.

## Git steps (run after writing the report)

```bash
# Switch to the long-lived legal branch and add the report
git fetch origin chore/legal && git checkout chore/legal && git pull origin chore/legal
git add .claude/reports/legal-YYYY-MM-DD-weekly.md
git commit -m "chore: weekly legal review report YYYY-MM-DD"
git push origin chore/legal
```

## Opening the PR (no `gh`)

The Claude Code remote environment has **no `gh` CLI**, and the `legal-reviewer` agent has no GitHub MCP tools. So the agent commits and pushes `chore/legal`, then hands back to the orchestrating session, which opens (or updates) the PR from `chore/legal` → `main` using the GitHub MCP tool `mcp__github__create_pull_request`. Auto-merge, if wanted, is set with `mcp__github__enable_pr_auto_merge`.

(For a local run where `gh` exists, `gh pr create --base main --head chore/legal` is an acceptable fallback.)

After a BLOCK verdict: the offending change is already merged, so flag it to the owner immediately and ship the follow-up fix once the owner decides. Do not wait for next week.

## Protocol

This runs weekly over the week's PRs via a **Claude Code scheduled session** that invokes `/legal-review` (see CLAUDE.md → PR Gate — Legal Review). It is not a per-PR gate; PRs open and merge without waiting on it. Use this command to run the batch manually at any time.

A **BLOCK** verdict means a live legal issue needs an owner decision before the follow-up fix can ship.

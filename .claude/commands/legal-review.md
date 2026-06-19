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
6. Commits the report to the long-lived `chore/legal` branch and opens (or updates) a PR to main with auto-merge enabled.

## Git steps (run after writing the report)

```bash
# Switch to the long-lived legal branch
git fetch origin chore/legal && git checkout chore/legal && git pull origin chore/legal

# Stage and commit only the new report file
git add .claude/reports/legal-YYYY-MM-DD-[branch].md
git commit -m "chore: legal review report YYYY-MM-DD [branch]\n\nCo-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
git push origin chore/legal

# Open a PR if none exists; otherwise note the existing PR URL and re-arm auto-merge
EXISTING=$(gh pr list --base main --head chore/legal --state open --json number,url -q '.[0].number')
if [ -z "$EXISTING" ]; then
  gh pr create --base main --head chore/legal \
    --title "chore: legal review reports" \
    --body "Automated legal review reports. Each commit adds one report file. Auto-merge is enabled."
  gh pr merge --auto --squash
else
  gh pr merge "$EXISTING" --auto --squash
fi
```

After a BLOCK verdict: the offending change is already merged, so flag it to the owner immediately and ship the follow-up fix once the owner decides. Do not wait for next week.

## Protocol

This runs on a **weekly schedule** over the week's PRs (see CLAUDE.md → PR Gate — Legal Review). It is not a per-PR gate; PRs open and merge without waiting on it. Use this command to run the batch manually at any time.

A **BLOCK** verdict means a live legal issue needs an owner decision before the follow-up fix can ship.

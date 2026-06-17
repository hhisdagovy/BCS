# /legal-review — Legal-liability gate

Run the `legal-reviewer` agent over the current branch's changes before a pull request.

## Usage

```
/legal-review              # review HEAD vs origin/main
/legal-review [base]       # review HEAD vs the named base branch
```

## What it does

Invokes the `legal-reviewer` agent, which:
1. Scopes the diff against the base.
2. Runs the BCS legal-risk lenses (return guarantees, financial-advice framing, modeled-vs-measured fencing, substantiation, fabricated proof, options-risk disclosure, IP/trademark, privacy/PII, contract consistency, marketing compliance, defamation).
3. Fixes CRITICAL and HIGH issues on the spot, leaving MEDIUM/LOW as recommendations and escalating owner-decision items as BLOCK.
4. Writes a report to `.claude/reports/legal-YYYY-MM-DD-[branch].md`.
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

After a BLOCK verdict: do NOT commit or open the PR. The BLOCK must be resolved first.

## Protocol

This runs automatically on every PR request (see CLAUDE.md, Rules That Must Never Be Broken). Use this command to run it manually at any time.

A **BLOCK** verdict means do not open the PR until the owner resolves the blocking items.

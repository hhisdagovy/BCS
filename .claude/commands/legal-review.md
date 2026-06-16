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

## Protocol

This runs automatically on every PR request (see CLAUDE.md, Rules That Must Never Be Broken). Use this command to run it manually at any time.

A **BLOCK** verdict means do not open the PR until the owner resolves the blocking items.

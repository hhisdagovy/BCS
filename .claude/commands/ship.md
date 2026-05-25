# /ship — Run the full feature pipeline

Invokes the orchestrator agent on your feature request. Runs researcher → spec → builder(s) → validator → reviewer → commit. You review the commit and push.

## Usage

```
/ship Add a "How We Pick Our Signals" section to the about page
```

```
/ship Create a new signal page for GOOGL following the aapl-signal.html pattern
```

```
/ship Add a trade notes field to the trading journal — text note per trade, saved to Supabase
```

```
/ship Add a new Flask endpoint to serve signal performance stats by ticker
```

## What Happens

1. Reads CLAUDE.md and .claude/MEMORY.md for project context
2. Researcher maps the codebase and finds existing patterns
3. Spec Writer writes the implementation blueprint
4. Builder(s) implement the spec (database → backend → frontend, as needed)
5. Validator checks against spec, BCS standards, secrets rules, auth guards
6. Reviewer does final holistic review and prepares PR description
7. Commits (but does NOT push — you review first)
8. Updates .claude/MEMORY.md if the session involved a meaningful decision

## What You Review Before Pushing

The orchestrator stops at a commit with a PR description. Before running `git push origin main`:
- Review the diff: `git diff HEAD~1`
- If a migration was written: `supabase db push` first
- If an Edge Function was written: `supabase functions deploy [name]`
- Check on mobile if any UI changed

Then: `git push origin main` → GitHub Actions deploys frontend → Railway deploys backend.

## The Pipeline Stops If

- Feature request is ambiguous
- A real API key is found in config.js or supabase-browser.js (immediate security halt)
- Validation fails more than 2 rounds
- A security issue is found during review
- Migration or Edge Function deployment is required (flagged for you to run manually)

For quick one-liner edits (typo fix, single color change), just ask Claude Code directly without /ship.

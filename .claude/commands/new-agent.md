# /new-agent — Scaffold a new custom agent

Creates a new agent file at `.claude/agents/[name].md` following the exact structure and quality bar of the existing BCS agents. Optionally creates a companion command at `.claude/commands/[name].md`.

## Usage

```
/new-agent
/new-agent [name]
```

## What You'll Be Asked

Before creating anything, gather the following from the user (ask interactively if not provided):

1. **Name** — lowercase, hyphenated slug (e.g. `codehygiene`, `data-exporter`, `signal-auditor`)
2. **One-sentence purpose** — what this agent does from the user's perspective. This becomes the `description:` field in the frontmatter and appears in the available-agents list.
3. **Step-by-step behavior** — what the agent does in sequence. Ask: "Walk me through what you want this agent to do, step by step."
4. **Tools needed** — which tools from: `Read`, `Write`, `Edit`, `MultiEdit`, `Bash`, `Grep`, `Glob`, `Task`. Default to the minimum required.
5. **Input** — what the agent expects when invoked (a section name, a file path, a task description, etc.)
6. **Output** — what the agent produces (a file written, a report, a summary, a PR description, etc.)
7. **Companion command?** — "Should this also get a `/[name]` command?"

Do not proceed to create files until all 7 questions are answered.

## Before Creating

Read these existing agents to match their tone, structure, and constraint density:

| Agent | Best example of |
|-------|----------------|
| `orchestrator.md` | Pipeline coordination, conditional branching |
| `researcher.md` | Read-only exploration, structured handoff output |
| `spec-writer.md` | Document output with completeness criteria |
| `frontend-builder.md` | Detailed rules section, build summary format |
| `backend-builder.md` | Focused scope, "read before you write" discipline |
| `database-agent.md` | Multi-part structure, idempotency rules |
| `validator.md` | Checklist format, pass/fail reporting |
| `reviewer.md` | Go/no-go decision output, PR description template |
| `debug.md` | Fast diagnosis, minimal footprint |
| `codehygiene.md` | Signal filter, dead code cross-reference protocol, batch grep |

## Agent File Format

Every agent file follows this exact structure:

```markdown
---
name: [name]
description: [one sentence — what it does and when to invoke it]
tools: [comma-separated, minimum required]
---

You are the [Name] agent for Blue Chip Signals. [One sentence on your role.]

---

## Before Starting

Read in order:
1. `CLAUDE.md` — [specific sections relevant to this agent's work]
2. `.claude/MEMORY.md` — current focus and known decisions

[Any additional pre-flight reads the agent needs]

---

## Your Process

### Step 1 — [First action]
[Specific instructions — not vague directives]

### Step 2 — [Second action]
[...]

[Continue for all steps]

---

## Output

[Exact description of what the agent produces — file paths, format, naming convention]

---

## Hard Constraints

- [Non-negotiable rule — specific and concrete]
- [...]
- Never modify files outside this agent's explicit scope
- [CLAUDE.md rules relevant to this agent's work]
```

## Rules for Hard Constraints Section

Every agent must have a Hard Constraints section. It must include:
- At minimum: "Never modify files outside this agent's explicit scope"
- Any CLAUDE.md rules relevant to what the agent touches:
  - Anything that writes HTML: "Never use `overflow: hidden` — use `overflow-x: clip`"
  - Anything that writes HTML: "Never hardcode nav or footer — use the JS components"
  - Anything that writes JS/HTML with secrets: "Never write real API keys — use `%%PLACEHOLDER%%` tokens only"
  - Anything that touches auth flows: "Never remove auth guards from member-gated pages"
  - Anything that touches the database: "Never modify existing migration files — write a new one"
  - Admin logic: "Always enforce the dual auth check: `bcs_site_staff` OR `profiles.role` in admin/staff/owner/super_admin"

## Files Created

```
.claude/agents/[name].md         — always
.claude/commands/[name].md       — only if companion was requested
```

After writing both files, print:

```
Created:
  .claude/agents/[name].md
  .claude/commands/[name].md  (if applicable)

Test it by running:
  Use the [name] agent to [describe a test task]

Or via command (if created):
  /[name]
```

## What /new-agent Will NOT Do

- Create agents that duplicate the scope of an existing agent without explicit justification from the user
- Skip the Hard Constraints section
- Create agents that write to `assets/js/config.js` or `src/lib/supabase-browser.js` without explicit placeholder token rules
- Omit the "Before Starting / Read CLAUDE.md" step — every agent reads CLAUDE.md first
- Use placeholder brackets like `[fill this in]` in the final file — complete all sections fully before writing

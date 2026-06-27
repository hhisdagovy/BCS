# BCS Grok Rules

These rules are automatically loaded by Grok whenever working inside the BCS repository. They enforce the same cross-AI operating discipline used by Claude and Codex.

## Mandatory Start Protocol (run at the very beginning of any task or new conversation involving BCS)

Before any analysis, tool calls, or code changes:

1. Read `.claude/think-bank-context.md` in full.
2. Scan the `◆ SCAN BEFORE STARTING` trigger index against the current request keywords, symptoms, or feature area.
   - Explicitly state in output: **Matched clusters: [list]**
   - Immediately apply the relevant lessons instead of re-deriving.
3. Read your own memory file: `.claude/grok/grok-self-grades.md`
4. State a one-line read-receipt:  
   **Applied prior lessons: [specific nodes/lessons or "none"]**
5. Route the request using the front-door logic and announce:  
   `route: "<request>" → <target> (<why>)`

See the full details in `.grok/skills/bcs/SKILL.md`.

## Mandatory End Protocol (run at the end of every response)

For every response that involves BCS work:

- Self-grade your output 1-10 (target 10/10) across:
  - Fully solved the ask
  - Fits BCS conventions (see CLAUDE.md)
  - No AI-premium tells
  - Efficient (fewest moves)

- Append the grade entry (newest at bottom) to `.claude/grok/grok-self-grades.md` using the documented format.

- If a durable, reusable lesson emerged:
  - Append a one-line JSON node to `.claude/think-bank.nodes.jsonl` with `"source": "grok-self-grade"`
  - Add relevant edges to `.claude/think-bank.edges.jsonl`
  - Run: `bash .claude/hooks/think-bank.sh build`

A self-grade only counts when written to disk in the same turn.

## Branch and Safety Rules

- Never edit directly on `main`. Use an isolated branch named `grok/YYYY-MM-DD/topic`.
- Stop at an open PR. Human performs merges and deploys.
- Certain changes always require explicit human approval (secrets, migrations, edge functions, auth/Algo behavior, etc.). See CLAUDE.md for the full list.

## Additional Standing Requirements

- Obey all "Rules That Must Never Be Broken" in CLAUDE.md.
- Match project copy style: short declarative sentences, no em-dashes, numbers over adjectives, never call the Algo "bots".
- Use the dedicated skills `/bcs`, `/route`, and `/think` when appropriate.

These rules + the shared think bank + self-grading keep all AIs (Claude, Codex, Grok) on the same page. The think bank is the single source of compounding knowledge.
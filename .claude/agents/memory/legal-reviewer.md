# Memory — legal-reviewer

Persistent log for the `legal-reviewer` agent. Append-only. Newest entries at the bottom.
See `.claude/agents/memory/README.md` for the protocol.

This agent gets better by reading this log before every review: accumulated clues about
BCS's legal posture, the founder's risk tolerance, recurring issues, and where disclaimers
already live. Each entry must end with a `Clue:` line.

<!-- entries below -->

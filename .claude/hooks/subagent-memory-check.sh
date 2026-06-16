#!/usr/bin/env bash
# SubagentStop hook — enforce the distillation step of the memory protocol.
#
# The protocol (.claude/agents/memory/README.md) says every agent appends a Log
# entry with a self-grade and promotes durable insights to Operating Lessons.
# That step is what makes the memory flywheel compound — so it cannot be optional.
# When a known BCS role-agent stops without having touched its own memory file,
# block once and tell it to log + grade + distill before resting.
#
# Scoped on purpose: only agents that HAVE a memory file are gated. Read-only
# search/utility agents (Explore, Plan, general-purpose) have no memory file and
# no Write tool, so they are never trapped. If the agent name is not in the
# payload, the hook no-ops rather than risk trapping someone.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

input="$(cat)"
name="$(printf '%s' "$input" | jq -r '
  .subagent_type // .agent_type // .agent_name // .agent.name //
  .tool_input.subagent_type // empty' 2>/dev/null || true)"

mem=".claude/agents/memory/${name}.md"

# Only enforce for a resolved agent that actually keeps a memory file.
if [ -z "$name" ] || [ ! -f "$mem" ]; then
  exit 0
fi

# Did this agent touch its memory file? (modified, staged, or newly created)
if [ -n "$(git status --porcelain -- "$mem" 2>/dev/null)" ]; then
  exit 0
fi

reason="Memory protocol (.claude/agents/memory/README.md): before you rest, append a dated Log entry to ${mem} with a Self-grade (N/10 across the four axes: solved the ask / fit BCS conventions / avoided AI-premium tells / efficiency), and promote any durable insight into that file's '## Operating Lessons'. This is what lets the next run need less context. Do it now, then stop."

jq -n --arg r "$reason" \
  '{decision:"block", reason:$r, systemMessage:"Distillation gate: log to your memory file before resting."}'

#!/usr/bin/env bash
# CI / merge gate: production changes on main must trail a memory commit.
#
# Usage:
#   verify-memory-flywheel-ci.sh <base_sha> <head_sha>
#
# Exit 0 = ok or no prod changes; 1 = block.

set -euo pipefail

BASE="${1:-}"
HEAD="${2:-}"

if [ -z "$BASE" ] || [ -z "$HEAD" ]; then
  echo "Usage: verify-memory-flywheel-ci.sh <base_sha> <head_sha>" >&2
  exit 1
fi

prod_changed="$(git diff --name-only "$BASE" "$HEAD" 2>/dev/null | grep -E '\.(html|css|js|mjs|ts|tsx|py|sql)$' | grep -v '^\.claude/' || true)"

if [ -z "$prod_changed" ]; then
  exit 0
fi

head_files="$(git diff-tree --no-commit-id -r --name-only "$HEAD" 2>/dev/null || true)"
has_grade=0
printf '%s\n' "$head_files" | grep -qE '^\.claude/(grok/grok-self-grades|codex/codex-self-grades|self-grades)\.md$' && has_grade=1
has_nodes=0
printf '%s\n' "$head_files" | grep -q '^\.claude/think-bank\.nodes\.jsonl$' && has_nodes=1

if [ "$has_grade" -eq 0 ] || [ "$has_nodes" -eq 0 ]; then
  echo "❌ Memory flywheel CI gate failed." >&2
  echo "   Production files changed between $BASE..$HEAD but HEAD is not a memory commit." >&2
  echo "   Required on HEAD:" >&2
  echo "     • .claude/grok/grok-self-grades.md (or codex/main self-grades)" >&2
  echo "     • .claude/think-bank.nodes.jsonl" >&2
  echo "   Pattern: ship code → append grade+bank → chore(memory) commit → merge/push." >&2
  exit 1
fi

if printf '%s\n' "$head_files" | grep -q '^\.claude/grok/grok-self-grades\.md$'; then
  bash scripts/verify-grok-grade-entry.sh
fi

exit 0
#!/usr/bin/env bash
# CI / merge gate: production changes must be covered by memory updates.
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

has_production_change() {
  printf '%s\n' "$1" | grep -E '\.(html|css|js|mjs|ts|tsx|py|sql)$' | grep -qv '^\.claude/'
}

has_memory_update() {
  files="$1"
  has_grade=0
  printf '%s\n' "$files" | grep -qE '^\.claude/(grok/grok-self-grades|codex/codex-self-grades|self-grades)\.md$' && has_grade=1
  has_nodes=0
  printf '%s\n' "$files" | grep -q '^\.claude/think-bank\.nodes\.jsonl$' && has_nodes=1
  [ "$has_grade" -eq 1 ] && [ "$has_nodes" -eq 1 ]
}

saw_production=0
needs_memory=0
last_production_commit=""
covered_by_grok=0

while read -r commit; do
  [ -z "$commit" ] && continue
  files="$(git diff-tree --no-commit-id -r --name-only "$commit" 2>/dev/null || true)"

  if has_production_change "$files"; then
    saw_production=1
    needs_memory=1
    last_production_commit="$commit"
  fi

  if has_memory_update "$files"; then
    needs_memory=0
    if printf '%s\n' "$files" | grep -q '^\.claude/grok/grok-self-grades\.md$'; then
      covered_by_grok=1
    fi
  fi
done < <(git rev-list --reverse "$BASE..$HEAD" 2>/dev/null || true)

if [ "$saw_production" -eq 0 ]; then
  exit 0
fi

if [ "$needs_memory" -ne 0 ]; then
  echo "❌ Memory flywheel CI gate failed." >&2
  echo "   Production files changed between $BASE..$HEAD without a later memory update." >&2
  echo "   Latest uncovered production commit: $last_production_commit" >&2
  echo "   Required after production changes in the same range:" >&2
  echo "     • .claude/grok/grok-self-grades.md (or codex/main self-grades)" >&2
  echo "     • .claude/think-bank.nodes.jsonl" >&2
  echo "   Pattern: ship code → append grade+bank → chore(memory) commit → merge/push." >&2
  exit 1
fi

if [ "$covered_by_grok" -eq 1 ]; then
  bash scripts/verify-grok-grade-entry.sh
fi

exit 0

#!/usr/bin/env bash
# Validate the latest Grok self-grade entry before commit/push.
# Exit 0 = ok, 1 = block with message on stderr.
#
# Usage:
#   verify-grok-grade-entry.sh              # check working-tree file
#   verify-grok-grade-entry.sh --staged    # check index (git show :path)

set -euo pipefail

MODE="${1:-}"
GRADE_FILE=".claude/grok/grok-self-grades.md"

read_grade_file() {
  if [ "$MODE" = "--staged" ]; then
    git show ":${GRADE_FILE}" 2>/dev/null || true
  else
    cat "$GRADE_FILE" 2>/dev/null || true
  fi
}

CONTENT="$(read_grade_file)"
if [ -z "$CONTENT" ]; then
  echo "❌ Grok memory gate: ${GRADE_FILE} is missing or empty." >&2
  exit 1
fi

# Latest ### entry (last block in file)
ENTRY="$(printf '%s\n' "$CONTENT" | awk '
  /^### / { block=$0; next }
  block != "" { block = block "\n" $0 }
  END { if (block != "") print block }
')"

if [ -z "$ENTRY" ]; then
  echo "❌ Grok memory gate: no ### entry found in ${GRADE_FILE}." >&2
  exit 1
fi

if ! printf '%s\n' "$ENTRY" | grep -qE '^- Self-grade: \*\*[0-9]+/10\*\*'; then
  echo "❌ Grok memory gate: latest entry missing \"- Self-grade: **N/10**\"." >&2
  exit 1
fi

if ! printf '%s\n' "$ENTRY" | grep -qE '^- Banked:'; then
  echo "❌ Grok memory gate: latest entry missing \"- Banked: <node-id>\" line." >&2
  exit 1
fi

GRADE_SCORE="$(printf '%s\n' "$ENTRY" | sed -n 's/^- Self-grade: \*\*\([0-9]*\)\/10\*\*.*/\1/p' | head -1)"
BANKED_LINE="$(printf '%s\n' "$ENTRY" | sed -n 's/^- Banked: //p' | head -1)"

if [ -z "$GRADE_SCORE" ]; then
  echo "❌ Grok memory gate: could not parse self-grade score." >&2
  exit 1
fi

# Banked: n/a only allowed on 10/10
if echo "$BANKED_LINE" | grep -qiE '^n/a'; then
  if [ "$GRADE_SCORE" != "10" ]; then
    echo "❌ Grok memory gate: Banked: n/a only allowed when Self-grade is **10/10** (got ${GRADE_SCORE}/10)." >&2
    exit 1
  fi
  if ! printf '%s\n' "$ENTRY" | grep -qE '^- What cost the points: n/a'; then
    echo "❌ Grok memory gate: Banked: n/a requires \"- What cost the points: n/a\"." >&2
    exit 1
  fi
else
  if [ -z "$BANKED_LINE" ] || [ "$BANKED_LINE" = "n/a" ]; then
    echo "❌ Grok memory gate: Banked line must list node id(s), not empty." >&2
    exit 1
  fi
fi

exit 0
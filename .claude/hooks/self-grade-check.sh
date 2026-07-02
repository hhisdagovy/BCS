#!/usr/bin/env bash
# Stop hook — enforce self-grade after production work.
#
# If the last git commit changed production files (HTML/CSS/JS/Python/SQL)
# without also touching .claude/self-grades.md, and there is no uncommitted
# grade ready, block once and ask for the grade.
#
# Skips:
#   - Turns where no production commit was made (nothing to grade yet)
#   - Turns where self-grades.md has uncommitted changes (grade in progress)
#   - Commits whose message starts with chore(memory)/chore(think-bank)/fix(memory)
#     (these are the grade commits themselves and should not trigger the gate)

set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

# NOTE: BCS runs one branch per worktree (see CLAUDE.md front-door routing —
# every mutating route gets its own <agent>/<date>/<topic> worktree+branch).
# Each worktree has its own HEAD and its own working-tree .claude/self-grades.md,
# even though the .git object store is shared. So this hook must stay scoped to
# the CURRENT worktree's own branch — do NOT redirect to the main worktree
# (a prior version of this script did `cd` to the dir containing
# `git rev-parse --git-common-dir`, which silently re-checked main's HEAD from
# every other worktree/session, causing this gate to block on production
# commits made on completely unrelated branches. Fixed 2026-07-01.)

# Last commit files
last_msg="$(git log -1 --format='%s' 2>/dev/null || true)"
last_files="$(git diff-tree --no-commit-id -r --name-only HEAD 2>/dev/null || true)"

# Skip if the last commit is itself a memory/grade commit
case "$last_msg" in
  chore\(memory\)*|chore\(think-bank\)*|fix\(memory\)*|"chore: self-grade"*)
    exit 0 ;;
esac

# Does the last commit touch production files (outside .claude/)?
production_changed="$(printf '%s\n' "$last_files" | \
  grep -E '\.(html|css|js|mjs|ts|tsx|py|sql)$' | \
  grep -v '^\.claude/' | \
  head -1 || true)"

[ -z "$production_changed" ] && exit 0  # No production changes — nothing to grade

# Does the last commit or current working tree include a self-grade?
grade_in_commit="$(printf '%s\n' "$last_files" | grep 'self-grades\.md' || true)"
grade_uncommitted="$(git status --porcelain -- .claude/self-grades.md 2>/dev/null || true)"

if [ -n "$grade_in_commit" ] || [ -n "$grade_uncommitted" ]; then
  exit 0  # Grade is present — pass
fi

# Block: production work without a self-grade
reason="Self-grade gate (CLAUDE.md): the last commit changed production files without a self-grade. Required steps:
1. Append a dated entry to .claude/self-grades.md — task name, score 1–10, what cost the points, the concrete fix.
2. Add a think-bank node for any durable lesson: edit .claude/think-bank.json, then run: bash .claude/hooks/think-bank.sh build
3. Commit both files together (chore(memory): ...) — that commit passes this gate.
Do it now, then stop."

jq -n --arg r "$reason" \
  '{decision:"block", reason:$r}'

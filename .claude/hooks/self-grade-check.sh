#!/usr/bin/env bash
# Stop hook — enforce self-grade after production work.
#
# Fires when production files (HTML/CSS/JS/Python/SQL) changed this turn without a
# matching self-grade. Two paths are gated, because BCS does most interactive work
# WITHOUT committing (commit only when the user asks):
#   A) COMMITTED path — the last commit changed production files but not
#      .claude/self-grades.md (covers scheduled/agent flows that commit).
#   B) UNCOMMITTED path — the working tree has dirty production files but
#      .claude/self-grades.md is NOT dirty (covers the common interactive case:
#      "shipped a fix, ended the turn, never graded"). This is the gap that let
#      the gate miss every no-commit edit — added 2026-07-04.
#
# Skips:
#   - Turns with no production change at all (nothing to grade yet)
#   - Turns where self-grades.md has uncommitted changes (grade in progress) —
#     once the grade is sitting in the working tree it stays dirty until the user
#     commits, so this does NOT re-nag every turn of the same uncommitted batch
#   - Commits whose message starts with chore(memory)/chore(think-bank)/fix(memory)
#     (these are the grade commits themselves and should not trigger the gate)
#   - Changes confined to .claude/ (memory/think-bank edits are not production)
#
# Grok and Codex keep their own grade logs. This Claude hook only watches the
# main assistant log, but all agents write think-bank nodes through JSONL.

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

# Is there an uncommitted (staged or unstaged) self-grade in the working tree?
# If so, the grade is in progress and BOTH paths pass — a dirty self-grades.md
# means the current batch of work is being graded now.
grade_uncommitted="$(git status --porcelain -- .claude/self-grades.md 2>/dev/null || true)"
[ -n "$grade_uncommitted" ] && exit 0

# --- Path B: uncommitted production edits in the working tree ---
# Parse porcelain: strip the 2-char status + space, drop rename "old -> new"
# prefix (keep the new path), then filter to production extensions outside .claude/.
wt_production="$(git status --porcelain 2>/dev/null \
  | sed -E 's/^.. //; s/^.* -> //' \
  | grep -E '\.(html|css|js|mjs|ts|tsx|py|sql)$' \
  | grep -v '^\.claude/' \
  | head -1 || true)"

if [ -n "$wt_production" ]; then
  reason="Self-grade gate (CLAUDE.md): you changed production files this turn ($wt_production ...) without a self-grade. Before you stop:
1. Append a dated entry to .claude/self-grades.md — task name, score 1-10 across the four axes, what cost the points, the concrete fix.
2. Add a think-bank node for any durable lesson: append to .claude/think-bank.nodes.jsonl, add related .claude/think-bank.edges.jsonl links, then run: bash .claude/hooks/think-bank.sh build
Do it now, then stop. (A dirty self-grades.md is enough to pass — you do not have to commit.)"
  jq -n --arg r "$reason" '{decision:"block", reason:$r}'
  exit 0
fi

# --- Path A: last commit changed production files without a grade ---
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

# Does the last commit include a self-grade? (uncommitted case handled above)
grade_in_commit="$(printf '%s\n' "$last_files" | grep 'self-grades\.md' || true)"
[ -n "$grade_in_commit" ] && exit 0  # Grade is present — pass

# Block: committed production work without a self-grade
reason="Self-grade gate (CLAUDE.md): the last commit changed production files without a self-grade. Required steps:
1. Append a dated entry to .claude/self-grades.md — task name, score 1-10, what cost the points, the concrete fix.
2. Add a think-bank node for any durable lesson: append to .claude/think-bank.nodes.jsonl, add related .claude/think-bank.edges.jsonl links, then run: bash .claude/hooks/think-bank.sh build
3. Commit the grade + bank files after the production change (chore(memory): ...) — that clears the memory debt.
Do it now, then stop."

jq -n --arg r "$reason" \
  '{decision:"block", reason:$r}'

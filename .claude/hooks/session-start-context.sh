#!/usr/bin/env bash
# SessionStart hook — front-door reminder + distilled memory + BCS context card.
#
# Three layers, one fast injection:
#   1. Front-door routing rule (classify every request via /route).
#   2. Agent Operating Lessons (distilled lessons from prior agent runs).
#   3. BCS Context Card (tier-1 always-on rules + feature inventory + trigger index).
#      The card is ~500 tokens vs. the old full digest which exceeded the 9 KB cap.
#      Tier-2 nodes are indexed by trigger keyword — the LLM looks them up when relevant.
#
# This is the load-bearing half of the memory flywheel: lessons and context distilled
# at the end of one session are front-loaded into the next.
#
# Output is JSON; additionalContext is added to the model's context.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

reminder='FRONT DOOR (CLAUDE.md): before acting on any request, classify it via the /route skill (.claude/commands/route.md) and state the decision in one line first: route: "<request>" -> <skill/agent> (<why>). A mutating route never works on main: it runs on an isolated branch <agent>/<date>/<topic> cut from main and stops at an open PR, never auto-merged. Legal review is a weekly batch over the past week of PRs, not a per-PR gate (Rule 13). What still parks for human approval even on a branch: security/auth, compliance/legal, trading-engine or live-alert (Algo) behavior, running a migration, deploying an edge function, secrets/config.js, and anything that would push to or merge into main.'

# Pull each agent's curated Operating Lessons (skip the empty "(none yet)" stubs).
lessons="$(
  for f in .claude/agents/memory/*.md; do
    base="$(basename "$f" .md)"
    [ "$base" = "README" ] && continue
    block="$(awk '/^## Operating Lessons/{f=1;next} /^## /{f=0} f' "$f" \
      | grep -E '^[[:space:]]*-[[:space:]]' | grep -vi 'none yet' || true)"
    if [ -n "$block" ]; then
      printf '[%s]\n%s\n' "$base" "$block"
    fi
  done || true
)"

digest="$reminder"
if [ -n "$lessons" ]; then
  digest="$digest

MEMORY DIGEST — distilled Operating Lessons from prior runs. Apply these instead of re-deriving them; when you use one, say so: 'Applied from memory: <lesson>'. The main assistant's grades live in .claude/self-grades.md.
$lessons"
fi

# Operator Model — the live predictions about how the user works, so the session boots
# already anticipating. Reads the fenced block from .claude/operator-profile.md.
operator="$(awk '/<!-- OPERATOR-MODEL:START -->/{f=1;next} /<!-- OPERATOR-MODEL:END -->/{f=0} f' \
  .claude/operator-profile.md 2>/dev/null | grep -E '^[[:space:]]*-[[:space:]]' || true)"
if [ -n "$operator" ]; then
  digest="$digest

OPERATOR MODEL — live predictions about how the user (Hamza) works. Apply BEFORE he restates a preference; when you act on one say 'Predicting from operator model: <X>'. Full model + capture protocol: .claude/operator-profile.md.
$operator"
fi

# BCS Context Card — compact machine-readable onboarding (~500 tokens).
# Tier-1 rules always injected. Tier-2 trigger index tells the LLM what to look up.
# For the full node list run: bash .claude/hooks/think-bank.sh digest
think="$(bash .claude/hooks/think-bank.sh card 2>/dev/null || true)"
if [ -n "$think" ]; then
  digest="$digest

$think"
fi

# Safety cap — should not trigger now that the card replaces the full digest,
# but kept as a safeguard in case Operating Lessons grow large.
digest="$(printf '%s' "$digest" | head -c 12000)"

jq -n --arg ctx "$digest" \
  '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:$ctx}}'

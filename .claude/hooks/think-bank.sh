#!/usr/bin/env bash
# Think Bank utility — renders the knowledge graph in .claude/think-bank.json.
#
#   think-bank.sh card     -> compact machine-readable BCS context card (~500 tokens).
#                             Used by SessionStart hook for fast LLM onboarding.
#                             Tier-1 rules (always-on) + feature inventory + trigger index.
#
#   think-bank.sh build    -> regenerates visual HTML files (.claude/think-bank.html,
#                             .claude/think-bank-3d.html, think-bank.html) and also
#                             regenerates the context card. Run after editing the JSON.
#
#   think-bank.sh digest   -> full categorized text dump of all nodes (human-readable,
#                             kept for reference / debugging — not used by session hook).
#
# /think writes a node (and any edges) into think-bank.json, then runs `build`.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

DIR=".claude"
JSON="$DIR/think-bank.json"
cmd="${1:-card}"

case "$cmd" in
  card)
    [ -f "$JSON" ] || exit 0
    command -v node >/dev/null 2>&1 || { echo "node required for card"; exit 0; }
    node "$DIR/hooks/think-bank-card.mjs"
    ;;

  build)
    [ -f "$JSON" ] || { echo "no $JSON"; exit 0; }
    command -v jq >/dev/null 2>&1 || { echo "jq required for build"; exit 0; }
    # Validate JSON before rendering so a bad edit can't break the page.
    jq -e . "$JSON" >/dev/null
    command -v node >/dev/null 2>&1 || { echo "node required for build"; exit 0; }
    node "$DIR/hooks/think-bank-render.mjs"
    # Also regenerate the context card so it stays in sync with the JSON.
    node "$DIR/hooks/think-bank-card.mjs" > "$DIR/think-bank-context.md"
    echo "Context card → $DIR/think-bank-context.md"
    ;;

  digest)
    # Full dump — useful for debugging or reading the whole bank; not injected at session start.
    [ -f "$JSON" ] || exit 0
    command -v jq >/dev/null 2>&1 || exit 0
    jq -r '
      . as $root
      | "THINK BANK (graph) — full node list. Fast context card: .claude/think-bank-context.md"
      , ( $root.categories[]
          | . as $c
          | ( [ $root.nodes[] | select(.category == $c.id) ] ) as $ns
          | select(($ns | length) > 0)
          | "[" + $c.name + "]"
          , ( $ns[] as $n
              | "- [t" + ($n.tier | tostring) + "] " + $n.name + ": " + ($n.learned)
                + ( [ $root.edges[]? | select(.from == $n.id) | .rel + " " + .to ] as $out
                    | if ($out | length) > 0 then "  (links: " + ($out | join("; ")) + ")" else "" end )
            )
        )
    ' "$JSON"
    ;;

  *)
    echo "usage: think-bank.sh [card|build|digest]" >&2
    exit 1
    ;;
esac

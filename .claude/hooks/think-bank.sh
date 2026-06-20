#!/usr/bin/env bash
# Think Bank utility — renders the knowledge graph in .claude/think-bank.json.
#
#   think-bank.sh digest   -> a categorized, link-aware text digest (used by the
#                             SessionStart hook to load the bank into context).
#   think-bank.sh build    -> regenerates .claude/think-bank.data.js so the visual
#                             viewer (.claude/think-bank.html) shows the latest graph.
#
# /think writes a node (and any edges) into think-bank.json, then runs `build`.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

DIR=".claude"
JSON="$DIR/think-bank.json"
cmd="${1:-digest}"

case "$cmd" in
  build)
    [ -f "$JSON" ] || { echo "no $JSON"; exit 0; }
    command -v jq >/dev/null 2>&1 || { echo "jq required for build"; exit 0; }
    # Validate JSON before writing the viewer data so a bad edit can't break the page.
    jq -e . "$JSON" >/dev/null
    printf 'window.THINK_BANK = %s;\n' "$(cat "$JSON")" > "$DIR/think-bank.data.js"
    echo "Rebuilt $DIR/think-bank.data.js ($(jq '.nodes | length' "$JSON") nodes, $(jq '.edges | length' "$JSON") edges)"
    ;;

  digest)
    [ -f "$JSON" ] || exit 0
    command -v jq >/dev/null 2>&1 || exit 0
    jq -r '
      . as $root
      | "THINK BANK (graph) — the user'\''s standing principles, captured via /think and linked as a web. Hold these in mind before responding and apply them like Operating Lessons; when you use one, say so. Full graph: .claude/think-bank.json (open .claude/think-bank.html to see the web)."
      , ( $root.categories[]
          | . as $c
          | ( [ $root.nodes[] | select(.category == $c.id) ] ) as $ns
          | select(($ns | length) > 0)
          | "[" + $c.name + "]"
          , ( $ns[] as $n
              | "- " + $n.name + ": " + ($n.learned)
                + ( [ $root.edges[]? | select(.from == $n.id) | .rel + " " + .to ] as $out
                    | if ($out | length) > 0 then "  (links: " + ($out | join("; ")) + ")" else "" end )
            )
        )
    ' "$JSON"
    ;;

  *)
    echo "usage: think-bank.sh [digest|build]" >&2
    exit 1
    ;;
esac

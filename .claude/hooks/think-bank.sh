#!/usr/bin/env bash
# Think Bank utility — renders the knowledge graph in .claude/think-bank.json.
#
#   think-bank.sh digest   -> a categorized, link-aware text digest (used by the
#                             SessionStart hook to load the bank into context).
#   think-bank.sh build    -> regenerates .claude/think-bank.html as a self-contained
#                             static SVG graph (no JavaScript needed to view it).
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
    # Validate JSON before rendering so a bad edit can't break the page.
    jq -e . "$JSON" >/dev/null
    command -v node >/dev/null 2>&1 || { echo "node required for build"; exit 0; }
    node "$DIR/hooks/think-bank-render.mjs"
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

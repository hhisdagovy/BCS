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
#   think-bank.sh push     -> upserts local think-bank.json → Supabase (source of truth).
#                             Run after build to keep the DB in sync. Reads credentials
#                             from .env (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
#
#   think-bank.sh pull     -> fetches Supabase → updates local think-bank.json cache,
#                             then rebuilds viewers. Use to pick up remote changes.
#
#   think-bank.sh digest   -> full categorized text dump of all nodes (human-readable,
#                             kept for reference / debugging — not used by session hook).
#
#   think-bank.sh heal     -> append hub edges for any unlinked active nodes, then build.
#                             Use after multi-PR merges leave temporary islands.
#
# /think writes a node (and any edges) into think-bank.json, then runs `build` + `push`.
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}"

DIR=".claude"
JSON="$DIR/think-bank.json"
cmd="${1:-card}"

# Build the generated think-bank.json from the append-only JSONL sources. Every reader
# runs this first, so a fresh clone — which has the committed JSONL but not the gitignored
# think-bank.json — still works.
assemble_json() {
  command -v node >/dev/null 2>&1 || { echo "node required for think-bank"; return 0; }
  node "$DIR/hooks/think-bank-assemble.mjs" >/dev/null
}

case "$cmd" in
  assemble)
    assemble_json
    echo "assembled $JSON from JSONL sources"
    ;;

  card)
    assemble_json
    [ -f "$JSON" ] || exit 0
    command -v node >/dev/null 2>&1 || { echo "node required for card"; exit 0; }
    node "$DIR/hooks/think-bank-card.mjs"
    ;;

  build)
    assemble_json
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

  push)
    assemble_json
    [ -f "$JSON" ] || { echo "no $JSON"; exit 0; }
    command -v node >/dev/null 2>&1 || { echo "node required for push"; exit 0; }
    node "scripts/think-bank-push.mjs" "${@:2}"
    ;;

  pull)
    command -v node >/dev/null 2>&1 || { echo "node required for pull"; exit 0; }
    node "scripts/think-bank-pull.mjs" "${@:2}"
    ;;

  digest)
    # Full dump — useful for debugging or reading the whole bank; not injected at session start.
    assemble_json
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

  heal)
    command -v node >/dev/null 2>&1 || { echo "node required for heal"; exit 1; }
    node "scripts/think-bank-ensure-links.mjs" --write
    assemble_json
    [ -f "$JSON" ] || { echo "no $JSON"; exit 0; }
    command -v node >/dev/null 2>&1 || exit 0
    node "$DIR/hooks/think-bank-render.mjs"
    node "$DIR/hooks/think-bank-card.mjs" > "$DIR/think-bank-context.md"
    echo "Healed + rebuilt context card → $DIR/think-bank-context.md"
    ;;

  *)
    echo "usage: think-bank.sh [assemble|card|build|push|pull|digest|heal]" >&2
    exit 1
    ;;
esac

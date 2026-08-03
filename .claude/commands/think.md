# /think — Add a thought to the knowledge-web think bank

Capture a durable thought as a **named node** in the think-bank knowledge graph, so it is
held in mind **before responding** in this and every future conversation. The bank is a
web: nodes are thoughts, edges link related thoughts, categories cluster them. Two streams
feed it — this skill (the user's standing principles) and self-grading (durable lessons).
View it as a graph by opening `.claude/think-bank.html`.

**Storage is append-only JSONL** (collision-resistant — many parallel sessions write it):
nodes → append one line to `.claude/think-bank.nodes.jsonl`, edges → one line to
`.claude/think-bank.edges.jsonl`, categories → `.claude/think-bank.categories.jsonl`.
`.claude/think-bank.json` is a **generated artifact** (gitignored), assembled from these by
`build`. **Never edit `think-bank.json` directly** — append a line to the JSONL. One node
per line, compact (no internal newlines), so git's `union` merge keeps concurrent appends
from every branch instead of mangling the file.

```
something worth keeping ──[/think: name it, categorize it, link it]──► append a line to think-bank.nodes.jsonl ──[build assembles + renders]──► viewer + ──[SessionStart hook]──► every future session
```

## How it works

1. **Find the thought.** If the user passed text after `/think`, that is it. Otherwise
   pull the **one** durable idea from their recent message: a preference, principle, or
   standing rule. Ignore one-off task mechanics.
2. **Shape the node.** Distill it into the schema below: a short `name`, the `category`
   it belongs to, `learned` (what to do, in my own words), and `context` (where it came
   from). Add `tags`, `confidence`, and dates.
3. **Dedupe.** Read `.claude/think-bank.nodes.jsonl` (or `bash .claude/hooks/think-bank.sh
   assemble` then read `think-bank.json`). If a node already covers it, **sharpen the
   existing node** — append an updated line with the same `id` and a newer `updated` date;
   the assembler keeps the newest by id, so the old line is superseded, not duplicated.
4. **Link it (this is the web).** Append an edge line to `.claude/think-bank.edges.jsonl`
   for every related existing node so the thought is not an island. Pick a `rel` that reads
   as a sentence: `leads-to`, `complements`, `supports`, `refines`, `relates-to`,
   `example-of`, `contradicts`, `sibling`, `organizes`.
5. **Build + push + confirm.** Run `bash .claude/hooks/think-bank.sh build` (assembles the
   JSONL → think-bank.json, then renders), then `bash .claude/hooks/think-bank.sh push` to
   sync to Supabase. Echo the node name and its links in one line so the user can correct it.
   Always add ≥1 edge to a stable main-web node (copy ids from the JSONL). If a multi-PR
   merge leaves islands, run `bash .claude/hooks/think-bank.sh heal`. Connectivity debt is
   soft in CI (does not block product ship); undefined categories and missing fields still
   hard-fail.

## Node schema (one compact line in `think-bank.nodes.jsonl`)

```json
{
  "id": "kebab-case-stable-id",
  "name": "Short title shown on the node",
  "category": "design | copy | process | comms | product | legal | security | meta",
  "source": "/think | self-grade | agent-lesson | codex-self-grade",
  "learned": "What to do next time, stated as a reusable rule.",
  "context": "Where this came from: the moment, page, or self-grade.",
  "tags": ["short", "keywords"],
  "confidence": "high | medium | low",
  "created": "YYYY-MM-DD",
  "updated": "YYYY-MM-DD"
}
```

The JSON above is shown pretty for readability — when appending, write it as **one line**
(`JSON.stringify(node)`), no internal newlines.

Edge: append `{"from":"<id>","to":"<id>","rel":"<relation>"}` as one line in
`think-bank.edges.jsonl`. Add a new `category` (one line `{"id","name","color"}` in
`think-bank.categories.jsonl`) only when a thought genuinely fits none of the existing ones.

### Retiring bad history without rewriting it

JSONL stays append-only even when a node or edge is wrong. Retire the active record by
appending a newer line with the same identity and `"active":false`, plus `updated` and a
plain `reason`. For a superseded node, also set `supersededBy` to the canonical node id.
The assembler removes retired records from the active graph while preserving the source
history and reporting retirement counts in System Health.

```json
{"from":"old-id","to":"target-id","rel":"supports","active":false,"updated":"YYYY-MM-DD","reason":"Replaced by the canonical edge."}
{"id":"old-node","active":false,"updated":"YYYY-MM-DD","supersededBy":"canonical-node","reason":"Duplicate lesson."}
```

Never add a placeholder node solely to make an invalid edge resolve. Never edit or delete
the old JSONL line. Append the retirement event and, when the relationship still matters,
append the corrected edge using ids copied from `think-bank.nodes.jsonl`.

## Self-grading feeds the bank too

Self-grading is a first-class source, not a separate silo. Whenever the Self-Grading
Protocol promotes a durable, reusable lesson (main assistant in `.claude/self-grades.md`,
an agent in its `Operating Lessons`, or **Codex in `.claude/codex/codex-self-grades.md`**),
also add it here as a node with `"source": "self-grade"` (or `"agent-lesson"`, or
`"codex-self-grade"`), categorized and linked. Every AI that works on this site feeds this
one web — the bank is the shared brain. The goal is one connected web that holds as much
durable knowledge as possible, not separate disconnected lists. Keep each self-grade prose in
its own log too; the bank is the cross-cutting graph view.

## What belongs (durable signal, richly connected)

| Add a node | Skip it |
|---|---|
| A taste/design preference | A one-off value for one card |
| A standing rule or recurring lesson | A transient instruction already being executed |
| A self-grade lesson worth reusing | A fact already in CLAUDE.md (link to it, do not copy) |
| How the user wants me to think or talk | Secrets, API keys, or personal data (never) |

## Why it persists

`.claude/hooks/think-bank.sh digest` renders the graph (categorized, with links) and the
SessionStart hook injects it into every session next to the Operating Lessons digest.
`build` regenerates `.claude/think-bank.html` as a self-contained static SVG graph
(via `think-bank-render.mjs`), so it renders with no JavaScript and shows in any file
preview or sandboxed webview. Everything is committed, so it survives the ephemeral container.

## Usage

```
/think                        ← distill and bank the thought from my last message
/think dense layouts only     ← bank this exact point, distilled and linked
```

## Rules

- One well-formed node per call, linked to its neighbors. A pile of unlinked nodes is not a web.
- Quality and connection over raw volume; still, prefer to capture rather than lose a real lesson.
- Never store secrets, keys, or personal data.
- Keep `name` and `learned` general and reusable, not task-scoped.
- Run `build` after editing, then `push` so Supabase (the source of truth) stays in sync.

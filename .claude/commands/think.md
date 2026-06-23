# /think — Add a thought to the knowledge-web think bank

Capture a durable thought as a **named node** in the think-bank knowledge graph
(`.claude/think-bank.json`), so it is held in mind **before responding** in this and
every future conversation. The bank is a web: nodes are thoughts, edges link related
thoughts, categories cluster them. Two streams feed it — this skill (the user's
standing principles) and self-grading (durable lessons). View it as a graph by opening
`.claude/think-bank.html`.

```
something worth keeping ──[/think: name it, categorize it, link it]──► think-bank.json ──[build]──► viewer + ──[SessionStart hook]──► every future session
```

## How it works

1. **Find the thought.** If the user passed text after `/think`, that is it. Otherwise
   pull the **one** durable idea from their recent message: a preference, principle, or
   standing rule. Ignore one-off task mechanics.
2. **Shape the node.** Distill it into the schema below: a short `name`, the `category`
   it belongs to, `learned` (what to do, in my own words), and `context` (where it came
   from). Add `tags`, `confidence`, and dates.
3. **Dedupe.** Read `think-bank.json`. If a node already covers it, sharpen that node
   instead of adding a near-duplicate.
4. **Link it (this is the web).** Add an edge to every related existing node so the
   thought is not an island. Pick a `rel` that reads as a sentence: `leads-to`,
   `complements`, `supports`, `refines`, `relates-to`, `example-of`, `contradicts`,
   `sibling`, `organizes`.
5. **Build + push + confirm.** Run `bash .claude/hooks/think-bank.sh build` to refresh
   viewer data, then `bash .claude/hooks/think-bank.sh push` to sync to Supabase (the
   source of truth). Echo the node name and its links in one line so the user can correct it.

## Node schema (one object in `nodes[]`)

```json
{
  "id": "kebab-case-stable-id",
  "name": "Short title shown on the node",
  "category": "design | copy | process | comms | product | legal | security | meta",
  "source": "/think | self-grade | agent-lesson",
  "learned": "What to do next time, stated as a reusable rule.",
  "context": "Where this came from: the moment, page, or self-grade.",
  "tags": ["short", "keywords"],
  "confidence": "high | medium | low",
  "created": "YYYY-MM-DD",
  "updated": "YYYY-MM-DD"
}
```

Edge: `{ "from": "<id>", "to": "<id>", "rel": "<relation>" }` in `edges[]`.
Add a new `category` (with an `id`, `name`, and hex `color`) only when a thought
genuinely fits none of the existing eight.

## Self-grading feeds the bank too

Self-grading is a first-class source, not a separate silo. Whenever the Self-Grading
Protocol promotes a durable, reusable lesson (main assistant in `.claude/self-grades.md`,
or an agent in its `Operating Lessons`), also add it here as a node with
`"source": "self-grade"` (or `"agent-lesson"`), categorized and linked. The goal is one
connected web that holds as much durable knowledge as possible, not three disconnected
lists. Keep self-grade prose in its own log too; the bank is the cross-cutting graph view.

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

---
name: think
description: Deliberately capture a durable thought or lesson as a node (and links) in the shared BCS think bank. Use when the user explicitly wants to bank something, or when a self-grade surfaces a reusable rule. Part of the core cross-AI memory system.
---

# /think — Add to the shared think bank (for Grok)

The think bank is the one shared brain that all AIs (Claude, Codex, Grok) write to and read from. Nodes are durable lessons. Edges connect them.

**Storage is append-only JSONL** for safe concurrent writes across branches:
- Nodes: `.claude/think-bank.nodes.jsonl` (one compact JSON object per line)
- Edges: `.claude/think-bank.edges.jsonl`
- Never edit the generated `.claude/think-bank.json` directly.

After writing nodes/edges you must run `bash .claude/hooks/think-bank.sh build` (reassembles the graph + updates the context card that everyone scans at session start).

## Node schema (write as a single line, no internal newlines)

```json
{"id":"kebab-case-stable-id","name":"Short title","category":"design|copy|process|comms|product|legal|security|meta","source":"grok-self-grade","learned":"What to do next time as a reusable rule.","context":"Where this came from.","tags":["keyword1","keyword2"],"confidence":"high","created":"2026-06-27","updated":"2026-06-27"}
```

## When to use /think

- User explicitly says "/think ..." or "bank this" or "remember that..."
- During/after self-grade, a clear reusable lesson emerged that is not already covered well.
- A standing preference, gotcha, or pattern that future runs should follow.

## How to execute

1. Distill the thought into the schema above.
   - `id` should be stable and kebab-case.
   - `source` must be `"grok-self-grade"` (or "grok" if not from a grade).
   - Choose an existing category or add one only if truly new.
   - `learned` must be actionable ("Do X instead of Y").
2. If the node already exists with similar meaning, **sharpen it** instead of duplicating: append a new line with the same `id` but newer `updated` date. The assembler keeps the latest.
3. Append the node line:
   ```
   echo '<the single-line json>' >> .claude/think-bank.nodes.jsonl
   ```
4. Add edges where useful (one per line):
   ```
   echo '{"from":"this-id","to":"related-id","rel":"refines"}' >> .claude/think-bank.edges.jsonl
   ```
   Good rel values: refines, complements, supports, leads-to, example-of, relates-to, contradicts, sibling.
5. Run the build:
   ```
   bash .claude/hooks/think-bank.sh build
   ```
6. Report back the id of what was banked and any links.

Self-grades **must** produce ≥1 think-bank node in the same turn unless grade is 10/10 with n/a cost and zero new gotchas (see `bcs` protocol + nodes `always-bank-every-self-grade`, `grok-bank-on-every-grade`).

## Example (what you would actually run)

```
echo '{"id":"dense-text-bias","name":"Default to smaller text and tighter density","category":"design","source":"grok-self-grade","learned":"The user dislikes decorative icons and large text. Prefer compact, dense layouts using the existing token scale. Empty space reads as unfinished.","context":"Repeated feedback on visual work across multiple pages.","tags":["density","typography"],"confidence":"high","created":"2026-06-27","updated":"2026-06-27"}' >> .claude/think-bank.nodes.jsonl
```

Then build.

This is how Grok contributes to the single shared memory that keeps every AI on the same page.
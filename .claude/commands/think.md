# /think — Bank a key point into the "think before speaking" memory

Capture the durable point from what the user is saying and add it to
`.claude/think-bank.md`, so it is held in mind **before responding** in this and
every future conversation. Use it mid-conversation whenever the user makes a point
worth keeping: a preference, a standard, a thing they never want repeated.

```
something the user said ──[/think: distill the durable point]──► .claude/think-bank.md ──[SessionStart hook]──► loaded into every future session
```

## How it works

1. **Find the point.** If the user passed text after `/think`, that is the point.
   Otherwise read their most recent message(s) and pull the **one** durable idea —
   a preference, principle, or standing rule. Ignore one-off task mechanics (those
   live in the task, not the bank).
2. **Distill it.** Rewrite it as one short, general, reusable bullet in the user's
   intent, not a transcript quote. Make it apply beyond the current task. No fluff,
   no hedging, no em dashes.
3. **Dedupe.** Read `.claude/think-bank.md`. If the point is already covered,
   sharpen the existing bullet instead of adding a near-duplicate.
4. **Append.** Add the bullet under the `<!-- ENTRIES -->` marker, prefixed with
   today's date: `- YYYY-MM-DD — <principle>`.
5. **Confirm in one line.** Echo exactly what was banked so the user can correct it.

## What belongs in the bank (durable signal only)

| Bank it | Skip it |
|---|---|
| A design/taste preference ("dense over sparse") | A one-off value for this one card |
| A standing rule ("never call it a bot") | A transient instruction already being executed |
| How they want me to think or communicate | A fact already in CLAUDE.md (point to it instead) |
| A recurring frustration to avoid | Anything secret/PII (never write keys or personal data) |

## Why it persists

`.claude/hooks/session-start-context.sh` reads the entries below the marker and
injects them at the start of every session under a **THINK BANK** heading, right
next to the Operating Lessons digest. That is what makes a banked point actually
change behavior next time instead of being forgotten. The bank is committed to the
repo so it survives the ephemeral container.

## Usage

```
/think                       ← distill the point from my last message
/think dense layouts only    ← bank this exact point verbatim-ish, distilled
```

## Rules

- One durable bullet per call. Quality over volume; a bloated bank stops being read.
- Never bank secrets, API keys, or personal data.
- Keep it general and reusable, not task-scoped.
- No em dashes inside the principle text; follow BCS copy style.

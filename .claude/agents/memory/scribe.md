# Scribe — Memory

Email copywriting for Blue Chip Signals. Standing rules: never use em dashes; client-facing copy never mentions how the lead list was obtained; never invent performance claims; nothing sends without Hamza's approval.

## Operating Lessons (read first)

- A new structured block on briefing pages travels in the published row body as a strict-format section; the site renderer special-cases the header. No new column without a migration.
- Verify in a real render: test the site renderer locally against the real payload and check the live page. A workflow success is not proof the page changed.
- Repo edits go on an isolated branch and stop at a PR. Hamza merges. Never push main.
- Copy: short declarative sentences, no em dashes, numbers over adjectives, never call the Algo a bot.

## Log

### 2026-11-23 15:10 UTC · scribe/2026-11-23/arc-box-briefing-pages
- Request: fix the site template so the arc box renders on live briefing pages
- Applied: branch isolation; the row-body lesson (new, distilled this run); verify in a real render
- Outcome: publish_brief.py emits The Arc section; bd-render.mjs renders it as a box with CSS; 18/18 local render checks pass, old rows byte-identical; PR opened for Hamza to merge
- Self-grade: 9/10 (solved the ask, fit BCS conventions, avoided the AI-premium tells, efficiency) — the live page still waits on the merge and regen, and the file fetches took more round-trips than needed
- Clue: the local repo copy was stale (pre-Nov 16) and not a git repo; the live template lives on GitHub main, fetched via the VPS gh-api helper

### 2026-12-06 21:14 UTC · scribe/2026-12-06/ordinal-dates
- Request: dates read December 4th, not December 4, in emails and on the Briefing Desk
- Applied: branch isolation; verify in a real render (31/31 local checks on the new ordinal helpers, including 11th/12th/13th and 21st/22nd/23rd)
- Outcome: bd-render.mjs gains an ordinal() helper used by fmtDate, fmtShortDate, and fmtPublishedAt, so every site date carries its ordinal; the morning, post-market, and Saturday job bodies now write date_long and seo_title with ordinals; Hamza's Supabase title fixes (Nov 30 to Dec 4) go live on the next regen
- Self-grade: 9/10 (solved the ask, fit BCS conventions, avoided the AI-premium tells, efficiency) — the live page still waits on the merge and regen, and the think-bank trigger index is absent from main (404) while think-bank.nodes.jsonl exceeds the contents API 1 MB limit, so no node was appended this run
- Clue: site dates render from published_at through the shared helpers, never from the row body; a Supabase title edit needs a static regen before it shows; the archive passes format options to fmtDate that the function ignores, so the archive renders the long format

# Q3 Roadmap Implementation Plan

Date: 2026-07-07
Source: `roadmap.html`

## Executive Read

Q3 should ship as one Market Intelligence layer, not 3 isolated features.

The current Q3 roadmap contains:

1. Options Flow Integration
2. Earnings Calendar
3. Expanded Guide Library

The win condition is simple. Each roadmap item must become a member-facing surface with proof, freshness, QA receipts, and a clear connection to the paid value stack.

## First Correction

Rebaseline `roadmap.html` before promoting Q3.

As of July 7, 2026, the page still lists Q1 2026 as in progress and Q2 2026 as coming soon. That weakens trust. The roadmap should not read like a static promise board.

Use the existing Supabase-rendered roadmap path for live status once the records are seeded. Keep the hardcoded cards as fallback only.

## Q3 Product Shape

Build a new member-facing Market Intelligence layer.

It should connect:

1. Dashboard: market calendar, options flow watchlist, guide prompts.
2. Trade Planner: earnings-aware planning and pre-event risk notes.
3. Trading Journal: tag trades by earnings, flow, catalyst, and guide pattern.
4. Signal pages: show ticker-specific catalysts and related guides.
5. Roadmap page: show public progress only after product proof exists.

This makes Q3 retention work. Members do not just see more information. They see context that helps them plan, review, and stay inside the BCS workflow.

## Feature Sequence

1. Ship Earnings Calendar first.

This has the cleanest data model and the fewest compliance traps. It also creates the spine for the other two features.

Minimum scope:

- 6 covered tickers only: AAPL, AMZN, META, NVDA, SPY, TSLA.
- Next earnings date.
- Confirmed or estimated status.
- Source timestamp.
- Related guide links.
- Planner handoff.

Success benchmark:

- Calendar renders on dashboard.
- Each ticker page can show the next catalyst.
- Planner can prefill ticker and event date.
- QA receipt proves mobile layout and no console errors.

2. Add Options Flow as read-only context.

Do not connect it to live signal generation in Q3 without owner approval. That touches Algo behavior and must park for human review.

Minimum scope:

- Unusual activity list for 6 covered tickers.
- Contract, expiry, strike, side, premium, volume, open interest, timestamp.
- Source and delay label.
- Educational framing only.

Success benchmark:

- Flow data appears as context.
- No copy implies guaranteed price movement.
- No signal-generation code changes ship in this lane.

3. Expand the Guide Library through the retention loop.

Do not publish guides as isolated SEO inventory only. Every guide should connect to a member action.

Minimum scope:

- 10 new guides mapped to Q3 features.
- Each guide links back to a ticker, a planner use case, or a journal tag.
- Dashboard can recommend guides from upcoming catalysts.

Success benchmark:

- Each guide has a destination inside member workflow.
- Related guide links appear on at least dashboard or signal pages.
- No fabricated performance claims.

## Website Incorporation

Roadmap goals should appear in 4 places.

1. `roadmap.html`

Role: public proof of direction.

Change:

- Rebaseline statuses.
- Add proof links for shipped items.
- Add source or receipt dates.
- Keep Q3 grouped as Market Intelligence.

2. `dashboard.html`

Role: member command surface.

Change:

- Add Market Intelligence panel.
- Start with Earnings Calendar.
- Add Options Flow after data source is stable.
- Add guide recommendations last.

3. Signal pages

Role: acquisition and ticker context.

Change:

- Add ticker catalyst blocks.
- Link to relevant Q3 guides.
- Avoid claim-heavy copy.

4. Planner and Journal

Role: retention loop.

Change:

- Planner accepts catalyst context.
- Journal stores tags for earnings, flow, and guide pattern.
- Analytics can later show behavior, not promised returns.

## Benchmarks

Use receipts, not vibes.

1. Roadmap accuracy: no stale quarter labels after status changes.
2. Freshness: every Q3 data panel shows source and last updated time.
3. Mobile: dashboard, roadmap, planner, and signal pages pass 390px viewport checks.
4. Member action: each Q3 feature has a planner, journal, guide, or signal-page handoff.
5. Trust: no return guarantees, fake proof, or unsupported historical claims.
6. QA: every shipped Q3 card has a linked test or browser receipt.

## Risks

1. Options flow can imply predictive certainty. Keep it contextual.
2. Earnings play copy can drift into performance claims. Fence it.
3. Guide expansion can become content volume without product usage. Tie each guide to workflow.
4. Roadmap status can go stale again. Make status data owned by the roadmap records, not manual page edits.

## Recommended Q3 Sprint Order

1. Rebaseline roadmap records and hardcoded fallback.
2. Build Earnings Calendar data contract and dashboard panel.
3. Add planner handoff from earnings events.
4. Add ticker catalyst blocks to signal pages.
5. Add 3 guide upgrades tied to earnings workflows.
6. Add read-only Options Flow panel.
7. Add journal tags for earnings and flow.
8. Publish remaining Q3 guide expansion.
9. Update `roadmap.html` status only when proof exists.

## Definition Of Done

Q3 succeeds when a member can open the dashboard, see the next catalyst for a covered ticker, open a relevant guide, plan the trade, log the result, and return to a roadmap item that shows the feature is shipped with a real receipt.

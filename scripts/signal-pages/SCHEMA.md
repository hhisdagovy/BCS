# Signal page content contract

Phase 1 of Rank's signal page template, December 18th, 2026. One shell and
one static generator will serve twelve pages. This file is what each symbol
must supply so those twelve pages stay twelve distinct pages, and
`validate.mjs` enforces it at build time.

The core rule: remove the ticker, the company name, the logo, and the
numbers from a finished page. If the remaining copy could describe another
channel without becoming false, the page fails and does not ship. The
validator runs that test literally, sentence by sentence, so a ticker swap
cannot slip through by accident or by deadline.

## Where things live

- Content: `scripts/signal-pages/content/<ticker>.json`, one file per
  symbol. Content can't live under `pages/`, because the artifact build
  copies that whole tree to bcs.ad, editor notes and all.
- `content/_template.json` is the empty skeleton. The validator skips
  underscore files, and it rejects the skeleton itself if anyone feeds it
  in, since every field is null.
- Generated HTML gets committed, the same as briefings. Prototypes are META
  and MSFT only, and MSFT gets no sitemap line, no trailing-slash mirror,
  and no nav entry until the prototypes earn approval on a phone.

## Who owns what

Three owners, and the split is the whole design.

- **Rank (content file):** everything that's true of this symbol in
  particular and changes only when the symbol or the engine does. No
  numbers that go stale, ever.
- **Generator (data):** status, sizing sample, briefing links, and record
  numbers if they're ever approved. The generator reads production and the
  ledger at build time, so nothing Rank writes can rot.
- **Shell (shared):** layout, nav, footer, how alerts arrive, what an alert
  contains, risk and legal language, the methodology link, the post-call
  CTA, canonical and Open Graph plumbing, WebPage and FAQPage schema, and
  the title pattern. These describe Blue Chip Signals, not the symbol, so
  repeating them is honest.

Unknown fields fail validation. That's deliberate: it's how a `status` or
`record` field can't sneak back into a content file.

## The title, settled

The shell fixes the title as `{TICKER} Options Trading Signals | Blue Chip
Signals`, and the H1 follows the same pattern. A consistent title is a
navigation promise, not marketing copy, and it matches what the six live
pages already do. Differentiation belongs in the description, the hero
line, and the body, where the validator can actually check it. A shadow
page keeps the same title, since the title claims signals exist, not that
the channel is for sale; the shadow module and the status badge carry that
truth where a reader will see it.

## Content fields

Limits are characters unless noted. Everything is required except
`logo.display`, `related[].label` on ticker links, and `modules`.

### Identity

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `ticker` | string | one of the twelve | SPY, TSLA, AAPL, AMZN, META, NVDA, MSFT, SPCX, GOOGL, TSM, CRM, AMD. |
| `slug` | string | `{ticker}-signal`, lowercase | Checked exactly, so URLs can't drift. |
| `name` | string | 2 to 60 | The name a reader uses, like SpaceX for SPCX. |
| `about.type` | enum | `Corporation` or `InvestmentFund` | SPY is the fund. SPCX must be Corporation. |
| `about.name` | string | 2 to 80 | Legal name for schema. SPCX must say SpaceX. |
| `about.tickerSymbol` | string | `EXCHANGE:TICKER` | For example `NASDAQ:META`. |
| `about.url` | string | https | The company's own site. |
| `logo.src` | string | under `assets/logos/`, must exist | All twelve already exist there. No Font Awesome brand icons. |
| `logo.display` | enum, optional | `standard`, `square`, `wide`, `invert` | Drives optical sizing in the hero, where the logo replaces the ticker, and in the channel card avatar. A solid square mark like Microsoft's four panes runs smaller than an airy mark, so `square`, with air and a soft glow and nothing around it. Logos never get a frame, a matte, or a tile. SPCX.png is a wide wordmark, so `wide`. |
| `accent` | string | `#rrggbb` | The page's one accent color. |
| `glow` | string | `rgba(...)` | The accent at low alpha, kept in sync here instead of a second manifest. |

### SEO and hero

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `seo.description` | string | 90 to 170, unique | Meta description. It must be about this symbol, not the service in general. |
| `seo.schemaDescription` | string | 40 to 140, shorter than the description, unique | JSON-LD description. |
| `hero.badgeLabel` | string | 2 to 40 | Short label beside the logo. |
| `hero.line` | string | 20 to 110, unique | The channel-specific line. SPY can talk about same-day index exposure; AMD can't borrow that sentence. |
| `hero.description` | string | 120 to 400, unique | What the channel trades and how it behaves, in plain terms. |
| `hero.source.label` / `.url` | string | 2 to 60 / https | Investor relations or equivalent primary source. |

The shell drops two things the current pages carry. The `sp-strategy`
indicator cards go entirely, since they're the thinnest clone copy on the
site and the setups say the true version better. The phone carries the channel's latest
closed trade, loaded in the browser from the public ledger snapshot with a
database fallback for quiet channels. Content files never carry that trade.
Selection is newest closed trade only, so a loss can't be skipped, and
money renders only when both premiums are real recorded quotes.

### Contract shape

General terms only, and these fields may repeat across channels, because
weekly Friday contracts really are the same fact on several pages. The
duplicate scan skips them; every other scan still reads them.

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `contract.holding` | enum | `same-day` or `overnight` | Drives the fit copy checks and gates the 0DTE module. |
| `contract.shape` | string | 8 to 140 | Same-day or weekly, which expiry. |
| `contract.entryDays` | string | 8 to 140 | Usual entry days, in words a prospect understands. |
| `contract.moneyness` | string | 8 to 140 | In the money, at the money, stated generally. No strike geometry. |
| `contract.forceClose` | string | 8 to 140 | The force-close rule where one applies. |

### Drivers, setups, and fit

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `drivers` | array | 3 to 5, unique | Why this symbol behaves differently. Fewer true cards beat six padded ones. |
| `drivers[].title` / `.body` | string | 3 to 50 / 80 to 360 | Liquidity, volatility character, event sensitivity, gap behavior, the mistake this name punishes. Generic titles survive only when the body proves the point for this symbol. |
| `setupsIntro` | string | 40 to 240, unique | One line framing the setups below. |
| `setups` | array | 1 to 6, variable on purpose | The setups the engine actually trades on this name. A channel with two setups shows two. |
| `setups[].name` | string | 3 to 60 | Named for that symbol where the truth allows. |
| `setups[].body` | string | 160 to 700, unique | One paragraph: what the engine looks for, at a high level. No sentence may let anyone reconstruct an entry rule. |
| `setups[].contract` / `.risk` | string | 10 to 160 / 10 to 200 | The only two rows a setup shows. There is no trigger row and there never will be. |
| `nonSetups` | string | 60 to 400, unique, required | The honest negative space, the way TSLA says there's no separate earnings setup. Required because it's the cheapest credibility on the page. |
| `fit.attention` | string | 80 to 400, unique | Volatility and attention the channel demands, in real terms. |
| `fit.skip` | string | 60 to 400, unique | Who should probably skip it. Say it plainly. |

Sizing numbers aren't in `fit`, on purpose. The generator supplies the
typical contract cost with its window and sample size (see the data
contract), and Rank's copy frames the decision without typing a dollar
figure that will be wrong by February.

### FAQ and related links

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `faq` | array | 2 to 4 | Questions a prospect would actually ask. |
| `faq[].q` / `.a` | string | 12 to 140 / 80 to 600 | The shell builds FAQPage schema from these exact strings, so visible and schema can't diverge. |
| `faq[].symbolSpecific` | boolean | at least half true, at least two | Why SPY is same-day, why NVDA is in shadow: that's the bar. Generic service questions may repeat across pages; symbol-specific ones may not. |
| `related` | array | 2 or 3 | Curated, not a directory dump. The nav carries the full list. |
| `related[].kind` | enum | `ticker` or `guide` | Ticker refs must be a known channel and never the page itself. Guide refs must be a real `pages/guides/*.html` file. |
| `related[].ref` / `.label` / `.reason` | string | label required for guides, reason 30 to 200, unique | The reason is the point. A link without a reason is filler. |

### The close

| Field | Type | Limits | Guidance |
|---|---|---|---|
| `close.punchline` | string | 20 to 90, one sentence, unique | The single sentence under the closing headline, and the only copy the demo band carries besides its button. It says what this channel is like, in words that would turn false on another channel. No numbers, no promises, nothing that sells, because the headline and the button already do that job. |

The punch line stays required in shadow, where it doesn't render. A shadow
close uses the shell's sentence about the live channels instead, since a
line celebrating a channel nobody can buy would read as a tease. Keeping
the field filled means a promotion never waits on a copy edit, and the
status guard reads the line either way, so it can't quietly claim the
channel is live.

One warning that matters: the current TSLA and SPY FAQs hand-type record
numbers, and they're already stale. The validator rejects record and
sizing numbers in content, so the record FAQ either disappears or the
generator injects its numbers under the data contract below.

### Optional modules

The template supports these without requiring them, which is how pages stay
structurally consistent without reading like clones. Each module is
`{title, body}` with title 3 to 70 and body 100 to 700, unique copy.

- `modules.zeroDte`: same-day expiry explained. Only valid when
  `contract.holding` is `same-day`.
- `modules.shadow`: shadow status and the promotion standard, without
  promising a date. Required by the status guard whenever production says
  the channel isn't live, and forbidden when it is.
- `modules.earnings`: earnings or major-event behavior, only where the
  engine has a real, publishable rule.
- `modules.identityNote`: for SPCX especially. SPCX is SpaceX, uses the
  white X mark, and is never an S&P 500 ETF. The validator bans positive
  ETF claims while allowing "SPCX is not an ETF," since that sentence is
  exactly what the note should say.

A guide link isn't a module. It goes in `related` with kind `guide`, where
the validator can prove the guide exists.

## Generator data contract

The generator fetches these at build time and fails closed, writing nothing,
when a source is unreachable or stale. Content files never see them.

### Status

Source: the `mode` field in production engine verdicts on the VPS, which
covers all twenty symbols and stays fresh. Values are `live`, `demoted`,
and `shadow_only`. The generator passes mode into `validateStatus()`, so a
demotion can't leave a page selling a shadow channel, and an unknown mode
stops the build instead of guessing. NVDA is `demoted` today, which the
guard handles without any NVDA-specific code.

Production and the record can disagree, and BABA is the case that proved it.
Production says `demoted`, and Forge found no demotion on record and no
closed live row on December 18th, 2026. `data/status.json` still says
exactly what production said, because editing the snapshot would hide the
discrepancy and the next fetch would overwrite it anyway.
`data/status-overrides.json` carries the narrower claim: how the pages may
describe the symbol, why, and when someone checked. `status.mjs` applies it
for the generator and the validator alike, and an override only applies to
the source value it was written for. If production moves, the build stops
and asks for a review. The validator also rejects a demotion story about a
shadow-only page's own company, while leaving references to Nvidia's real
demotion alone.

### Shadow trades: a committed snapshot, and how it refreshes

Shadow trades never enter the public ledger. The ledger table has no shadow
flag, and the engine records shadow trades only in the production trade
logs, so a shadow plaque can't fill itself at runtime the way a live one
does. `data/shadow-trades.json` is the source instead: a dated snapshot in
the same spirit as `data/sizing.json`, holding the latest closed shadow
trade per shadow symbol, win or lose. The generator bakes one symbol's
trade into that symbol's page, and `signal-latest-trade.mjs` reads only
that on a shadow page. There's no fall-through to the live sources, on
purpose. The old fallback found NVDA's September live put reversal and
stood it under copy saying the engine refuses put reversals. A shadow
symbol missing from the snapshot gets the quiet state, never somebody
else's history.

The plaque labels itself before it shows a number: "Latest shadow trade" in
the kicker and one short "Not for sale · No alerts" line under it, because
shadow honesty can't live only in a footnote. Everything that explains the
trade sits in the notes at the foot of the page instead, live and shadow
alike: Forge's framing, recorded quotes rather than fills, nobody traded
it, which line actually drew, what targets do and don't claim, and the
snapshot date so a stale snapshot looks stale. The plan levels stay on the
plaque, since they're a trade fact. A premium derived from a quote too
wide for a clean midpoint carries `estimate_midpoint` in the snapshot, the
figure itself prints with a small est. marker on the line, and the notes
carry the explanation. COIN's December 17th exit is the first
case, and the check runs on the kind rather than the symbol, so the next
wide quote gets labeled without anyone remembering to.

Targets appear as the plan the engine set at entry, and nowhere else, on
shadow and live plaques alike. Four of the first nine shadow trades
registered a first-target hit on a print that never reached the printed
target, for an internal reason that can't go public, and the live rows
carry the same kind of stamp. So the snapshot has no hit stamps, no hit
prints, and no target premiums, and the runtime renders no checkmark and
no "TP1 reached." Entry and exit are what happened. The exit reason
carries the outcome, including a final target when the trade actually
ended there. The real minute line comes from the public bars route, which
is keyed by symbol and session and serves a shadow trade's dates exactly
as it serves a live one's. Recorded points stay the only fallback.

`shadow-trades.mjs` holds the contract, and the field allowlist is the
privacy rule as code. One closed trade's contract, timing, quoted
premiums, and the plan it carried are what a live page already shows.
Thresholds, indicator values, scan cadence, and vendor names have no field
to land in, so a wide export fails the refresh instead of leaking.

**The page shape, which is what the generator reads.** The file is
`scripts/signal-pages/data/shadow-trades.json`, and
`refresh-shadow-trades.mjs` is the only thing that writes it. Forge's
publisher speaks its own shape, documented below this table, and the
refresh converts it mechanically. A hand-carried export in the page shape
itself still works through the same command, because both routes land on
the same validator.

Top level:

| Key | Type | Required | Meaning |
|---|---|---|---|
| `snapshotAt` | string, `YYYY-MM-DD` | yes | Eastern date the snapshot was taken. The plaque prints it. |
| `byTicker` | object | yes | Ticker to trade. One latest closed trade per shadow symbol. A symbol with no closed trade, or no printable premium, stays out rather than carrying a null. |
| `snapshotAtEt` | string | no | Human timestamp for the file's readers. Nothing renders it. |
| `source` | string | no | Where the trades were read from. Kept on refresh when the export omits it. |
| `convention` | string | no | The dollars and labeling convention. Kept on refresh when the export omits it. |

Each trade in `byTicker` carries exactly these fields. The validator
rejects unknown fields and missing ones, so this table is the whole
contract rather than a summary of it.

| Field | Type | Meaning |
|---|---|---|
| `symbol` | string | Ticker, matching its `byTicker` key. |
| `setup` | string enum | Lane from the row's lane flags: `Call Momentum`, `Call Reversal`, `Put Momentum`, `Put Reversal`, or `Call Pullback Signal`. Never the internal template setup name. |
| `contractType` | string enum | `Call` or `Put`, agreeing with `setup`. |
| `strike` | number | Strike price, for example `182.5`. |
| `expiration` | string, `YYYY-MM-DD` | Contract expiry. |
| `entryAt` | string, ISO 8601 with offset | Entry timestamp. The offset is required, for example `2026-12-15T12:20:32-05:00`, because a bare local time would let the reader's timezone move the trade. |
| `exitAt` | string, ISO 8601 with offset | Exit timestamp, after `entryAt` and no later than `snapshotAt`. |
| `entryUnderlying` | number | Underlying price recorded at entry, in dollars. |
| `exitUnderlying` | number | Underlying price recorded at exit. |
| `entryPremium` | number | Option premium quoted at entry, in dollars per share. Half cents stay, so `4.575` doesn't become `4.58`. |
| `exitPremium` | number | Option premium quoted at exit. |
| `entryPremiumKind` | string enum | `recorded_midpoint`, `recorded_last`, or `estimate_midpoint`. |
| `exitPremiumKind` | string enum | Same three values. An estimate gets labeled on the plaque in plain words. |
| `exitReason` | string | The engine's recorded exit reason, verbatim, for example `Trailing Stop Hit`, `Thursday Force Close`, `Immediate Stop Exit`, `Initial Stop Hit`, or `TP3 Final Target`. An unknown reason renders as "Closed" rather than inventing a story, so a new engine reason won't break a page. |
| `plan` | object | Exactly `stop`, `tp1`, `tp2`, `tp3`, each a number. Underlying levels the engine set at entry. Targets must sit in order on the right side of entry, which catches a transcription error before a prospect does. |
| `perContract` | number | `(exitPremium - entryPremium) * 100`, rounded to cents. The validator recomputes it and rejects a mismatch, so a publisher can't ship dollars that disagree with its own premiums. |

Nothing else rides along. No open trades, no history, no aggregates, no
target hit stamps or prints, no target premiums, no indicator values, no
thresholds, no scan cadence, no vendor names. A modeled premium has no
kind in the enum, so that symbol stays out of `byTicker` until it closes a
trade with recorded quotes.

**Forge's publisher shape, exactly as its December 18th, 2026 snapshot
wrote it.** The publisher lives engine-side in PR #185, which is unmerged
with no cron as of that night, so its snapshot still arrives as a file.
The shape is real rather than proposed: the refresh consumed that file
and produced a `byTicker` identical, field for field, to the
hand-carried version it replaced. That cross-check is what let the hand
version retire.

Top level is exactly `schema_version` (integer, must be 1, anything else
stops the refresh so a new shape gets read rather than guessed),
`generated_at_et` (ISO 8601 with offset, for example
`2026-12-18T22:58:57.008576-05:00`), and `trades`, ticker to a trade or
`null`. A null means no closed trade the publisher can print, and that
symbol stays out of `byTicker`, so its plaque takes the quiet state. The
date the plaque prints is the date inside `generated_at_et`, since the
publisher already stamps Eastern time.

| Publisher field | Becomes | Notes |
|---|---|---|
| `symbol` | `symbol` | Must match its `trades` key. |
| `shadow`, `status` | dropped, after checking | Must be `true` and `"closed"`. Anything else fails the refresh. |
| `setup_title` | `setup` | The lane name, for example `Put Momentum`. |
| `contract_type` | `contractType` | Lowercase `call` or `put` in, `Call` or `Put` out. |
| `strike`, `expiry` | `strike`, `expiration` | Expiry stays `YYYY-MM-DD`. |
| `entry_at_et`, `exit_at_et` | `entryAt`, `exitAt` | ISO 8601 with offset, carried verbatim. |
| `underlying_at_entry`, `underlying_at_exit` | `entryUnderlying`, `exitUnderlying` | Dollars. |
| `premium_at_entry`, `premium_at_exit` | `entryPremium`, `exitPremium` | Half cents stay. |
| `premium_provenance.entry` / `.exit` | `entryPremiumKind`, `exitPremiumKind` | Each leg is `{source, kind}`. `midpoint`/`recorded` becomes `recorded_midpoint`, `lastPrice`/`recorded` becomes `recorded_last`, `estimate_midpoint`/`estimate` becomes `estimate_midpoint`. The table is closed, so a modeled premium stops the refresh with the symbol named. The publisher should emit `null` for that symbol instead. |
| `targets_at_entry` `{tp1, tp2, tp3}`, `initial_stop` | `plan` `{stop, tp1, tp2, tp3}` | The plan as it stood at entry. |
| `active_stop_at_exit` | dropped | A trailed stop level is neither the entry plan nor the exit, and printing it would invite hit arithmetic the page deliberately doesn't claim. |
| `exit_reason` | `exitReason` | Verbatim. |
| `computed_pnl_per_contract` | `perContract` | The validator recomputes it from the premiums, so the publisher can't ship dollars that disagree with its own quotes. |

The publisher carries no hit flags, which is the point. Unknown fields
fail the refresh at every level, top, trade, provenance leg, and targets,
the same allowlist posture as the page validator. A publisher that grows
a threshold, an indicator value, a hit stamp, or a vendor name gets
stopped at the door instead of leaking into a public page.

**Refreshing it today is a file handoff, because only production has the
trades and the publisher isn't scheduled yet.**

1. Forge's publisher reads the production trade log for the main engine on
   each shadow symbol and writes its snapshot. NVDA also has a legacy
   shadow-put log with overlapping December trades. That log isn't the
   channel engine, and it never feeds this file.
2. `node scripts/signal-pages/refresh-shadow-trades.mjs --from=<publisher.json>`
   converts the shape above, then validates both allowlists, the lane and
   contract agreeing, the plan sitting on the right sides of entry,
   `perContract` matching the premiums, and every symbol still being
   shadow. A symbol that went live fails the refresh, because its plaque
   belongs to the public ledger now. `--check` runs the same checks
   without writing.
3. Regenerate the pages, rebuild the mirrors, and run the signal page
   tests. The generator prints the snapshot date and trade count, and it
   complains when the snapshot passes ten days.

Cadence: when a shadow trade closes, or weekly with the tuning pass,
whichever comes first. A plaque that says "latest" through three newer
trades is worse than no plaque, and the printed snapshot date only makes
that visible. It doesn't fix it.

**The backend route doesn't exist, and here's where it would go.** The
iceberg pattern is the one to copy. `backend/routes/iceberg.py` reads a
JSON file the engine side writes (`ICEBERG_STATS_FILE`, defaulting to
`/opt/mission-control/data/iceberg_stats.json`), whitelists named fields
rather than trusting the file, caches for twenty seconds, and serves
`GET /api/iceberg/stats`, imported in `backend/main_flask.py` beside the
other routes. A shadow route belongs in a new `backend/routes/` module
built the same way: an env-named file under `/opt/mission-control/data/`,
the publisher allowlist enforced on the way out, a short cache, and a 503
when nothing real is readable instead of an invented payload.

It doesn't belong in `backend/routes/public_snapshot.py`. That module is a
different machine: it shells out to `backend/public-snapshot.mjs`, gzips
the `ledger`, `stats`, and `chart` views, and warms them every thirty
seconds. Note that its `/api/public/v1/<view>` rule would also match a
`shadow-trades` view name, so a route under that prefix needs a test
proving the explicit rule wins. A path beside the iceberg's avoids the
question entirely.

Until that route exists, the pages bake the snapshot in and fetch nothing
for shadow. `signal-latest-trade.mjs` marks the seam where a fetch would
go, and says why it isn't one: pointing at an endpoint that doesn't exist
would risk emptying plaques the baked snapshot fills fine. When the route
lands, the upgrade belongs in the refresh script first, pulling the route
into `data/shadow-trades.json` through the same validator, so a backend
outage still can't empty nine plaques and every published trade stays
reviewable in a diff. A runtime fetch only earns its place if the pages
need fresher shadow trades than a rebuild gives them, and then the baked
trade stays as the fallback.

Selection stays in the publisher and has to be dumb: newest closed row
from the main engine's trade log per shadow symbol, whatever it was. A
publisher with a quality filter would be a cherry-pick with a cron job.
Intraday publishing buys nothing here, since only closed trades qualify
and a shadow trade closing at noon can wait for the evening write.

One live-side gap worth knowing about, found December 18th, 2026 and left
alone here because backend deploys aren't this branch's call.
`backend/public-snapshot.mjs` selects `play_entry, play_stop, play_tp1,
play_tp2, play_tp3` from the ledger, then `pick(row, columns)` strips them
before the rows reach `/api/public/v1/ledger`, since `columns` in
`assets/js/public-replay.mjs` doesn't name them. So a live plaque filled
from the snapshot shows no plan line, while the same channel filled from
the database fallback does. Widening that one `pick` call closes it.

### Record: off by default, and here's why

Rank's spec asks for a public record strip. On December 3rd, 2026, the live
strip was removed on purpose, because the verdicts are internal info, not
for clients or potential clients. The due-diligence page says the same
thing in public. A template doesn't get to reverse that quietly.

So the contract is this. The verdict label is excluded entirely; there's no
field for it, the validator bans the word and the labels in copy, and no
rendering path can produce it. Record numbers are a separate question,
since counts and windows aren't internal assessments, but they stay off
until he explicitly says otherwise. If he turns them on:

- Numbers compute from the same ledger as the track record page, closed
  signals with an exit reason. Not from the verdicts file, whose dedupe
  step is exactly where a signal page could disagree with the track record.
- The strip shows resolved count, exact window, and the data timestamp,
  plus links to the methodology and the full track record.
- Percentages and the last-20 result appear only at 20 or more resolved
  trades. Under 20, the page shows the count and window and says the
  public record is still building. No flashy percentage from three trades,
  and no empty strip. The generator gates on the count itself, because
  upstream happily fills a last-20 field for eight trades.
- Shadow and live results never blend. A shadow page labels shadow
  plainly or shows no record at all.
- Real premiums exist only from November 30th, 2026. Anything earlier is
  modeled and must say so, and the cleaner choice is counts and rates
  without dollars.

Sample sizes today make this concrete: META has a mature record, while
MSFT and the other five new channels all sit well under 20. The
record-building state is the normal case, not the exception, which is why
MSFT is a prototype.

### Sizing

The generator computes typical contract cost from real recorded premiums,
November 30th, 2026 onward, and always renders it with its window and
sample size. Those samples are thin, a handful of trades per symbol, so the
shell wording presents a range and a sizing conversation, never a settled
average. When a single outlier distorts the middle, the range shows it;
CRM's known case is why a bare average isn't allowed. Under three recorded
premiums, the module hides rather than dressing up two trades as guidance.

### Briefings

"Genuinely discusses" means the briefing carries a bias card for that
symbol. The ticker chip row doesn't count, since every issue carries the
same six chips. The generator links the latest few with real dates and
titles, and the module hides when none exist. Today bias cards cover only
SPY, AAPL, AMZN, META, NVDA, and TSLA, so MSFT ships without this module
until the briefing universe widens. That's a Scribe or Forge question, not
something the generator should fake.

## What the validator rejects

- Missing, mistyped, over- or under-length fields, and unknown fields.
- Placeholder text: TBD, TODO, lorem ipsum, XXX, bracketed fills, template
  braces, example.com.
- Copied unique copy. Sentences get normalized, ticker and names and
  numbers stripped, and any pair across two symbols at 0.8 Jaccard
  similarity or higher fails. Contract facts and generic FAQ entries are
  exempt, because they repeat truthfully.
- Forbidden terms: the engine-secrets and ungrounded-claims lists from
  `test-signal-pages.mjs`, data vendor and pipeline names, "bot" for the
  Algo, return guarantees, fake proof, verdict language, and em dashes.
- Hand-typed record or sizing numbers: win rates, counts of resolved
  trades, last-20 claims, streaks, average dollars.
- A shadow or demoted channel that reads as live or purchasable, or lacks
  its shadow module. Negations pass, so "this is not a live channel you can
  buy" is safe to write.
- SPCX described as an ETF, driver counts outside 3 to 5, FAQs past four or
  under half symbol-specific, and related links that don't resolve.

The validator can't judge whether a setup description is true. Engine facts
come from production or Forge, and uncertain claims stay out. That check
stays human.

## Decisions

Settled in this phase:

- Content lives under `scripts/`, generated HTML gets committed like
  briefings, and the old copy-AAPL scaffold route gets retired in this
  branch when the generator lands.
- The shell fixes the title and H1 pattern. Descriptions and body copy
  carry the difference, and the validator proves they do.
- The verdict label has no path to a public page. Not a flag, not a field.
- Numbers belong to the generator. Rank writes no status, no record, no
  sizing figures, and no briefing links.
- MSFT stays out of the nav, the sitemap, and the mirrors until approval,
  which also keeps the branch diff small. META already has all three, so
  regenerating it means rebuilding its mirror in the same commit.

Still his call, with a recommendation attached:

1. **Record numbers on or off.** The December 3rd decision was about
   verdicts, and nothing found bans ledger counts from a signal page. But
   the strip died that day, so bringing numbers back needs his explicit
   reversal, plus a due-diligence update so the site doesn't contradict
   itself. Recommendation: build the prototypes with the module off, then
   show him one rendered version with counts only, since META's record
   includes a recent losing streak and he should see exactly what honesty
   looks like before approving it.
2. **The 20-trade threshold.** Rank recommends 20 resolved trades before
   percentages appear. The contract assumes 20 until he says another
   number.
3. **Whether NVDA keeps a public page in shadow.** Rank recommends yes,
   clearly labeled, because the honest shadow story builds more credibility
   than pretending the channel doesn't exist. The schema supports either
   answer.
4. **Nav timing.** Recommendation: the six new pages enter the navigation
   in the rollout commit he approves, not one at a time, since one nav
   entry makes every public page and mirror stale at once.

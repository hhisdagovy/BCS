# Equity curve reconciliation · December 13, 2026

The homepage and Track Record agree on modeled gain for the same snapshot, ticker and starting account with All time and Recorded selected. The chart ends at starting balance plus gain. This is a historical model, not account performance or evidence of fills.

## What changed

The previous homepage simulator queried resolved signals separately and omitted exit_premium. Track Record and homepage Edge requested it. The engine prefers recorded premium pairs, so 76 returns changed even though both paths priced 454 contracts. At $10,000 the old simulator ended at $20,276.28. The shared inputs produce $40,116.79. At $100,000 the corresponding values are $213,095.41 and $316,599.49. No engine parameters changed.

Three GOOGL comparisons differed by $1. The receipt rounded absolute losses before assigning the sign. Both pages now round signed gain to whole dollars first, matching the displayed ending balance less the integer starting amount. A loss of $13.50 displays as −$13, consistent with a $9,986.50 balance displayed as $9,987. Full precision stays in the model.

## Public data path

- The public Supabase query on bcs_signals returned 1,028 Closed rows in two pages of 1,000 and 28, with 1,028 unique IDs. The shared loader orders by close descending then ID, advances by actual row count and rejects duplicate IDs, inconsistent totals and short histories. An exact count does not guarantee a transactional snapshot across requests. Each visible page refreshes independently every 90 seconds. A failed refresh marks the last complete set stale.
- 569 rows lacked a nonblank exit reason. All 459 remaining rows normalized. They had entry and exit prices, entry premiums and close timestamps. The pricing guard excluded 3 below intrinsic, 1 at the implied volatility floor and 1 outside the days-to-expiry window. No duplicate entry-time, ticker, contract-type and premium keys were observed. Simultaneous entries for different symbols are separate trades.
- Recorded exits use positive entry and exit premiums when available. Otherwise the existing engine uses the option model with strike, expiration, direction, entry price or VWAP, timestamps and exit spot, including its intrinsic fallback. The recorded premium gain per dollar is exit premium divided by entry premium minus one. Edge is the unweighted mean across 454 priceable contracts, +7.66%.
- The marketing RPC reported 1,028 alerts. Recomputing direction-adjusted underlying returns gave 168 positive moves and 291 others. Gross gains divided by gross losses rounds to 1.10. Mean win divided by mean loss magnitude rounds to 1.9. These stock metrics differ from contract returns. The ledger's Wins filter tests TP1 evidence. Of 454 priceable trades, 83 hit a target under that rule yet ended with a negative contract return.
- Track Record shows the latest 50 closes and builds its ticker menu from that window. Direction and outcome affect the table alone. The dollar total replays the full eligible ticker history. The homepage additionally supports rolling 7, 30, 90 and 180 day entry windows ending at the latest priceable close for that ticker. Dates display in Eastern time. The all-time snapshot ran from March 19 to December 10, 2026.
- The engine sorts by entry then close. Budget is the smallest of 10% of realized equity, remaining total and direction headroom (50% and 40%), and free cash. Contract cost uses the pricing basis times 100. Count rounds down and caps at 50. The next entry includes realized P&L from closed trades, with open positions carried at cost. At $10,000, five signals exceeded budget and six hit exposure caps.
- The chart adds accepted P&L in entry order with one step per signal. It is not marked to market. Peak starts at the initial account. Drawdown is equity divided by its running peak minus one. The worst drawdown need not begin at the overall high. Endpoints and receipts use the same summary, with percentages shown to one decimal.

## All tickers · All time · Recorded

| Start | Accepted / 454 | Ending equity | Modeled gain | Return | Max drawdown |
| ---: | ---: | ---: | ---: | ---: | ---: |
| $1,000 | 2 | $1,020.35 | $20.35 | 2.04% | 0.00% |
| $5,000 | 408 | $22,684.13 | $17,684.13 | 353.68% | −58.52% |
| $10,000 | 443 | $40,116.79 | $30,116.79 | 301.17% | −62.91% |
| $25,000 | 447 | $95,837.82 | $70,837.82 | 283.35% | −66.19% |
| $50,000 | 443 | $141,109.18 | $91,109.18 | 182.22% | −66.72% |
| $100,000 | 448 | $316,599.49 | $216,599.49 | 216.60% | −53.10% |
| $250,000 | 453 | $656,670.40 | $406,670.40 | 162.67% | −33.43% |

## Decisions reserved for review

1. Five raw closes precede entry. The existing chronology guard substitutes a later target timestamp for one and entry time for four. Verify those records against source events before correcting history or changing inclusion policy.
2. The alternative scenarios reprice even no-target exits from underlying prices. All 38 no-target trades with explicit exit premiums changed return in each alternative. For example, the December 9 MSFT entry returned −52.68% from premiums versus −54.99% after repricing. TP1 and Scaled used nine bucket fallbacks each, TP2 used three. Scenarios keep original holding periods for exposure. Review preserving observed returns for unaffected trades and modeling earlier capital release as a separate methodology change.
3. The open exposure check uses strictly earlier entries. Two pairs shared entry times on September 9. No tested run exceeded 50% total or 40% directional exposure. Add a simultaneous-entry stress fixture and agree on tie allocation before altering the protected engine.

## Validation

Chrome exercised 7 accounts × 13 ticker scopes × 5 windows × 4 exit modes. The 1,820 cases included 678 gains, 758 losses and 384 with zero accepted trades. Reaccumulated accepted P&L, running drawdown, chart endpoint, receipt, return and point count agreed at display precision. No SVG text overlaps or horizontal clipping at 320px. All 60 shared Track Record settings matched (five account stops × all plus eleven visible symbols). $25,000 and $250,000 are simulator checks only.

Reviewed 320, 375, 390, 430, 768 and 1440px. Checked touch, keyboard, invalid custom input, $1, $250,000, interrupted replay and reduced motion. Actual iPhone Safari remains unverified. The repository parity test simulates a capped API, incomplete and duplicate pages, recorded exit precedence, missing inputs and rolling cutoffs. Replay, contract pricing, exit premium, homepage, methodology, legal and signal journey checks passed. The separate legacy audit passed 6,118 assertions on its own inputs.

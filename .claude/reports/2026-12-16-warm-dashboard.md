# Idle public pages and member startup

The two files merged in #847 matched Oracle by SHA-256. The dedicated service now starts a single background refresh loop. Each 24-second check reads the compressed public ledger and marketing data. It reuses the modeled result if the SHA-256 digest of those inputs and the selected chart ID matches. A failed read cannot renew the 30-second expiry. This avoids depending on request traffic or the latest trade ID, which misses edits to older trades.

This still costs 3,600 validation cycles per day. A database revision covering all edits could reduce traffic further. There is no update timestamp or change trigger on the live signals table. No database changes were made.

## Cold browser and idle server

Fresh Chromium contexts on bcs.ad, 390 × 844, 4× CPU slowdown, 120 ms latency and 1.6 Mbps download. Each pair of homepage and trade page visits followed 36 seconds without requests from the test. The homepage came first. Before deployment, a separate idle homepage visit received two 204 responses and loaded from the original browser path.

A fresh isolated process using the deployed files and real data on Oracle returned 204 at 148 ms and 200 for all three views at 769 ms. That interval measures worker startup. The production service stayed online during that check.

| Metric | Idle before, one run | After, median of three |
| --- | ---: | ---: |
| Chart levels | 3,431 ms | 1,338 ms |
| Headline statistic | 3,910 ms | 1,740 ms |
| First contentful paint | 868 ms | 912 ms |
| Largest contentful paint | 1,108 ms | 1,140 ms |
| Observed blocking time | 134 ms | 214 ms |

All nine snapshot requests returned 200. Trade rows appeared in 1,185 ms, compared with 1,160 ms for the earlier warm service and 3,035 ms before the public API. Earlier warm chart and headline medians were 1,231 and 1,646 ms. The gain comes from avoiding idle misses. The warm path did not improve.

## Dashboard and release verification

The candidate preloads the dashboard module and nav script. It waits for membership confirmation before starting 14 quote requests. The normal sign-in test reached the dashboard URL. The live comparison timed out waiting for the existing dashboard to emit its readiness event, so no paired speed result is available. The temporary CI measurement step has been removed. The website release requires a human merge into main.

The public simulator module from #851 matched GitHub Pages by SHA-256 and was copied to the isolated Oracle service. The refreshed ledger, stats and chart endpoints returned 200 and the original API health check passed.

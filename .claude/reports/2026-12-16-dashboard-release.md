# Dashboard release measurements

GitHub Pages deployment 49857592946 succeeded on retry. The production dashboard HTML and the dashboard-app.js resource matched the SHA-256 hashes of #849. The old version was still served during the first five runs.

## Direct visits to bcs.ad

Chromium at 390 × 844, 4× CPU slowdown, 120 ms latency, 1.6 Mbps download and browser cache disabled. The dedicated SPY test member was already signed in. Timing starts at navigation and ends two frames after bcs:dashboard-ready. No request interception. Five visits per release.

| Release | Ready times in ms | Median | Median membership request start |
| --- | --- | ---: | ---: |
| b389e484 before | 3222, 2628, 2730, 2613, 2612 | 2628 | 1931 |
| c4850e82 live | 2785, 2962, 2846, 2829, 2747 | 2829 | 2006 |

Ready time rose 201 ms (7.6%). Membership response time varied, so the change cannot all be attributed to the release.

## Alternating comparison

In a second experiment Playwright supplied the two dashboard resources in the same authenticated tab, alternating variants. All other requests used the live site. Interception changes network timing, so compare within this table only.

| Version | Ready times in ms | Median | Median membership request start |
| --- | --- | ---: | ---: |
| Before #849 | 2493, 2378, 2446, 2380, 2379 | 2380 | 1778 |
| #849 | 3129, 2530, 2462, 2481, 2463 | 2481 | 1895 |
| Proposed async module | 2047, 2130, 1980, 1980, 2080 | 2047 | 1434 |

Starting the existing Supabase module asynchronously with high priority let its dependencies load earlier. The median improvement over #849 was 434 ms (17.5%). The browser still checks membership before revealing content. Confirm with direct visits after release.

Run node scripts/profile-dashboard.mjs with the dedicated test environment and Playwright available under scripts. The measurement helper was exercised in a signed-in test tab. The previous CI timeout was not reproduced locally. This profiler reports the stage reached instead of inferring success from navigation.

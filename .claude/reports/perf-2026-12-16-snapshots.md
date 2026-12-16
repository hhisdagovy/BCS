# Public page speed, December 16

Median of three alternating Chromium runs per version. Baseline 18afbbd0. Cold browser contexts, warmed local Flask cache, live public data, 390 × 844, 4× CPU slowdown, 120 ms latency, 1.6 Mbps download. Each measurement starts at navigation. The chart marker detects the first displayed chart levels. The stats marker detects the first headline number. The ledger marker detects multiple rendered rows.

| Metric | Before | After |
| --- | ---: | ---: |
| Opening chart levels | 2,892 ms | 1,211 ms |
| Homepage stats | 3,309 ms | 1,284 ms |
| Latest trades | 2,749 ms | 1,092 ms |
| Track record transfer | 314,863 B | 135,403 B |
| Homepage transfer | 524,164 B | 502,636 B |
| Homepage first contentful paint | 540 ms | 604 ms |
| Homepage largest contentful paint | 1,016 ms | 1,084 ms |
| Homepage observed blocking time | 139 ms | 218 ms |
| Track record first contentful paint | 820 ms | 844 ms |
| Track record largest contentful paint | 824 ms | 844 ms |

The data appeared 2.39× to 2.58× sooner. Early paint regressed. The homepage still downloads full history for the simulator and verifies the chart candidates. All 50 rows and the displayed gain matched the original in Chromium, including a changed account size, ticker filtering and an aborted snapshot request.

## VPS requirements

Keep backend/ and assets/js/ together in the same release. The Flask service needs Node 20+ on PATH, VITE_SUPABASE_PUBLISHABLE_KEY and VITE_SUPABASE_URL or SUPABASE_URL. Only a publishable key is accepted. No database migration. Each worker caches anonymous views in memory for 30 seconds. A request after 20 seconds starts a background rebuild. Cold or expired reads return 204 and use the full browser path. Low traffic and worker restarts reduce the hit rate. These measurements do not predict cold or production timings.

Before rollout, verify the server identity through the provider console. Check the three /api/public/v1/ endpoints (stats, ledger, chart) for a warm 200 and recent asOf. Compare a cache hit and a forced miss on the deployed site. The VPS was unchanged.

## Signed-in dashboard

Run PROFILE_DASHBOARD=1 node scripts/member-e2e.mjs with valid E2E test credentials. It alternates the original and preloaded head three times each in the signed-in tab. Timing ends two frames after bcs:dashboard-ready. The test now checks the destination pathname because the login return query includes dashboard.html. Supabase rejected the configured CI credentials in run 49804371577. Dashboard preloads remain experimental. No signed-in timing is available.

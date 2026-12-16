# Oracle deployment and live mobile results

On December 16 the public snapshot service went live at api.bcs.ad. The main API stayed up. The old DigitalOcean profile is obsolete.

Three cold browser contexts per variant on bcs.ad. Chromium at 390 × 844, 120 ms latency, 1.6 Mbps download, 4× CPU slowdown. Public baseline taken just before routing traffic. All nine snapshot requests in the three after runs returned 200. Values are medians.

| Metric | Before | Warm service |
| --- | ---: | ---: |
| First chart levels | 3,214 ms | 1,231 ms |
| Homepage headline statistic | 3,632 ms | 1,646 ms |
| Multiple trade rows | 3,035 ms | 1,160 ms |
| Trade page transfer | 318,039 B | 136,184 B |
| Homepage first contentful paint | 804 ms | 820 ms |
| Homepage largest contentful paint | 1,104 ms | 1,108 ms |
| Homepage long task time over 50 ms | 125 ms | 206 ms |
| Track record largest contentful paint | 872 ms | 920 ms |

A separate idle visit returned 204 on both requests. Chart levels appeared at 3,367 ms and statistics at 3,847 ms. A request after 20 seconds starts a rebuild. Responses expire at 30 seconds. The next opportunity is to reuse computed results when source data is unchanged without polling the entire ledger every few seconds.

## Dashboard

A dedicated SPY-only member replaced the rejected test login. Both GitHub Actions secrets were updated. The live comparison alternated six visits with cache disabled in one signed-in session. The browser removed the dashboard preload block for baseline visits only. All other resources and authentication came from the live site. Measurement ended two frames after bcs:dashboard-ready.

| Browser variant | Runs in ms | Median |
| --- | --- | ---: |
| Preloads removed | 3105, 2814, 2930 | 2930 ms |
| Live preloads | 2514, 2480, 2647 | 2514 ms |

## Operations

Oracle Linux ARM64 runs a separate bcs-public-v1.service. The service and entry point in ops/oracle-public-v1 mirror the deployed files. The entry point lives in /opt/bcs/public-v1/backend alongside app_state.py, routes/replay.py, routes/public_snapshot.py and public-snapshot.mjs. The release also contains assets/js/{public-ledger,public-replay,public-snapshot,bcs-replay,bcs-options-pricing,pages/index-opening,pages/index-play}.mjs from the same revision. Node 22.24.0 is private to the service and verified against the release checksum. public.env contains only the public URL and browser publishable key.

Nginx sends only /api/public/v1/ to loopback port 18763. To roll back, remove that location from api-bcs-ad.conf, test nginx configuration, reload and disable the public service. Preserve any later nginx edits. The original configuration is backed up in the release directory. Verify /api/health independently and confirm the browser fallback.

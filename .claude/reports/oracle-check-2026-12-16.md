# Oracle API and dashboard profiling

The homepage from PR #846 is live. All three public snapshot URLs returned 404 on December 16. Health returned OK. The browser falls back to full history.

## Oracle rollout for owner review

The saved DigitalOcean connection is obsolete. The verified Oracle Linux 9 ARM64 host runs bcs-backend.service as opc from /opt/bcs/backend. Keep the existing production environment and unrelated backend changes intact.

1. Stage a matching release separately. Install a supported ARM64 Node runtime (22 or 24) accessible on the service PATH. Supply the public browser key as VITE_SUPABASE_PUBLISHABLE_KEY alongside the existing SUPABASE_URL. Never use the service role for this worker.
2. Include backend/routes/public_snapshot.py, backend/public-snapshot.mjs and the route registration from backend/main_flask.py. Include matching assets/js modules for public-ledger, public-replay, public-snapshot, bcs-replay, bcs-options-pricing, pages/index-opening and pages/index-play. Preserve relative paths.
3. Test the staged service on loopback before switching production. Confirm health and warm /api/public/v1/stats, /chart and /ledger under the same prefix. A cold 204 is expected. Require subsequent 200 responses with recent asOf values and compare the ledger to the original. Restore the prior release if health or parity fails.
4. Repeat on the public domain. Measure cold and warm requests separately per worker. The local timings in PR #846 depend on warm data.

## Dashboard

The CI login failure was documented in September. Both Actions secrets date to July 4. The exact identity is unavailable from secret metadata. Confirm the dedicated non-staff test member in the correct Supabase project, with completed setup and active test access. Have the owner restore the dedicated account or provision a replacement and synchronize E2E_TEST_EMAIL and E2E_TEST_PASSWORD through GitHub Actions secrets. Run the member journey with PROFILE_DASHBOARD=1 in a trusted environment. Require three timings per variant. A skipped login provides no performance evidence.

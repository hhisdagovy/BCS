# Edge Functions Deploy Runbook

BCS Edge Functions deploy manually. Do not auto-deploy them from Codex, GitHub Actions, or a general cleanup script.

## When a function changes

1. Review the function diff and any shared helper diff under `supabase/functions/_shared/`.
2. Run the local checks:

```bash
deno test --allow-net --allow-env --allow-run --allow-read supabase/functions/_shared/ supabase/functions/tests/
node scripts/check-edge-function-manifest.mjs
```

3. If the manifest check fails because the source intentionally changed, update it after the deploy plan is reviewed:

```bash
node scripts/check-edge-function-manifest.mjs --write
```

4. Add the manual deploy note to the PR:

```text
[HAMZA: deploy <function-name> after review]
```

5. Hamza deploys from the repo root after review:

```bash
supabase functions deploy <function-name>
```

Use one command per changed function. If a shared helper changed, deploy every function that imports it.

## Why the manifest exists

`supabase/functions/manifest.json` records SHA256 hashes for function entrypoints and shared TypeScript helpers. The CI guard fails when source drifts from that record, so an Edge Function change cannot hide inside a larger PR without an explicit review and manual deploy step.

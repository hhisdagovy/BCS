# BCS alerts app (app.bcs.ad)

This folder is the repo home for the member alerts app served at
https://app.bcs.ad. It landed December 25th, 2026 carrying exactly what
release `20261221T153429Z-bc5f0a584c5e` serves, service worker cache
`bcs-alerts-app-v3` included. Parity was proven by hashing every live
file against this source: identical byte for byte, except `config.js`,
where production carries the filled public Supabase values and this
source carries the `%%PLACEHOLDER%%` tokens.

It sits at `app/` because the Pages artifact builds from an explicit
allowlist (`scripts/build-pages-artifact.mjs`) and never copies this
folder, so the member shell cannot leak onto bcs.ad. The app is not
part of the GitHub Pages site. It deploys to the VPS only.

## What is here

- Shell: `index.html`, `app.js`, `bcs-client.js`, `config.js`,
  `sw.js`, `manifest.webmanifest`, `crest.webp`, `icons/`. These 11
  files are the whole served surface. The shell carries no alert data.
  Alerts and briefs arrive only from authenticated, entitlement
  filtered queries, and locked engines never reach the client.
- `tests/run.mjs`: the app suite. Run `node app/tests/run.mjs`.
  Screenshots land in `app/tests/shots/` and are generated, not source.
- Notes: `BUILD-NOTES.md`, `DEPLOY-PREREQS.md`, `HISTORY-SAMPLE.md`,
  `IMPLEMENTATION.md`. History of the launch, Canon's copy rulings,
  and the proofs behind them.

Sign-in is the same Supabase email and password as dashboard.bcs.ad.
Entitlement is decided server-side on every query. Nothing in this
folder changes that, and no change here should.

## Deploy route (matches production)

Production serves from the VPS under `/opt/bcs-app/`:

- Each release is an immutable folder,
  `/opt/bcs-app/releases/<UTC timestamp>-<hash>/`, holding only the
  11 shell files.
- `/opt/bcs-app/current` is a symlink to the live release. A deploy
  flips it atomically and keeps the previous release for rollback.
- `config.js` is filled on the release copy from production's public
  `https://bcs.ad/src/lib/supabase-browser.js`, the same values the
  dashboard serves. The publishable key is public by design. Row-level
  security is the gate. Source in this repo keeps placeholders.
- Nginx serves the shell by server name on the shared 443, with
  explicit 404 guards for `/data.json`, `/brief.json`, and hidden
  paths. Those files must never exist in a release.
- After a flip, verify from outside, unauthenticated: `/`, `app.js`,
  `bcs-client.js`, `config.js`, `sw.js`, and the manifest return 200
  with hashes matching source, `data.json` and `brief.json` return
  404, and no placeholder survives in the served `config.js`.

`app/deploy.sh` does this from a checkout on the VPS. It stages the
shell, fills config, runs the guards on the staged bytes, flips
`current`, and runs the outside checks. `--dry-run` stages and guards
locally without touching `/opt/bcs-app`. Bump the cache name in
`sw.js` whenever the shell changes, or installed apps keep serving
the old shell.

Rollback is pointing `current` back at the previous release folder.
No nginx reload is needed for a shell-only flip.

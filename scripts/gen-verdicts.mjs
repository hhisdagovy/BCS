#!/usr/bin/env node
/* gen-verdicts.mjs — fetch the Mission Control engine verdicts and write
 * them as a static JSON the public signal pages can read at render time.
 *
 * Why this exists: the verdicts live in Mission Control on the VPS
 * (GET /api/verdicts on the Tailscale IP, port 8091). The public site is
 * static GitHub Pages and cannot reach that private address from a
 * browser. This script runs where the VPS is reachable, pulls the
 * verdicts, and writes assets/data/verdicts.json, which the signal pages
 * fetch from the same origin. The strip numbers in the pages are baked in
 * at build time from the same file, so the page shows a record even if
 * the fetch fails; the fetch only refreshes them.
 *
 * The verdicts file is regenerated daily at 06:30 ET. Run this after
 * that (a cron does it) and push only assets/data/verdicts.json to main
 * via a temp clone, the same pattern as gen-daily-predictions.mjs.
 *
 * Usage:
 *   node scripts/gen-verdicts.mjs [--check]
 *   --check  fetch and compare with the committed file; exit 1 if it
 *            differs, write nothing.
 *
 * Env (one of these must reach the VPS):
 *   VERDICTS_URL  full URL of the verdicts endpoint
 *                 (default http://100.126.92.122:8091/api/verdicts)
 *   VERDICTS_SSH  ssh target to read the file directly, e.g.
 *                 "bcs-backend" (reads /opt/mission-control/data/engine_verdicts.json)
 */

import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_PATH = join(repoRoot, 'assets', 'data', 'verdicts.json');
const DEFAULT_URL = 'http://100.126.92.122:8091/api/verdicts';
const VPS_FILE = '/opt/mission-control/data/engine_verdicts.json';

/* The fields the signal-page strip reads. Everything else in the
   verdicts file is dropped so the public JSON carries no extra weight. */
const STRIP_SYMBOLS = ['TSLA', 'SPY', 'AAPL', 'AMZN', 'META', 'NVDA'];

function stripVerdicts(raw) {
    const out = { generated_at_et: raw?.meta?.generated_at_et ?? null, engines: {} };
    for (const sym of STRIP_SYMBOLS) {
        const e = raw?.engines?.[sym];
        const live = e?.live;
        if (!live) continue;
        out.engines[sym] = {
            verdict: e.verdict ?? null,
            n: live.n ?? null,
            window: live.window ?? null,
            tp1_rate: live.tp1_rate ?? null,
            tp2_rate: live.tp2_rate ?? null,
            tp3_rate: live.tp3_rate ?? null,
            stop_rate: live.stop_rate ?? null,
            last20_wins: live.last20_wins ?? null,
            streak: live.streak ?? null,
        };
    }
    return out;
}

async function fetchViaUrl(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`verdicts endpoint returned ${res.status}`);
    return res.json();
}

async function fetchViaSsh(target) {
    const { stdout } = await execFileAsync('ssh', ['-F', '/root/.ssh/config', target, `sudo cat ${VPS_FILE}`], { timeout: 30000 });
    return JSON.parse(stdout);
}

async function main() {
    const check = process.argv.includes('--check');
    let raw;
    if (process.env.VERDICTS_SSH) {
        raw = await fetchViaSsh(process.env.VERDICTS_SSH);
    } else {
        raw = await fetchViaUrl(process.env.VERDICTS_URL || DEFAULT_URL);
    }
    const stripped = stripVerdicts(raw);
    const json = JSON.stringify(stripped, null, 2) + '\n';
    if (check) {
        const current = await readFile(OUT_PATH, 'utf8').catch(() => '');
        if (current !== json) {
            console.error('verdicts.json is stale; run node scripts/gen-verdicts.mjs to regenerate.');
            process.exit(1);
        }
        console.log('verdicts.json is current.');
        return;
    }
    await writeFile(OUT_PATH, json);
    console.log(`wrote ${OUT_PATH} (${Object.keys(stripped.engines).join(', ')})`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });

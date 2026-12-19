#!/usr/bin/env node
/* Refresh data/status.json from production, mode only.
 *
 * The source file on the VPS carries internal assessments beside the
 * mode field. This script reads it over SSH and writes nothing but the
 * timestamp and each symbol's mode, so the rest never lands in the repo
 * and the generator couldn't print it if it wanted to.
 *
 *   node scripts/signal-pages/fetch-status.mjs
 *   SIGNAL_STATUS_SOURCE=<file> node scripts/signal-pages/fetch-status.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const raw = process.env.SIGNAL_STATUS_SOURCE
    ? readFileSync(process.env.SIGNAL_STATUS_SOURCE, 'utf8')
    : execFileSync('ssh', ['-F', '/root/.ssh/config', 'bcs-backend', 'cat /opt/mission-control/data/engine_verdicts.json'],
        { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const src = JSON.parse(raw);
const modeByTicker = {};
for (const ticker of Object.keys(src.engines).sort()) {
    const mode = src.engines[ticker]?.mode;
    if (!['live', 'demoted', 'shadow_only'].includes(mode)) {
        console.error(`[signal-pages] ${ticker} has unknown mode "${mode}", refusing to write status`);
        process.exit(1);
    }
    modeByTicker[ticker] = mode;
}
const out = { generatedAtEt: src.meta.generated_at_et, modeByTicker };
mkdirSync(join(here, 'data'), { recursive: true });
writeFileSync(join(here, 'data', 'status.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`[signal-pages] status for ${Object.keys(modeByTicker).length} symbols, ${out.generatedAtEt}, mode only`);

#!/usr/bin/env node
/** Deploy-time entry point for the signal pages.
 *
 *   node scripts/build-signal-pages.mjs --check
 *     Regenerate all twenty channel pages and the hub in memory, then
 *     fail on any drift from the committed HTML.
 *   node scripts/build-signal-pages.mjs --list
 *     Print the channels the generator knows.
 *
 * The real work lives in scripts/signal-pages/, against the content
 * contract in SCHEMA.md there. This file stays because the deploy
 * workflow and predeploy call it by name. The hand-built manifest it
 * used to check retired on December 18th, 2026, along with the six
 * pages it described. That manifest also carried mock premiums under
 * pages/, where the artifact build copies the whole tree to bcs.ad, so
 * keeping it around as history wasn't free.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

if (args.includes('--list')) {
    for (const f of readdirSync(join(here, 'signal-pages', 'content')).sort()) {
        if (f.endsWith('.json') && !f.startsWith('_')) {
            const ticker = f.replace('.json', '');
            console.log(`${ticker}\t${ticker.toLowerCase()}-signal.html`);
        }
    }
    console.log('HUB\t../signals.html');
} else if (args.includes('--scaffold')) {
    console.error('[signal-pages] --scaffold is retired. Write scripts/signal-pages/content/<TICKER>.json against SCHEMA.md, then run node scripts/signal-pages/generate.mjs');
    process.exitCode = 1;
} else if (args.includes('--check') || args.length === 0) {
    const result = spawnSync(process.execPath,
        [join(here, 'signal-pages', 'generate.mjs'), '--check'], { stdio: 'inherit' });
    process.exitCode = result.status ?? 1;
} else {
    console.log('Usage: node scripts/build-signal-pages.mjs [--check|--list]');
    process.exitCode = 1;
}

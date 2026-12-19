#!/usr/bin/env node
/* Sizing snapshot for the signal pages, from the public ledger.
 *
 *   node scripts/signal-pages/fetch-sizing.mjs [--ledger=<file>]
 *
 * Writes data/sizing.json, which generate.mjs reads by default, so a
 * committed page and an offline --check always agree on the same numbers.
 * Refreshing the numbers is this script plus a regenerate, on purpose:
 * a build that quietly reaches the network is a build that fails in CI
 * for reasons nobody can see in the diff.
 *
 * The ledger endpoint carries the 50 newest closed fleet rows, not the
 * whole history. That truncation decides the wording on the page. Each
 * symbol keeps only the trades the snapshot actually holds for it, the
 * page names that window and that sample, and nothing claims the range
 * covers everything since November. Premiums clear the same bar the
 * latest-trade plaque uses: recorded at or after November 30th, 2026,
 * from a real quote, with a known live origin. Modeled values never
 * size a contract for a prospect.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LEDGER_URL = 'https://api.bcs.ad/api/public/v1/ledger';
const SOURCES = new Set(['midpoint', 'lastPrice']);
const ORIGINS = new Set(['moomoo_live', 'moomoo_store']);
const START = Date.parse('2026-11-30T16:05:00Z');
export const SIZING_MIN_SAMPLE = 3;

export function sizingFromRows(rows) {
    const byTicker = {};
    for (const row of Array.isArray(rows) ? rows : []) {
        const premium = Number(row?.entry_premium_real);
        if (!row?.stock || !(premium > 0) || row.status !== 'Closed') continue;
        if (!(Date.parse(row.timestamp) >= START)) continue;
        if (!SOURCES.has(row.entry_premium_source) || !ORIGINS.has(row.entry_premium_origin)) continue;
        (byTicker[row.stock] ||= []).push({ at: String(row.timestamp).slice(0, 10), cost: premium * 100 });
    }
    const out = {};
    for (const [ticker, trades] of Object.entries(byTicker).sort()) {
        trades.sort((a, b) => a.at.localeCompare(b.at));
        // Under three recorded premiums the module hides. Two trades
        // dressed up as sizing guidance would mislead more than silence,
        // so the thin symbol simply isn't in the file.
        if (trades.length < SIZING_MIN_SAMPLE) continue;
        out[ticker] = {
            n: trades.length,
            low: Math.round(Math.min(...trades.map((t) => t.cost))),
            high: Math.round(Math.max(...trades.map((t) => t.cost))),
            from: trades[0].at,
            to: trades.at(-1).at,
        };
    }
    return out;
}

async function main() {
    const file = process.argv.find((a) => a.startsWith('--ledger='))?.slice(9);
    let data;
    if (file) data = JSON.parse(readFileSync(file, 'utf8'));
    else {
        const response = await fetch(LEDGER_URL, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`public ledger answered ${response.status}, nothing written`);
        data = await response.json();
    }
    if (!Array.isArray(data?.rows) || !data.rows.length) throw new Error('public ledger carried no rows, nothing written');
    const sizing = sizingFromRows(data.rows);
    const snapshot = {
        fetchedAt: new Date().toISOString(),
        source: 'public ledger snapshot, newest closed fleet rows',
        rowsInSnapshot: data.rows.length,
        minSample: SIZING_MIN_SAMPLE,
        byTicker: sizing,
    };
    writeFileSync(join(here, 'data', 'sizing.json'), JSON.stringify(snapshot, null, 2) + '\n');
    console.log(`[signal-pages] sizing for ${Object.keys(sizing).length} symbols from ${data.rows.length} ledger rows: `
        + Object.entries(sizing).map(([t, s]) => `${t} n=${s.n} $${s.low}-$${s.high}`).join(', '));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch((e) => { console.error(`[signal-pages] ${e.message}`); process.exit(1); });
}

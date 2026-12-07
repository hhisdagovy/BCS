// Roadmap rebaseline (2026-12-07): the page now carries the real quarters
// Q3 2026 Launch, Q4 2026 Build-out, Q1 2027 Proof, from Arc's sourced
// rundown. No Q4 2025 or Q1 2026 shipped quarters (the company did not
// exist yet), no NVDA as live coverage, no risk simulator, no closed
// signal audit tool, no push notifications, no aspirational app/community/
// academy/institutional items. No network, no browser. Source assertions
// only, using String.includes (no regex escapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PAGES = ['roadmap.html', 'roadmap/index.html'];

for (const rel of PAGES) {
    test(`roadmap: ${rel} carries exactly the three real quarters`, () => {
        const src = read(rel);
        const stages = src.split('data-roadmap-stage').length - 1;
        assert.equal(stages, 3, rel + ' has exactly 3 roadmap stages');
        assert.ok(src.includes('Q3 2026'), rel + ' has Q3 2026');
        assert.ok(src.includes('Q4 2026'), rel + ' has Q4 2026');
        assert.ok(src.includes('Q1 2027'), rel + ' has Q1 2027');
        assert.ok(!src.includes('Q4 2025'), rel + ' no Q4 2025 (company did not exist)');
        assert.ok(!src.includes('Q1 2026'), rel + ' no Q1 2026 (company did not exist)');
        assert.ok(!src.includes('Q2 2026'), rel + ' no Q2 2026');
    });

    test(`roadmap: ${rel} statuses match the record`, () => {
        const src = read(rel);
        assert.ok(src.includes('Q3 2026</span>'), rel + ' Q3 2026 quarter label');
        assert.ok(src.includes('rm-status-shipped">Shipped'), rel + ' Q3 2026 shipped');
        assert.ok(src.includes('Q4 2026</span>'), rel + ' Q4 2026 quarter label');
        assert.ok(src.includes('rm-status-progress">In Progress'), rel + ' Q1 2027 in progress');
        assert.ok(!src.includes('rm-status-planned'), rel + ' no planned status (nothing beyond Q1 2027)');
    });

    test(`roadmap: ${rel} drops the old false claims`, () => {
        const src = read(rel);
        assert.ok(!src.includes('Risk simulator'), rel + ' no risk simulator');
        assert.ok(!src.includes('Closed signal audit tool'), rel + ' no closed signal audit tool');
        assert.ok(!src.includes('Push notifications'), rel + ' no push notifications');
        assert.ok(!src.includes('AAPL, AMZN, META, NVDA, SPY, TSLA'), rel + ' no stale six-name list');
        assert.ok(!src.includes('iOS &amp; Android app'), rel + ' no aspirational app');
        assert.ok(!src.includes('Community signal discussion'), rel + ' no aspirational community');
        assert.ok(!src.includes('Educational academy'), rel + ' no aspirational academy');
        assert.ok(!src.includes('Institutional tier'), rel + ' no aspirational institutional tier');
        assert.ok(!src.includes('Backtesting sandbox'), rel + ' no aspirational backtesting sandbox');
        assert.ok(!src.includes('Multi-strategy portfolio tracker'), rel + ' no aspirational multi-strategy tracker');
    });

    test(`roadmap: ${rel} names the real live set and dates`, () => {
        const src = read(rel);
        assert.ok(src.includes('Five live engines: SPY, AAPL, AMZN, META, TSLA'), rel + ' Q3 lists the five originals');
        assert.ok(src.includes('Live engines grow to 11: MSFT, CRM, TSM, GOOGL, AMD, SPCX'), rel + ' Q4 lists the 11 live set');
        assert.ok(src.includes('Profitability verdict, late January 2027'), rel + ' Q1 names the profitability verdict');
        assert.ok(src.includes('AVGO promotion decision'), rel + ' Q1 names the AVGO decision');
        assert.ok(src.includes('First paying clients from the lead campaign'), rel + ' Q1 names first paying clients');
        assert.ok(!src.includes('Moomoo'), rel + ' no vendor names in public copy');
        assert.ok(!src.includes('Yahoo'), rel + ' no vendor names in public copy');
    });

    test(`roadmap: ${rel} canonical is bcs.ad`, () => {
        const src = read(rel);
        assert.ok(src.includes('href="https://bcs.ad/roadmap"'), rel + ' canonical is bcs.ad/roadmap');
        assert.ok(!src.includes('bluechipsignals.online/roadmap'), rel + ' no old-domain canonical');
    });
}

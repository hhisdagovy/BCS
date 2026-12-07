// Roadmap rebaseline (2026-12-07, corrected): the Q3 2026 onward cards
// carry the real quarters from Arc's sourced rundown, while the Q4 2025
// and Q1 2026 cards are left exactly as they were. Arc first said BCS
// started September 9, 2026, then corrected it: BCS started March 2025,
// September 9, 2026 is the current-phase start. The Q4 2025 and Q1 2026
// quarters may be real, so they are not removed. Q2 2026 is absent
// pending Arc's March 2025 to August 2026 history gather. No network,
// no browser. Source assertions only, using String.includes (no regex escapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PAGES = ['roadmap.html', 'roadmap/index.html'];

for (const rel of PAGES) {
    test(`roadmap: ${rel} carries five quarters, Q2 2026 pending early history`, () => {
        const src = read(rel);
        const stages = src.split('data-roadmap-stage').length - 1;
        assert.equal(stages, 5, rel + ' has exactly 5 roadmap stages');
        assert.ok(src.includes('Q4 2025'), rel + ' has Q4 2025 (left as-is)');
        assert.ok(src.includes('Q1 2026'), rel + ' has Q1 2026 (left as-is)');
        assert.ok(src.includes('Q3 2026'), rel + ' has Q3 2026');
        assert.ok(src.includes('Q4 2026'), rel + ' has Q4 2026');
        assert.ok(src.includes('Q1 2027'), rel + ' has Q1 2027');
        assert.ok(!src.includes('Q2 2026'), rel + ' no Q2 2026 (pending early history)');
    });

    test(`roadmap: ${rel} Q4 2025 and Q1 2026 cards are untouched`, () => {
        const src = read(rel);
        assert.ok(src.includes('Public track record goes live'), rel + ' Q4 2025 track record bullet');
        assert.ok(src.includes('Blue-chip coverage: AAPL, AMZN, META, NVDA, SPY, TSLA'), rel + ' Q4 2025 six-name list as-is');
        assert.ok(src.includes('Risk simulator with modeled replay'), rel + ' Q1 2026 risk simulator bullet as-is');
        assert.ok(src.includes('Closed signal audit tool'), rel + ' Q1 2026 audit tool bullet as-is');
        assert.ok(src.includes('Per-ticker equity pages'), rel + ' Q1 2026 equity pages bullet');
        assert.ok(src.includes('Scaled TP1 / TP2 / TP3 tracking'), rel + ' Q1 2026 TP tracking bullet');
    });

    test(`roadmap: ${rel} Q3 2026 onward cards carry the real content`, () => {
        const src = read(rel);
        assert.ok(src.includes('Website bcs.ad launches, current phase starts September 9'), rel + ' Q3 2026 current-phase start');
        assert.ok(src.includes('Five live engines: SPY, AAPL, AMZN, META, TSLA'), rel + ' Q3 lists the five originals');
        assert.ok(src.includes('Founding lifetime pricing set, capped at 100'), rel + ' Q3 pricing');
        assert.ok(src.includes('Live engines grow to 11: MSFT, CRM, TSM, GOOGL, AMD, SPCX'), rel + ' Q4 lists the 11 live set');
        assert.ok(src.includes('Live market data and real P&amp;L tracking go live November 30'), rel + ' Q4 live data and real P&L');
        assert.ok(src.includes('Hard stop rule goes live December 2'), rel + ' Q4 hard stop rule');
        assert.ok(src.includes('Member-area redesign goes live December 7'), rel + ' Q4 member-area redesign');
        assert.ok(src.includes('Profitability verdict, late January 2027'), rel + ' Q1 2027 profitability verdict');
        assert.ok(src.includes('AVGO promotion decision'), rel + ' Q1 2027 AVGO decision');
        assert.ok(src.includes('First paying clients from the lead campaign'), rel + ' Q1 2027 first paying clients');
    });

    test(`roadmap: ${rel} statuses match the record`, () => {
        const src = read(rel);
        assert.ok(src.includes('Q3 2026</span>'), rel + ' Q3 2026 quarter label');
        assert.ok(src.includes('rm-status-shipped">Shipped'), rel + ' shipped badges present');
        assert.ok(src.includes('rm-status-progress">In Progress'), rel + ' Q1 2027 in progress');
        assert.ok(!src.includes('rm-status-planned'), rel + ' no planned status (nothing beyond Q1 2027)');
    });

    test(`roadmap: ${rel} drops the aspirational planned items`, () => {
        const src = read(rel);
        assert.ok(!src.includes('iOS &amp; Android app'), rel + ' no aspirational app');
        assert.ok(!src.includes('Community signal discussion'), rel + ' no aspirational community');
        assert.ok(!src.includes('Educational academy'), rel + ' no aspirational academy');
        assert.ok(!src.includes('Institutional tier'), rel + ' no aspirational institutional tier');
        assert.ok(!src.includes('Backtesting sandbox'), rel + ' no aspirational backtesting sandbox');
        assert.ok(!src.includes('Multi-strategy portfolio tracker'), rel + ' no aspirational multi-strategy tracker');
        assert.ok(!src.includes('Push notifications'), rel + ' no push notifications');
        assert.ok(!src.includes('API access for algorithmic integration'), rel + ' no API access');
    });

    test(`roadmap: ${rel} uses no vendor names in public copy`, () => {
        const src = read(rel);
        assert.ok(!src.includes('Moomoo'), rel + ' no vendor names in public copy');
        assert.ok(!src.includes('Yahoo'), rel + ' no vendor names in public copy');
    });

    test(`roadmap: ${rel} canonical is bcs.ad`, () => {
        const src = read(rel);
        assert.ok(src.includes('href="https://bcs.ad/roadmap"'), rel + ' canonical is bcs.ad/roadmap');
        assert.ok(!src.includes('bluechipsignals.online/roadmap'), rel + ' no old-domain canonical');
    });
}

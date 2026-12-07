// Roadmap rebaseline (2026-12-07, corrected twice): the Q4 2025 and Q1
// 2026 cards carry evidence-based content from Arc's early-history
// research, and the Q3 2026 onward cards carry the real quarters from
// Arc's sourced rundown. Arc first said BCS started September 9, 2026,
// then corrected it to March 2025 (September 9, 2026 is the
// current-phase start). The early history then showed the old Q4 2025
// and Q1 2026 claims were wrong: the track record page first appears
// May 14, 2026, six-name coverage is not supported (NVDA only in the
// Dec 31, 2025 tree), and the risk simulator and audit tool have no
// dated artifact. Q2 2026 is absent pending a 6-stage journey layout.
// No network, no browser. Source assertions only, using String.includes
// (no regex escapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PAGES = ['roadmap.html', 'roadmap/index.html'];

for (const rel of PAGES) {
    test(`roadmap: ${rel} carries five quarters, Q2 2026 pending`, () => {
        const src = read(rel);
        const stages = src.split('data-roadmap-stage').length - 1;
        assert.equal(stages, 5, rel + ' has exactly 5 roadmap stages');
        assert.ok(src.includes('Q4 2025'), rel + ' has Q4 2025');
        assert.ok(src.includes('Q1 2026'), rel + ' has Q1 2026');
        assert.ok(src.includes('Q3 2026'), rel + ' has Q3 2026');
        assert.ok(src.includes('Q4 2026'), rel + ' has Q4 2026');
        assert.ok(src.includes('Q1 2027'), rel + ' has Q1 2027');
        assert.ok(!src.includes('Q2 2026'), rel + ' no Q2 2026 (pending 6-stage layout)');
    });

    test(`roadmap: ${rel} Q4 2025 card is evidence-based`, () => {
        const src = read(rel);
        assert.ok(src.includes('First signal November 17, 2025, AMZN Call'), rel + ' Q4 2025 first signal');
        assert.ok(src.includes('Telegram alerts live'), rel + ' Q4 2025 Telegram alerts');
        assert.ok(src.includes('NVDA screener running, 31 logged entries'), rel + ' Q4 2025 NVDA screener');
        assert.ok(src.includes('Website and engine repos live'), rel + ' Q4 2025 repos live');
        assert.ok(!src.includes('Public track record goes live'), rel + ' no false track record claim (page first appears May 14, 2026)');
        assert.ok(!src.includes('Blue-chip coverage: AAPL, AMZN, META, NVDA, SPY, TSLA'), rel + ' no unsupported six-name coverage');
        assert.ok(!src.includes('Algo-based entry confirmation'), rel + ' no unproven entry confirmation');
    });

    test(`roadmap: ${rel} Q1 2026 card is evidence-based`, () => {
        const src = read(rel);
        assert.ok(src.includes('Roadmap and pricing pages launch March 2'), rel + ' Q1 2026 roadmap and pricing pages');
        assert.ok(src.includes('First engine PRs March 8'), rel + ' Q1 2026 first engine PRs');
        assert.ok(src.includes('March rebuild: TP1 / TP2 / TP3, close signals, puts'), rel + ' Q1 2026 March rebuild');
        assert.ok(src.includes('510 long-call signals, November to February'), rel + ' Q1 2026 calls-only signals');
        assert.ok(!src.includes('Risk simulator with modeled replay'), rel + ' no risk simulator (no dated artifact)');
        assert.ok(!src.includes('Closed signal audit tool'), rel + ' no audit tool (no dated artifact)');
        assert.ok(!src.includes('Per-ticker equity pages'), rel + ' no per-ticker pages claim (they predate Q1)');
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

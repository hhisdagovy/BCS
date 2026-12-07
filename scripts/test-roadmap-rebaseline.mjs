// Roadmap rebaseline, page-safe (2026-12-07): four cards in plain
// client-visible language, per Hamza's "keep in-house things in-house"
// (Dec 7) and Arc's page-safe wording. Early days Mar 2025-Jun 2026,
// Q3 2026 Launch, Q4 2026 Build-out, Q1 2027 Proof. Nothing in-house
// on the page: no vendor names, no infrastructure, no agent or tooling
// names, no internal metrics, no internal business facts, no parked
// work, and Sov stays off entirely. No network, no browser. Source
// assertions only, using String.includes (no regex escapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PAGES = ['roadmap.html', 'roadmap/index.html'];

for (const rel of PAGES) {
    test(`roadmap: ${rel} carries four page-safe cards`, () => {
        const src = read(rel);
        const stages = src.split('data-roadmap-stage').length - 1;
        assert.equal(stages, 4, rel + ' has exactly 4 roadmap stages');
        assert.ok(src.includes('Mar 2025 - Jun 2026'), rel + ' has Early days card');
        assert.ok(src.includes('Q3 2026'), rel + ' has Q3 2026');
        assert.ok(src.includes('Q4 2026'), rel + ' has Q4 2026');
        assert.ok(src.includes('Q1 2027'), rel + ' has Q1 2027');
        assert.ok(!src.includes('Q4 2025'), rel + ' no Q4 2025 quarter card');
        assert.ok(!src.includes('Q1 2026'), rel + ' no Q1 2026 quarter card');
        assert.ok(!src.includes('Q2 2026'), rel + ' no Q2 2026 quarter card');
    });

    test(`roadmap: ${rel} Early days card tells the true story`, () => {
        const src = read(rel);
        assert.ok(src.includes('BCS begins March 2025, live trading alerts start'), rel + ' Early days start');
        assert.ok(src.includes('Coverage expands to six names in May 2025'), rel + ' Early days six names');
        assert.ok(src.includes('First recorded signals November 17, 2025'), rel + ' Early days first signals');
        assert.ok(src.includes('Member platform launches November 2025'), rel + ' Early days member platform');
        assert.ok(src.includes('Exits and profit targets arrive March 2026, plus put signals'), rel + ' Early days exits and puts');
        assert.ok(src.includes('Public track record goes live May 14, 2026'), rel + ' Early days track record');
        assert.ok(src.includes('Daily market briefings begin June 25, 2026'), rel + ' Early days briefings');
    });

    test(`roadmap: ${rel} Q3 2026 card is page-safe`, () => {
        const src = read(rel);
        assert.ok(src.includes('bcs.ad launches'), rel + ' Q3 bcs.ad launches');
        assert.ok(src.includes('Live signals for five names: SPY, AAPL, AMZN, META, TSLA'), rel + ' Q3 five names');
        assert.ok(src.includes('Founding lifetime pricing, capped at 100'), rel + ' Q3 founding pricing');
        assert.ok(src.includes('Member dashboard'), rel + ' Q3 member dashboard');
    });

    test(`roadmap: ${rel} Q4 2026 card is page-safe`, () => {
        const src = read(rel);
        assert.ok(src.includes('Coverage grows to 11 live names (MSFT Nov 30; CRM, TSM, GOOGL Dec 1; AMD, SPCX Dec 2)'), rel + ' Q4 11 names with dates');
        assert.ok(src.includes('Every signal now shows real entry and exit prices'), rel + ' Q4 real prices');
        assert.ok(src.includes('Stop handling improved'), rel + ' Q4 stop handling');
        assert.ok(src.includes('Member area redesigned Dec 7'), rel + ' Q4 member area');
        assert.ok(src.includes('Signal chat comes to the website (In Progress)'), rel + ' Q4 signal chat in progress');
    });

    test(`roadmap: ${rel} Q1 2027 card is page-safe`, () => {
        const src = read(rel);
        assert.ok(src.includes('New names being tested before they go live'), rel + ' Q1 new names tested');
        assert.ok(src.includes('Published performance review (if Hamza approves publishing it)'), rel + ' Q1 performance review gated on approval');
    });

    test(`roadmap: ${rel} statuses match the record`, () => {
        const src = read(rel);
        assert.ok(src.includes('rm-status-shipped">Shipped'), rel + ' shipped badges present');
        assert.ok(src.includes('rm-status-progress">In Progress'), rel + ' Q1 2027 in progress');
        assert.ok(!src.includes('rm-status-planned'), rel + ' no planned status (nothing beyond Q1 2027)');
    });

    test(`roadmap: ${rel} keeps in-house things in-house`, () => {
        const src = read(rel);
        // Vendor names
        for (const v of ['Moomoo', 'Yahoo', 'Alpaca', 'StockData', 'Firebase', 'Railway', 'Supabase', 'GitHub', 'Oracle', 'DigitalOcean']) {
            assert.ok(!src.includes(v), rel + ' no vendor name ' + v);
        }
        // Agent and tooling names, Sov stays off entirely
        for (const n of ['Sov', 'Forge', 'Jev', 'Closer', 'Goldberg', 'PR #', 'dossier']) {
            assert.ok(!src.includes(n), rel + ' no in-house name ' + n);
        }
        // Internal metrics and business facts
        for (const m of ['profitability verdict', 'AVGO', 'paying client', 'Founding 100', 'hard stop rule', 'profit factor', 'Brier', 'win rate', 'shadow']) {
            assert.ok(!src.includes(m), rel + ' no in-house metric or fact ' + m);
        }
        // Old false claims and aspirational items (the dated May 14, 2026
        // track record line in the Early days card is the true version)
        assert.ok(!src.includes('Risk simulator'), rel + ' no risk simulator');
        assert.ok(!src.includes('Closed signal audit tool'), rel + ' no audit tool');
        assert.ok(!src.includes('iOS &amp; Android app'), rel + ' no aspirational app');
        assert.ok(!src.includes('Community signal discussion'), rel + ' no aspirational community');
        assert.ok(!src.includes('Educational academy'), rel + ' no aspirational academy');
        assert.ok(!src.includes('Institutional tier'), rel + ' no aspirational institutional tier');
        assert.ok(!src.includes('Backtesting sandbox'), rel + ' no aspirational backtesting sandbox');
        assert.ok(!src.includes('Multi-strategy portfolio tracker'), rel + ' no aspirational multi-strategy tracker');
        assert.ok(!src.includes('Push notifications'), rel + ' no push notifications');
        assert.ok(!src.includes('API access for algorithmic integration'), rel + ' no API access');
    });

    test(`roadmap: ${rel} canonical is bcs.ad`, () => {
        const src = read(rel);
        assert.ok(src.includes('href="https://bcs.ad/roadmap"'), rel + ' canonical is bcs.ad/roadmap');
        assert.ok(!src.includes('bluechipsignals.online/roadmap'), rel + ' no old-domain canonical');
    });
}

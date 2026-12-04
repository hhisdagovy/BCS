// Due diligence page rebuild (2026-12-03): the page now carries the 11 live
// names, the website signal chat, the data basis, the hard stop rule,
// bcs.ad emails only, and a visible last-updated date. No dollar figures,
// no member count, no win rate. SPCX reads SpaceX everywhere, NVDA is
// shadow-only and appears only in the coverage note. No network, no browser.
// Source assertions only, using String.includes (no regex escapes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PAGES = ['about/due-diligence.html', 'about/due-diligence/index.html'];
const LIVE_LIST = 'SPY, AAPL, AMZN, META, TSLA, MSFT, CRM, TSM, GOOGL, AMD, and SpaceX (SPCX)';
const LIVE_LIST_COMMA = 'SPY, AAPL, AMZN, META, TSLA, MSFT, CRM, TSM, GOOGL, AMD, SpaceX (SPCX)';

for (const rel of PAGES) {
    test(`due diligence: ${rel} carries the 11 live names`, () => {
        const src = read(rel);
        assert.ok(src.includes('11 live names'), rel + ' fact says 11 live names');
        assert.ok(src.includes('11 live large-cap names'), rel + ' section 01 says 11 live large-cap names');
        assert.ok(src.includes('11 live names: ' + LIVE_LIST_COMMA), rel + ' snapshot coverage says 11 live names');
        assert.ok(src.includes(LIVE_LIST_COMMA), rel + ' snapshot coverage lists all 11');
        assert.ok(src.includes(LIVE_LIST), rel + ' alert coverage lists all 11');
        assert.ok(
            src.includes('for ' + LIVE_LIST + ' with contract details'),
            rel + ' JSON-LD description lists all 11'
        );
        assert.ok(!src.includes('6 liquid names'), rel + ' no stale 6 liquid names');
        assert.ok(!src.includes('6 live names'), rel + ' no stale 6 live names');
        assert.ok(!src.includes('AAPL, AMZN, META, NVDA, SPY, TSLA'), rel + ' no stale six-name list');
    });

    test(`due diligence: ${rel} keeps NVDA shadow-only`, () => {
        const src = read(rel);
        // NVDA appears only in the coverage note (shadow) and the nav fallback.
        // It must not appear in any coverage list or the JSON-LD description.
        assert.ok(src.includes('NVDA is not a live channel'), rel + ' states NVDA is not live');
        assert.ok(!src.includes('META, NVDA, AAPL'), rel + ' no NVDA in a coverage list');
        assert.ok(!src.includes('NVDA, AAPL, AMZN, CRM, SPCX'), rel + ' no NVDA in JSON-LD');
        assert.ok(!src.includes('NVDA, SPY, and TSLA'), rel + ' no NVDA in alert coverage');
    });

    test(`due diligence: ${rel} names SPCX as SpaceX, never a bare ticker`, () => {
        const src = read(rel);
        assert.ok(src.includes('SpaceX (SPCX)'), rel + ' names SpaceX (SPCX)');
        assert.ok(!src.includes('S&P 500 ETF'), rel + ' never calls SPCX an S&P 500 ETF');
        // Every SPCX mention is inside a "SpaceX (SPCX)" name.
        const bare = src.split('SpaceX (SPCX)').join('');
        assert.ok(!bare.includes('SPCX'), rel + ' no bare SPCX ticker');
    });

    test(`due diligence: ${rel} uses bcs.ad only`, () => {
        const src = read(rel);
        assert.ok(!src.includes('bluechipsignals.online'), rel + ' no bluechipsignals.online');
        assert.ok(src.includes('href="mailto:hamza@bcs.ad"'), rel + ' founder email is hamza@bcs.ad');
        assert.ok(src.includes('href="mailto:support@bcs.ad"'), rel + ' support email is support@bcs.ad');
        assert.ok(src.includes('https://bcs.ad/about/due-diligence'), rel + ' canonical is bcs.ad');
    });

    test(`due diligence: ${rel} states the data basis and hard stop rule`, () => {
        const src = read(rel);
        assert.ok(src.includes('Quotes come from live market data since Nov 30, 2026'), rel + ' states live market data quotes');
        assert.ok(src.includes('Real entry and exit premiums and realized P and L have been recorded since Nov 30, 2026'), rel + ' states real P and L since Nov 30');
        assert.ok(src.includes('Premiums before Nov 30, 2026 were modeled.'), rel + ' states premiums before Nov 30 were modeled');
        // Public copy never names a data vendor or a pipeline internal.
        for (const vendor of ['Moomoo', 'Yahoo', 'Finnhub', 'Alpaca', 'Supabase', 'quote store', 'stored-quote']) {
            assert.ok(!src.includes(vendor), rel + ' no vendor or pipeline name: ' + vendor);
        }
        assert.ok(src.includes('shows a dash, not a modeled figure'), rel + ' states dash for unrecorded premiums');
        assert.ok(src.includes('planned trigger level'), rel + ' states dot is the planned trigger level');
        assert.ok(src.includes('next 10-minute candle close decides'), rel + ' states the hard stop rule');
        assert.ok(src.includes('fleet-wide since Dec 2, 2026'), rel + ' dates the hard stop rule');
        assert.ok(src.includes('removed from the public signal pages on Dec 3, 2026'), rel + ' states verdicts removal');
        assert.ok(src.includes('Internal assessments are not part of the public record.'), rel + ' states internal assessments are not public');
        assert.ok(!src.includes('WATCH, KEEP LIVE, STAY SHADOW'), rel + ' never names the internal verdict labels');
    });

    test(`due diligence: ${rel} has the status line and no prices or win rate`, () => {
        const src = read(rel);
        assert.ok(src.includes('Last updated Dec 3, 2026'), rel + ' shows the last-updated date');
        assert.ok(src.includes('The bundle covers all live channels'), rel + ' bundle is all live channels');
        assert.ok(!src.includes('$1,995'), rel + ' no dollar price 1995');
        assert.ok(!src.includes('$4,995'), rel + ' no dollar price 4995');
        assert.ok(!src.includes('$2,995'), rel + ' no dollar price 2995');
        assert.ok(!src.includes('$9,995'), rel + ' no dollar price 9995');
        assert.ok(!src.toLowerCase().includes('win rate'), rel + ' no win rate claimed');
        assert.ok(src.includes('AMD is a live engine that had not yet produced a live signal as of Dec 3, 2026'), rel + ' notes AMD has no live signal yet');
        assert.ok(src.includes('SpaceX (SPCX) produced its first live signal on Dec 2, 2026'), rel + ' notes SPCX first live signal Dec 2');
        assert.ok(!src.includes('AMD and SpaceX (SPCX) are live engines that had not yet produced a live signal'), rel + ' no stale SPCX no-signal line');
    });

    test(`due diligence: ${rel} carries the PDF v7 gold lily ornaments`, () => {
        const src = read(rel);
        // One lazy-loaded lily asset, used twice: a band under the hero and a
        // mark above the Data basis panel. Same URL both times, one download.
        assert.ok(src.includes('dd-floral-divider'), rel + ' has the hero lily band');
        assert.ok(src.includes('dd-floral-mark'), rel + ' has the data basis lily mark');
        assert.ok(src.includes('assets/images/ornaments/lily.webp'), rel + ' references the lily webp');
        assert.ok(!src.includes('assets/images/ornaments/lily.png'), rel + ' no png fallback, matches the footer pattern');
        const uses = src.split('assets/images/ornaments/lily.webp').length - 1;
        assert.ok(uses >= 2, rel + ' lily appears in both placements, got ' + uses);
    });

    test(`due diligence: ${rel} keeps the alert sample and founder story`, () => {
        const src = read(rel);
        assert.ok(src.includes('assets/images/AMZN_ALERT.png'), rel + ' keeps the AMZN alert sample');
        assert.ok(src.includes('placed sixth'), rel + ' keeps the founder story');
        assert.ok(src.includes('Every signal, feature, and line of code traces back to that process.'), rel + ' keeps the founder story close');
    });
}

test('due diligence: mirror matches the source page', () => {
    const src = read('about/due-diligence.html');
    const mirror = read('about/due-diligence/index.html');
    for (const needle of [
        '11 live names',
        '11 live large-cap names',
        LIVE_LIST_COMMA,
        'NVDA is not a live channel',
        'SpaceX (SPCX) produced its first live signal on Dec 2, 2026',
        'AMD is a live engine that had not yet produced a live signal as of Dec 3, 2026',
        'Internal assessments are not part of the public record.',
        'Quotes come from live market data since Nov 30, 2026',
        'next 10-minute candle close decides',
        'Last updated Dec 3, 2026',
        'href="mailto:hamza@bcs.ad"',
        'SpaceX (SPCX)',
        'AMZN_ALERT.png',
        'dd-floral-divider',
        'dd-floral-mark',
        'assets/images/ornaments/lily.webp',
    ]) {
        assert.ok(mirror.includes(needle), 'mirror carries: ' + needle);
        assert.ok(src.includes(needle), 'source carries: ' + needle);
    }
    assert.ok(!mirror.includes('bluechipsignals.online'), 'mirror has no bluechipsignals.online');
});

#!/usr/bin/env node
/* test-signal-pages-verdicts.mjs — TSLA and SPY signal pages carry the
 * strategies sections, the live track-record strip, the FAQ, and no
 * ungrounded claims.
 *
 * The strip numbers are baked in at build time from
 * assets/data/verdicts.json and refreshed at render time by
 * assets/js/signal-page-verdicts.js. The strip never shows a dollar
 * profit factor: the trade log records no option exit premium.
 *
 * Nov 30, 2026 (revised draft): the strategies sections run at a high
 * level only. Strategy names and plain descriptions, contract shape,
 * force-close times. No exact trigger threshold, no indicator value,
 * no soft-check count, no TP/stop geometry anywhere in the strategies
 * or FAQ sections. A reader must not be able to reconstruct an entry
 * rule from these pages.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFile(join(repoRoot, p), 'utf8');

const TSLA = await read('pages/signals/tsla-signal.html');
const SPY = await read('pages/signals/spy-signal.html');
const VERDICTS = JSON.parse(await read('assets/data/verdicts.json'));
const LOADER = await read('assets/js/signal-page-verdicts.js');

// Strategies + FAQ slice: from the setups section to the end of main.
// The hero phone mockups carry illustrative MFI/VWAP numbers and the
// pre-existing strategy cards name indicators generically; neither is
// an entry rule, so the secret scan stays inside this slice.
const slice = (html) => html.slice(html.indexOf('<section class="sp-setups'), html.indexOf('</main>'));

const UNGROUNDED = [
    'Elon Musk Monitor',
    'Elon Musk Catalyst',
    'predictable breakout setups our signals capture',
    'Production Alerts',
    'Extremely High',
    'Force-close Thu 3:45 PM ET',
    'Weekly signals',
    'Daily signals',
    'multiple high-quality entries every session',
    '$0.01',
    '0.02 wide',
];

// Every exact trigger threshold, indicator value, soft-check count,
// and TP/stop geometry the detailed version published. None may
// survive in the strategies or FAQ sections of either page.
const SECRETS = [
    'When it triggers',
    'soft check',
    'hard rule',
    'MFI above',
    'RSI above',
    'MFI below',
    'RSI below',
    'MFI is rising',
    'RSI is rising',
    '0.52',
    '0.55',
    '0.48',
    '1.03 times',
    'ATR',
    'close location',
    '0.8 move',
    '1.0, 1.8',
    '3.0 move',
    '$0.50 counts',
    'every 10 minutes',
    'every 5 minutes',
    'scans run',
    '3 bars to confirm',
    '5 bars after',
    'trails 0.25',
    'trails 0.20',
    '3:50 PM',
    'strike 1 to 5',
    '10 minute bar',
    '4 hour chart',
    'three targets plus the stop',
    'Position management stops',
];

for (const [name, html] of [['TSLA', TSLA], ['SPY', SPY]]) {
    test(`${name}: no ungrounded claims survive`, () => {
        for (const claim of UNGROUNDED) {
            assert.ok(!html.includes(claim), `${name} still contains: ${claim}`);
        }
    });

    test(`${name}: no engine secret survives in the strategies or FAQ`, () => {
        const s = slice(html);
        assert.ok(s.length > 1000, 'strategies+FAQ slice found');
        for (const secret of SECRETS) {
            assert.ok(!s.includes(secret), `${name} strategies/FAQ still contains: ${secret}`);
        }
        assert.ok(!s.includes('<dt>When it triggers</dt>'), 'no trigger row');
    });

    test(`${name}: every setup shows Contract and Risk only`, () => {
        const s = slice(html);
        const dts = [...s.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]);
        assert.ok(dts.length > 0, 'setup rows found');
        for (const dt of dts) {
            assert.ok(dt === 'Contract' || dt === 'Risk', `unexpected setup row: ${dt}`);
        }
    });

    test(`${name}: track-record strip is present and wired to verdicts`, () => {
        assert.ok(html.includes(`data-verdict-symbol="${name}"`), 'strip symbol');
        for (const field of ['n', 'tp1_rate', 'tp2_rate', 'tp3_rate', 'stop_rate', 'last20_wins', 'window', 'verdict', 'generated_at_et']) {
            assert.ok(html.includes(`data-verdict-field="${field}"`), `strip field ${field}`);
        }
        assert.ok(html.includes('assets/js/signal-page-verdicts.js'), 'verdicts loader');
        assert.ok(!html.toLowerCase().includes('profit factor') || html.includes('No dollar profit factor is shown'), 'no dollar profit factor shown as a number');
    });

    test(`${name}: FAQ section with schema is present`, () => {
        assert.ok(html.includes('<section class="sp-faq'), 'FAQ section');
        assert.ok(html.includes('"@type":"FAQPage"'), 'FAQ schema');
        assert.equal((html.match(/<details>/g) || []).length, 4, 'four FAQ entries');
    });

    test(`${name}: visible FAQ answers match the FAQPage schema exactly`, () => {
        const visible = [...html.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/g)]
            .map((m) => [m[1], m[2]]);
        assert.equal(visible.length, 4, 'four visible answers');
        const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?)<\/script>/)[1]);
        assert.equal(ld.mainEntity.length, 4, 'four schema answers');
        for (const [q, a] of visible) {
            const entry = ld.mainEntity.find((e) => e.name === q);
            assert.ok(entry, `schema question missing: ${q}`);
            assert.equal(entry.acceptedAnswer.text, a, `schema answer differs for: ${q}`);
        }
    });
}

test('TSLA: strategies section has four setups from the revised draft', () => {
    assert.ok(TSLA.includes('Four setups, fixed rules.'), 'strategies heading');
    for (const setup of ['Reversal bounce', 'Breakout', 'Gap and go', 'Earnings and delivery plays']) {
        assert.ok(TSLA.includes(setup), `setup ${setup}`);
    }
    assert.ok(TSLA.includes('Each one has fixed rules and fixed exits.'), 'draft intro');
    assert.ok(TSLA.includes('This is not a separate engine setup. It is the breakout setup applied to a gap open.'), 'gap and go is breakout, not a setup');
    assert.ok(TSLA.includes('The engine has no special setup for these days.'), 'no earnings setup');
    assert.ok(TSLA.includes('The same setups decide every entry, earnings day or not.'), 'same setups on earnings days');
    assert.ok(TSLA.includes('The engine watches Tesla through the session.'), 'draft FAQ');
    assert.ok(TSLA.includes('Force-close Thu 3:30 PM ET'), 'force close 3:30');
    assert.ok(TSLA.includes('30 of 71 trades'), 'FAQ trade count');
});

test('SPY: strategies section has three setups from the revised draft', () => {
    assert.ok(SPY.includes('Three setups, fixed rules.'), 'strategies heading');
    for (const setup of ['Trend continuation', 'VWAP reclaim', 'Range fade']) {
        assert.ok(SPY.includes(setup), `setup ${setup}`);
    }
    assert.ok(SPY.includes('The setup has to hold on more than one timeframe before it fires.'), 'draft trend continuation');
    assert.ok(SPY.includes('The short side fires only as put momentum.'), 'short side is put momentum only');
    assert.ok(SPY.includes('Put reversals are gated off for every symbol since Oct 28, 2026.'), 'put reversals gated off');
    assert.ok(SPY.includes('The engine watches SPY through the session.'), 'draft FAQ');
    assert.ok(SPY.includes('Trend continuation, VWAP reclaim, range fade'), 'snapshot names the three setups');
    assert.ok(SPY.includes('55 of 119 trades'), 'FAQ trade count');
});

test('verdicts.json carries the strip fields for both symbols', () => {
    for (const sym of ['TSLA', 'SPY']) {
        const e = VERDICTS.engines[sym];
        assert.ok(e, `${sym} present`);
        assert.equal(typeof e.n, 'number', `${sym} n`);
        assert.equal(typeof e.tp1_rate, 'number', `${sym} tp1_rate`);
        assert.equal(typeof e.window, 'string', `${sym} window`);
        assert.equal(e.verdict, 'WATCH', `${sym} verdict`);
    }
    assert.ok(VERDICTS.generated_at_et, 'generated_at_et present');
});

test('verdicts loader fetches the published file and never shows a profit factor', () => {
    assert.ok(LOADER.includes('/assets/data/verdicts.json'), 'loader fetches verdicts.json');
    assert.ok(LOADER.includes('data-verdict-field'), 'loader writes strip fields');
    assert.ok(!LOADER.includes('profit_factor'), 'loader never touches profit factor');
});

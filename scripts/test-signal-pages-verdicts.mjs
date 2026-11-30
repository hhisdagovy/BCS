#!/usr/bin/env node
/* test-signal-pages-verdicts.mjs — TSLA and SPY signal pages carry the
 * strategies sections, the live track-record strip, the FAQ, and no
 * ungrounded claims.
 *
 * The strip numbers are baked in at build time from
 * assets/data/verdicts.json and refreshed at render time by
 * assets/js/signal-page-verdicts.js. The strip never shows a dollar
 * profit factor: the trade log records no option exit premium.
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

const UNGROUNDED = [
    'Elon Musk Monitor',
    'Production Alerts',
    'Extremely High',
    'Force-close Thu 3:45 PM ET',
    'Weekly signals',
    'Daily signals',
    'multiple high-quality entries every session',
    '$0.01',
    '0.02 wide',
];

for (const [name, html] of [['TSLA', TSLA], ['SPY', SPY]]) {
    test(`${name}: no ungrounded claims survive`, () => {
        for (const claim of UNGROUNDED) {
            assert.ok(!html.includes(claim), `${name} still contains: ${claim}`);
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
}

test('TSLA: strategies section has four setups with the draft corrections', () => {
    assert.ok(TSLA.includes('Four setups, fixed rules.'), 'strategies heading');
    for (const setup of ['Reversal bounce', 'Breakout', 'Gap and go', 'Earnings and delivery plays']) {
        assert.ok(TSLA.includes(setup), `setup ${setup}`);
    }
    assert.ok(TSLA.includes('This is not a separate engine setup. It is the breakout setup applied to a gap open.'), 'gap and go is breakout, not a setup');
    assert.ok(TSLA.includes('The engine has no special setup for these days.'), 'no earnings setup');
    assert.ok(TSLA.includes('Force-close Thu 3:30 PM ET'), 'force close 3:30');
    assert.ok(TSLA.includes('30 of 71 trades'), 'FAQ trade count');
});

test('SPY: strategies section has three setups with the draft corrections', () => {
    assert.ok(SPY.includes('Three setups, fixed rules.'), 'strategies heading');
    for (const setup of ['Trend continuation', 'VWAP reclaim', 'Range fade']) {
        assert.ok(SPY.includes(setup), `setup ${setup}`);
    }
    assert.ok(SPY.includes('Put reversals are gated off for every symbol since Oct 28, 2026.'), 'put reversals gated off');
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

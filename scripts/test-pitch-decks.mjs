/*
 * Pitch deck record guard (December 18th, 2026).
 *
 * The fundraising and inside-the-algo decks printed the same hand-typed
 * March to June snapshot the sales deck carried: signal totals, a TP1 hit
 * rate, a resolved-trade funnel with bars scaled to counts, per-exit
 * averages, NVDA as live coverage, six-channel roster language, and the
 * dead domain. Both decks are publicly served, PDFs included, so the
 * record belongs on the track record page, where the numbers come from
 * the ledger. These decks carry none of it.
 *
 * This file is separate from scripts/test-sales-deck.mjs on purpose: that
 * guard ships on the sales deck branch, which had not merged when this
 * one was cut from main, and an add/add conflict in one file helps nobody.
 * The leak list below is the sales list plus what these decks added
 * (funnel counts, era counts, "roughly half", runners paying for the
 * rest), and its percentage pattern drops the trailing word boundary:
 * 49%</div> has no boundary after the percent sign, so the sales guard
 * would miss it. Fix that pattern when the guards merge on main.
 *
 * Investor promises are not this test's job. Claims like high-margin
 * recurring revenue or a placeholder raise amount need a human call, not
 * a regex, and they were flagged in the handoff rather than softened.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const DECKS = {
    'fundraising deck': 'pitch-decks/bcs-fundraising-deck.html',
    'inside-the-algo deck': 'pitch-decks/bcs-inside-the-algo.html',
};

const copyOf = {};
for (const [name, path] of Object.entries(DECKS)) {
    const html = await readFile(join(repoRoot, path), 'utf8');
    // Visible copy only: CSS widths and script thresholds are not record
    // numbers. Inline styles stay in, so a bar scaled to a count with
    // width:47% still trips the percentage guard.
    copyOf[name] = html
        .replace(/<style[\s\S]*?<\/style>/g, '')
        .replace(/<script[\s\S]*?<\/script>/g, '');
}

const LEAKS = [
    [/\bwin rate\b/i, 'win rate'],
    [/\bhit rate\b/i, 'hit rate'],
    [/\d+(?:\.\d+)?\s*(?:%|percent\b)/i, 'hand-typed percentage or count-scaled bar'],
    [/\b\d+\s+(?:signals|trades|losers|winners|stops|continuations)\b/i, 'hand-typed count'],
    [/\b(?:signals|trades)\s+all-time\b/i, 'all-time total'],
    [/\bstops hit\b/i, 'hand-typed stop count'],
    [/\bran to TP3\b/i, 'hand-typed runner count'],
    [/\bresolved\b/i, 'resolved-set snapshot'],
    [/\broughly half\b/i, 'hit rate wearing words'],
    [/\bpaid for the rest\b/i, 'return claim about runners'],
    [/\baveraging\b|\baverages are\b/i, 'hand-typed averages'],
    [/March[–-]June/i, 'stale snapshot window'],
    [/\bNVDA\b/, 'NVDA is not live coverage and is not sold in the decks'],
    [/\bshadow\b/i, 'internal engine status'],
    [/\bverdict\b/i, 'internal assessment language'],
    [/bluechipsignals\.online/i, 'dead domain'],
    [/\bsix\s+(?:names|tickers|channels|single|signal|large-cap)\b/i, 'stale six-channel roster'],
    [/\bfirst six\b/i, 'stale six-channel roster'],
    [/\bSingle Channel\b/, 'old plan name'],
    [/\bFull Bundle\b/, 'old plan name'],
    [/—/, 'em dash'],
];

for (const [name, copy] of Object.entries(copyOf)) {
    for (const [pattern, label] of LEAKS) {
        test(`${name}: no ${label}`, () => {
            const hit = copy.match(pattern);
            assert.ok(!hit, `${label} leaked: ${hit && hit[0]}`);
        });
    }
    test(`${name}: the record points at the ledger`, () => {
        assert.ok((copy.match(/https:\/\/bcs\.ad\/track-record/g) || []).length >= 1,
            'record slide links the ledger');
        assert.ok(copy.includes('Past performance does not predict future results.'),
            'past performance footnote stays');
        assert.ok(copy.includes('no snapshot') || copy.includes('no percentages'),
            'deck says why it prints no figures');
    });
}

test('fundraising deck: pricing matches the live founding plans without a roster', () => {
    const copy = copyOf['fundraising deck'];
    for (const s of ['Vigil', 'Signum', '$1,995', '$4,995', '$2,995 / year', '$9,995 / year',
        '100 lifetime members', 'bcs.ad/pricing', 'tool access']) {
        assert.ok(copy.includes(s), `pricing keeps ${s}`);
    }
    assert.ok(!/\bOculus\b/.test(copy), 'Oculus is a pricing preview, not a deck plan');
    assert.ok(copy.includes('examples of live coverage, not the full roster'),
        'ticker strip is labelled as examples');
    assert.ok(copy.includes('Not an offer to sell securities.'), 'securities footnote stays');
    assert.equal((copy.match(/class="slide/g) || []).length, 10, 'ten slides');
});

test('inside-the-algo deck: exits are named without counts', () => {
    const copy = copyOf['inside-the-algo deck'];
    for (const s of ['TP3 Final Target', 'Initial Stop Hit', 'Continuation Failed',
        'Trailing Stop Hit', 'Time-Based Close', 'Losses', 'published, not buried.']) {
        assert.ok(copy.includes(s), `exit discipline keeps ${s}`);
    }
    assert.equal((copy.match(/class="slide/g) || []).length, 9, 'nine slides');
});

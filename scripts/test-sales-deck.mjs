/*
 * Sales deck record guard (December 18th, 2026).
 *
 * The deck printed a hand-typed March to June snapshot for months after
 * that window closed: win rates and counts per ticker, an all-time total,
 * a TP1 hit rate, and NVDA sold as a channel long after its engine left
 * live coverage. The record belongs on the track record page, where the
 * numbers come from the ledger, so this deck carries none of it. The
 * illustrative signal card stays, labelled as an example of the format.
 * Pricing on the deck is limited to the founding prices and future
 * annual rates; the current engine list lives on the pricing page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = await readFile(join(repoRoot, 'pitch-decks/bcs-sales-deck.html'), 'utf8');
// Visible copy only: CSS widths and script thresholds are not record numbers.
const copy = html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<script[\s\S]*?<\/script>/g, '');

const LEAKS = [
    [/\bwin rate\b/i, 'win rate'],
    [/\bhit rate\b/i, 'hit rate'],
    [/\d+(?:\.\d+)?\s*(?:%|percent\b)/i, 'hand-typed percentage'],
    // No trailing word boundary after %: 49%</div> has none, and the old
    // pattern missed every percentage in the pre-strip deck.
    [/\b\d+\s+(?:signals|trades)\b/i, 'hand-typed signal or trade count'],
    [/\b(?:signals|trades)\s+all-time\b/i, 'all-time total'],
    [/\bstops hit\b/i, 'hand-typed stop count'],
    [/\bran to TP3\b/i, 'hand-typed runner count'],
    [/\bresolved\b/i, 'resolved-set snapshot'],
    [/\bNVDA\b/, 'NVDA is not live coverage and is not sold in the deck'],
    [/\bshadow\b/i, 'internal engine status'],
    [/\bverdict\b/i, 'internal assessment language'],
    [/bluechipsignals\.online/i, 'dead domain'],
    [/\bsix\s+(?:names|tickers|channels|single|signal)\b/i, 'stale six-channel roster'],
    [/—/, 'em dash'],
];

for (const [pattern, label] of LEAKS) {
    test(`sales deck: no ${label}`, () => {
        const hit = copy.match(pattern);
        assert.ok(!hit, `${label} leaked: ${hit && hit[0]}`);
    });
}

test('sales deck: record and coverage point at the ledger', () => {
    assert.ok((copy.match(/https:\/\/bcs\.ad\/track-record/g) || []).length >= 2,
        'track record slide and coverage slide both link the ledger');
    assert.ok(copy.includes('Losses included.'), 'losses stay in the pitch');
    assert.ok(copy.includes('Past performance does not predict future results.'),
        'past performance footnote stays');
});

test('sales deck: pricing matches the live founding plans without a roster', () => {
    for (const s of ['Vigil', 'Signum', '$1,995', '$4,995', '$2,995 per year', '$9,995 per year', '100 seats']) {
        assert.ok(copy.includes(s), `pricing keeps ${s}`);
    }
    assert.ok(copy.includes('https://bcs.ad/pricing'), 'CTA goes to live pricing');
    assert.ok(!copy.includes('Single Channel'), 'old plan name gone');
    assert.ok(!copy.includes('Full Bundle'), 'old plan name gone');
});

test('sales deck: illustrative signal stays labelled', () => {
    assert.ok(copy.includes('Illustrative signal layout.'), 'example card is labelled');
    assert.equal((copy.match(/class="slide/g) || []).length, 8, 'eight slides');
});

/*
 * Pitch deck record guard (December 18th, 2026).
 *
 * The sales deck printed a hand-typed March to June snapshot for months
 * after that window closed: win rates and counts per ticker, an all-time
 * total, a TP1 hit rate, and NVDA sold as a channel long after its engine
 * left live coverage. The fundraising and inside-the-algo decks carried
 * the same snapshot in other shapes. The record belongs on the track
 * record page, where the numbers come from the ledger, so no deck in
 * pitch-decks/ carries any of it. The illustrative signal card on the
 * sales deck stays, labelled as an example of the format. Pricing is
 * limited to the founding prices and future annual rates; the current
 * engine list lives on the pricing page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const deckFiles = (await readdir(join(repoRoot, 'pitch-decks')))
    .filter((f) => f.endsWith('.html'))
    .sort();
assert.ok(deckFiles.length >= 3, 'pitch decks found');
// The fundraising deck is unpublished (see UNPUBLISHED_FILES in
// build-pages-artifact.mjs), but its source stays under this guard, so
// it can't rot into hand-typed numbers while it waits for a real raise.
assert.ok(deckFiles.includes('bcs-fundraising-deck.html'),
    'hidden fundraising deck still scanned at the source');
// Visible copy only: CSS widths and script thresholds are not record numbers.
const visible = (html) => html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<script[\s\S]*?<\/script>/g, '');
const decks = new Map();
for (const file of deckFiles) {
    decks.set(file, visible(await readFile(join(repoRoot, 'pitch-decks', file), 'utf8')));
}
const copy = decks.get('bcs-sales-deck.html');
assert.ok(copy, 'sales deck found');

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
    [/\b(?:\d+\s+resolved|resolved\s+(?:trades|set|outcomes?|data))\b/i, 'resolved-set snapshot'],
    [/\bNVDA\b/, 'NVDA is not live coverage and is not sold in the deck'],
    [/\bshadow\b/i, 'internal engine status'],
    [/\bverdict\b/i, 'internal assessment language'],
    [/bluechipsignals\.online/i, 'dead domain'],
    [/\bsix\s+(?:names|tickers|channels|single|signal|large-cap)\b/i, 'stale six-channel roster'],
    [/\b\d+\s+(?:losing|initial stops|failed continuations)\b/i, 'hand-typed loss count'],
    [/\bhalf of signals\b/i, 'hand-typed hit-rate claim in words'],
    [/\bavg\s*[+-]?\d/i, 'hand-typed average move'],
    [/—/, 'em dash'],
];

for (const [file, deckCopy] of decks) {
    for (const [pattern, label] of LEAKS) {
        test(`${file}: no ${label}`, () => {
            const hit = deckCopy.match(pattern);
            assert.ok(!hit, `${label} leaked in ${file}: ${hit && hit[0]}`);
        });
    }
    test(`${file}: points at the track record on bcs.ad`, () => {
        assert.ok(deckCopy.includes('bcs.ad/track-record'),
            `${file} links the ledger instead of printing it`);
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

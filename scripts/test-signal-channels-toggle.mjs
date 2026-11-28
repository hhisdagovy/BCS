/* Signal Channels view toggle: the Grid/Card button must keep one size.
 *
 * The toggle used to swap between a FontAwesome grip glyph (Card View)
 * and a 32px BCS sectors image (Grid View). The glyph renders at the
 * button's 0.68rem font size, so clicking into Card View shrank the
 * button from ~45px to ~32px and narrowed it, and the two states did
 * not even use the same icon system. Both states now use a BCS image
 * at the same size, so the button never changes size, and the label
 * stays wrapped in a <span> so the phone icon-only rule keeps working
 * after a toggle. The focus ring is the brand gold, never the browser
 * blue.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import test from 'node:test';

const jsSrc = fs.readFileSync(new URL('../assets/js/signal-channels.js', import.meta.url), 'utf8');
const cssSrc = fs.readFileSync(new URL('../assets/css/signal-channels.css', import.meta.url), 'utf8');
const dashCss = fs.readFileSync(new URL('../assets/css/pages/dashboard.css', import.meta.url), 'utf8');
const htmlSrc = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');

test('channels toggle: both states use a BCS image icon, no FontAwesome', () => {
    assert.doesNotMatch(jsSrc, /fa-grip-horizontal/, 'no FA grip glyph left in the channels script');
    const on = jsSrc.match(/gridBtn\.innerHTML = on\s*\n\s*\? '([^']+)'/);
    const off = jsSrc.match(/\n\s*: '([^']+)'/);
    assert.ok(on, 'Card View branch found');
    assert.ok(off, 'Grid View branch found');
    assert.match(on[1], /<img class="bcs-icon" src="\/assets\/icons\/layers\.svg"/, 'Card View uses the layers mark');
    assert.match(off[1], /<img class="bcs-icon" src="\/assets\/icons\/sectors\.svg"/, 'Grid View uses the sectors mark');
    assert.match(on[1], /<span>Card View<\/span>/, 'Card View label wrapped in a span');
    assert.match(off[1], /<span>Grid View<\/span>/, 'Grid View label wrapped in a span');
});

test('channels toggle: initial markup matches the Grid View branch', () => {
    assert.match(htmlSrc, /class="sc2-grid-toggle"[^>]*><img class="bcs-icon" src="\/assets\/icons\/sectors\.svg"[^>]*><span>Grid View<\/span>/);
});

test('channels toggle: gold focus ring, no browser blue', () => {
    assert.match(cssSrc, /\.sc2-grid-toggle:focus-visible \{\s*outline: 2px solid var\(--primary-gold\);/);
});

test('channels rows: row weather is state + R on one line, no subtexts', () => {
    assert.match(cssSrc, /\.sc2-weather-row \.sc2-weather \{[^}]*display: grid;/);
    assert.match(cssSrc, /\.sc2-weather-row \.sc2-weather \{[^}]*grid-template-columns: auto auto;/);
    assert.match(cssSrc, /\.sc2-weather-row \.sc2-weather-label \{ display: none; \}/);
    assert.match(cssSrc, /\.sc2-weather-row \[data-weather-rank\] \{ display: none; \}/);
    assert.match(cssSrc, /\.sc2-weather-row \.sc2-weather-sample,\s*\.sc2-weather-row \.sc2-weather-streak \{ display: none; \}/);
});

test('channels rows: no stock prices, rank left, chevron right', () => {
    assert.doesNotMatch(htmlSrc, /class="sc-quote loading" data-quote/, 'no quote block left in the static rows');
    assert.match(jsSrc, /insertAdjacentHTML\('afterbegin', '<span class=/, 'rank element injected at the start of each row');
    assert.match(jsSrc, /data-row-rank>—/, 'rank element carries the data-row-rank hook');
    assert.match(jsSrc, /querySelector\('\[data-row-rank\]'\)/, 'paintWeather updates the row rank');
    assert.match(cssSrc, /\.sc2-row-rank \{[^}]*width: 1\.75rem;/);
    assert.match(cssSrc, /\.sc2-grid-mode \.stock-row-main \.sc2-weather-row \{ order: 2; \}/);
    assert.match(cssSrc, /\.sc2-grid-mode \.stock-row-main \.sc-chevron \{ order: 3; \}/);
});

test('channels cards: weather only, no bottom half', () => {
    assert.doesNotMatch(jsSrc, /sc2-quote-block/, 'no quote block in the card face');
    assert.doesNotMatch(jsSrc, /sc2-sparkline/, 'no sparkline in the card face');
    assert.doesNotMatch(jsSrc, /sc2-sentiment/, 'no sentiment line in the card face');
    assert.doesNotMatch(jsSrc, /loadSparklines|renderSparkline|TWELVE_DATA_API|sc2OnQuotesUpdate/, 'no sparkline machinery or quote hook left');
    assert.match(cssSrc, /\.sc2-card-face \.sc2-weather \{ border: 0; padding-bottom: 0; \}/, 'no dangling divider under the card weather');
    assert.doesNotMatch(cssSrc, /sc2-quote-block|sc2-sparkline|sc2-sentiment/, 'no dead bottom-half CSS left');
});

test('channels rows: mobile rows size to content, no carousel basis', () => {
    assert.match(cssSrc, /\.sc2-grid-mode \.stock-row \{[^}]*flex: 0 0 auto;/, 'grid-mode rows ignore the carousel flex basis');
    assert.match(dashCss, /\.stock-info \.name\s+\{[^}]*text-overflow: ellipsis;/, 'long names truncate instead of wrapping on phones');
    assert.match(dashCss, /\.sc-chevron\.bcs-icon \{ width: 16px; height: 16px; \}/, 'row chevron renders at its own size, not 32px');
});

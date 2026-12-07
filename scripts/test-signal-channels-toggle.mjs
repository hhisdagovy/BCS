/* Signal Channels view: no toggle. Mobile is always the rows view,
 * desktop is always the cards view, and the mode follows the 768px
 * breakpoint (flipping on resize). The old Grid/Card toggle button is
 * gone, with its label/icon swap logic and its CSS. The View Guide
 * button stays, with its gold focus ring.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import test from 'node:test';

const jsSrc = fs.readFileSync(new URL('../assets/js/signal-channels.js', import.meta.url), 'utf8');
const cssSrc = fs.readFileSync(new URL('../assets/css/signal-channels.css', import.meta.url), 'utf8');
const dashCss = fs.readFileSync(new URL('../assets/css/pages/dashboard.css', import.meta.url), 'utf8');
const htmlSrc = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');

test('channels view: no toggle button, mode follows the 768px breakpoint', () => {
    assert.doesNotMatch(htmlSrc, /sc2-grid-toggle/, 'no toggle button in the header');
    assert.doesNotMatch(cssSrc, /sc2-grid-toggle/, 'no dead toggle CSS left');
    assert.doesNotMatch(jsSrc, /gridBtn|sc2-grid-toggle/, 'no toggle wiring left in the channels script');
    assert.match(jsSrc, /matchMedia\('\(max-width: 768px\)'\)/, 'mode follows the 768px breakpoint');
    assert.match(jsSrc, /classList\.toggle\('sc2-grid-mode', mobile\)/, 'mode applies the grid class on mobile');
    assert.match(jsSrc, /addEventListener\('change', applyChannelMode\)/, 'mode flips on resize');
});

test('replacement dashboard uses the compact ticker tape instead of the legacy header', () => {
    assert.doesNotMatch(htmlSrc, /id="sc2-guide-btn"/);
    assert.match(htmlSrc, /id="db-watch-list"/);
    assert.match(cssSrc, /\.sc2-header-actions \.signals-link:focus-visible \{\s*outline: 2px solid var\(--primary-gold\);/, 'gold focus ring on View Guide, no browser blue');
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

test('channels cards: AI score on the face, badge on the row', () => {
    assert.match(jsSrc, /<div class="sc2-ai" data-ai>/, 'card face carries the AI score line');
    assert.match(jsSrc, /data-ai-call/, 'card face carries the AI call hook');
    assert.match(jsSrc, /data-ai-badge/, 'row carries the AI badge hook');
    assert.match(jsSrc, /chevron.insertAdjacentHTML\('beforebegin', badge\)/, 'badge sits before the chevron');
    assert.match(jsSrc, /data-ai-detail/, 'detail carries the AI reasoning block');
    assert.match(cssSrc, /\.sc2-ai \{[^}]*display: flex;/, 'AI score line styles present');
    assert.match(cssSrc, /\.sc2-ai-bull \{ color: #4ade80; \}/, 'BULL AI color is dashboard green');
    assert.match(cssSrc, /\.sc2-ai-bear \{ color: #f87171; \}/, 'BEAR AI color is dashboard red');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row-main \.sc2-ai-badge \{ order: 1; \}/, 'badge orders between the name and the weather row on phones');
    assert.match(cssSrc, /\.sc2-ai-detail-head \{/, 'AI detail heading styles present');
});

test('channels rows: mobile expand is one region, detail flows out of the row', () => {
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \{[^}]*background: transparent;[^}]*border-radius: 12px;[^}]*border-bottom-color: transparent;/, 'expanded row shares the panel background, no separate highlighted surface');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-main \{[^}]*background: transparent;/, 'row-main goes transparent so the row surface shows through');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-detail \{[^}]*padding: 0\.75rem 0 0\.95rem;[^}]*border-width: 1px 0 0;[^}]*background: transparent;/, 'detail carries no side or bottom border or background of its own in grid mode');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-detail \{[^}]*border-color: rgba\(255, 255, 255, 0\.06\);/, 'detail zones are split by a top seam that appears with the open');
});

test('channels rows: stat tiles share the row background, no highlighted boxes', () => {
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.sc-stat \{[^}]*background: transparent;[^}]*border-color: transparent;/, 'grid-mode stat tiles carry no tile background or border of their own');
    assert.match(dashCss, /\.sc-stat \{[^}]*background: rgba\(15,19,32,0\.6\);[^}]*border: 1px solid rgba\(255,255,255,0\.06\);[^}]*border-radius: 10px;/, 'desktop stat tiles keep their own surface (grid-mode rule overrides it)');
});

test('channels rows: pull-down animates the true content height', () => {
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row-detail \{[^}]*display: grid;[^}]*grid-template-rows: 0fr;[^}]*transition: grid-template-rows 0\.45s cubic-bezier\(0\.4, 0, 0\.2, 1\), padding 0\.45s cubic-bezier\(0\.4, 0, 0\.2, 1\);/, 'collapsed detail is a 0fr grid row with a pull-down transition');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-detail \{[^}]*display: grid;[^}]*grid-template-rows: 1fr;/, 'expanded detail stays a grid (the base expanded rule sets display:block)');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row:not\(\.expanded\) \.stock-row-detail \{[^}]*display: grid;/, 'grid-mode display outranks the base display:none so the open can animate');
    assert.doesNotMatch(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-detail \{[^}]*max-height: 1100px;/, 'no fixed max-height cap driving the timing');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row-detail \.sc-detail-inner \{[^}]*opacity: 0;[^}]*transform: translateY\(-8px\);/, 'content starts faded and risen inside the closed panel');
    assert.match(cssSrc, /\.card-stocks\.sc2-panel\.sc2-grid-mode \.stock-row\.expanded \.stock-row-detail \.sc-detail-inner \{[^}]*opacity: 1;[^}]*transform: translateY\(0\);/, 'content settles as the panel opens');
    assert.match(cssSrc, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.stock-row-detail[\s\S]*?transition: none;/, 'reduced motion disables the pull-down');
});

test('channels rows: mobile rows size to content, no carousel basis', () => {
    assert.match(cssSrc, /\.sc2-grid-mode \.stock-row \{[^}]*flex: 0 0 auto;/, 'grid-mode rows ignore the carousel flex basis');
    assert.match(dashCss, /@media \(max-width: 520px\)[\s\S]*?\.stock-info \.name \{ display: none; \}/, 'full company names are hidden in the mobile rows');
    assert.match(dashCss, /\.sc-chevron\.bcs-icon \{ width: 16px; height: 16px; \}/, 'row chevron renders at its own size, not 32px');
});

// Signal history: the Position Sizing / modeled-return section is gone.
// Hamza 2026-11-28: remove the potential return section (account-size slider,
// modeled ending balance, replay stat strip, skipped note, modeled-outcome
// disclaimer). The whole feature goes in lockstep: markup, its CSS, and the
// JS feed (fetch + render + slider wiring + the bcs-replay import in this
// page). bcs-replay.mjs itself STAYS: the public track record still uses it.
//
// NOTE 2026-11-30: the real recorded P&L (realized_pnl, engine PR #131) is
// a DIFFERENT feature and is allowed here. It shows only dollars from real
// recorded premiums; a modeled trade carries null, never a dollar figure.
// The forbidden list below guards the modeled section's identifiers, not
// the word P&L itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'signal-history.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'assets/js/pages/signal-history-app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/css/pages/signal-history.css'), 'utf8');

test('history page has no modeled-return section', () => {
    for (const s of [
        'hist-pnl-card', 'hpn-', 'Modeled ending balance', 'modeled outcome',
        'Signals replayed', 'Peak balance', 'Deepest drawdown', 'Period covered',
        'Over $100k? Enter an amount', 'hpnAccount', 'hpnEnding',
    ]) {
        assert.ok(!html.includes(s), 'signal-history.html still has ' + s);
    }
    for (const s of [
        'hist-pnl-card', 'hpn', 'runReplay', 'normalizeSignals',
        'MEASURED_ASSUMPTIONS', 'pnlEl', 'pnlMoney',
    ]) {
        assert.ok(!appJs.includes(s), 'signal-history-app.js still has ' + s);
    }
    // The real recorded P&L is allowed, and only with real dollars.
    assert.ok(appJs.includes('realizedPnl'), 'real P&L plumbing missing');
    assert.ok(appJs.includes('r.realized_pnl != null'), 'P&L total must count only recorded rows');
    for (const s of ['hist-pnl-card', 'hpn']) {
        assert.ok(!css.includes(s), 'signal-history.css still has ' + s);
    }
});

test('history page has no page header', () => {
    // Hamza 2026-11-28: remove the "Signal History" header for now. The whole
    // .sh-page-header block goes, and the nav clearance it provided (7.5rem
    // desktop, 5.5rem mobile) moves onto .main-content so the card does not
    // slide under the fixed 64px nav. The <title> stays for the tab and SEO.
    assert.ok(!html.includes('sh-page-header'), 'header element still in the page');
    assert.ok(!html.includes('sh-page-title'), 'header title still in the page');
    assert.ok(html.includes('<title>Signal History - Blue Chip Signals</title>'), 'tab title still in the page');
    assert.ok(!css.includes('sh-page-header'), 'header rule still in the stylesheet');
    assert.ok(!css.includes('sh-page-title'), 'title rule still in the stylesheet');
    assert.ok(css.includes('padding: 7.5rem 2rem 3rem;'), 'desktop nav clearance moved to .main-content');
    assert.ok(css.includes('padding: 5.5rem 1rem 2rem;'), 'mobile nav clearance moved to .main-content');
});

test('history page has no archive subtitle', () => {
    // Hamza 2026-11-28: remove "Complete archive of every signal sent to
    // your channels." The subtitle element and its CSS go together.
    assert.ok(!html.includes('Complete archive of every signal'), 'subtitle text still in the page');
    assert.ok(!html.includes('sh-page-sub'), 'subtitle element still in the page');
    assert.ok(!css.includes('sh-page-sub'), 'subtitle rule still in the stylesheet');
    assert.ok(html.includes('<title>Signal History - Blue Chip Signals</title>'), 'tab title still in the page');
});

test('keeps: the rest of the history page and the shared replay engine', () => {
    // The page around the removed section still stands.
    assert.ok(html.includes('hist-filters'), 'filters card still in the page');
    assert.ok(html.includes('hist-hm-body'), 'activity wheel still in the page');
    assert.ok(appJs.includes('fetchStatsDataset'), 'stats dataset still fetched');
    assert.ok(appJs.includes('wireFilters'), 'filters still wired');
    assert.ok(appJs.includes('fetchSignalHeatmap'), 'activity wheel still fetched');
    // The engine lives on for the public track record.
    assert.ok(fs.existsSync(path.join(root, 'assets/js/bcs-replay.mjs')), 'bcs-replay.mjs still exists');
    const trackJs = fs.readFileSync(path.join(root, 'assets/js/pages/track-record-app.js'), 'utf8');
    assert.ok(trackJs.includes('bcs-replay'), 'track record still uses the replay engine');
});

test('expanded detail spans all nine table columns', () => {
    // Hamza Dec 3: the expanded detail box stopped right at the Log
    // column. The table has nine columns (Date, Ticker, Direction,
    // Outcome, Entry, Premium, P&L, Trend, Action) but the expansion cell
    // spanned only eight, so the panel ended one column short and the
    // wide screen sat empty to its right. Nine spans the table.
    assert.ok(html.includes('>Action</th>'), 'table has an Action column');
    const thCount = (html.match(/<th[\s>]/g) || []).length;
    assert.equal(thCount, 9, 'table has nine columns, got ' + thCount);
    assert.ok(appJs.includes('expCell.colSpan = 9;'), 'expansion cell spans nine');
    assert.ok(!appJs.includes('expCell.colSpan = 8;'), 'no eight-column span survives');
});

test('row action icons align to the right edge', () => {
    // Hamza Dec 3: keep the pencil, move it right. The Log button and
    // the pencil sit in the Action column; they were left-aligned in a
    // wide column, so they sat short of the widened panel edge. Right
    // alignment puts them on the edge the detail panel now reaches.
    assert.ok(css.includes('.hist-action-cell { display: flex; align-items: center; justify-content: flex-end;'),
        'action cell right-aligns its buttons');
    assert.ok(appJs.includes('hist-edit-btn'), 'pencil edit button still rendered');
    assert.ok(appJs.includes('openEditSignal'), 'pencil still opens the edit modal');
});

test('stats and wheel page past the 1,000-row PostgREST cap', () => {
    // Hamza 2026-12-05: the Signals KPI stuck at 1,000. The page asked for
    // .limit(2000) but PostgREST caps every response at 1,000 rows, so the
    // oldest signals were silently dropped and the count could never move.
    // Both the stats dataset and the activity wheel now read every row
    // through a paged .range() helper with a page cap.
    assert.ok(appJs.includes('fetchAllHistoryRows'), 'paged fetch helper exists');
    assert.ok(appJs.includes('.range(from, from + HIST_PAGE_SIZE - 1)'), 'helper pages with .range()');
    assert.ok(!appJs.includes('.limit(2000);'), 'no single-request 2000 cap survives');
    assert.ok(appJs.includes('HIST_PAGE_SIZE = 1000'), 'page size matches the PostgREST cap');
    assert.ok(appJs.includes('HIST_MAX_PAGES = 12'), 'page cap stops a runaway');
    // Both callers use the helper.
    const uses = (appJs.match(/fetchAllHistoryRows\(\(\) => \{/g) || []).length;
    assert.equal(uses, 2, 'stats dataset and wheel both page, got ' + uses);
    // The wheel query carries an ORDER BY so paging is stable.
    const heatStart = appJs.indexOf('async function fetchSignalHeatmap');
    const heatEnd = appJs.indexOf('async function fetchTotalSignalCount', heatStart);
    const heatmap = appJs.slice(heatStart, heatEnd);
    assert.ok(heatmap.includes(".order('timestamp'"), 'wheel query orders by timestamp for stable paging');
});

test('history header is stacked: wheel on top, stats under it, controls under the stats', () => {
    // Hamza 2026-12-03 (C1d stacked): the circle sits in the middle, the
    // four stats run right under it, and the Signal Activity controls sit
    // under the stats. Frameless, no card border. The JS hooks stay put:
    // period buttons still drive the stats, the year toggle still drives
    // the wheel, the label and the info tooltip ride with the controls row.
    const wheelPos = html.indexOf('id="hist-hm-body"');
    const statsPos = html.indexOf('id="hist-stats-card"');
    const kpisPos = html.indexOf('id="hsh-kpis"');
    const controlsPos = html.indexOf('hist-controls-row');
    const bodyPos = html.indexOf('id="hist-stats-body"');
    assert.ok(wheelPos > 0 && statsPos > wheelPos, 'wheel panel must come before the stats card');
    assert.ok(kpisPos > statsPos, 'KPIs live inside the stats card');
    assert.ok(controlsPos > kpisPos, 'controls row sits under the KPIs');
    assert.ok(bodyPos > controlsPos, 'per-ticker cards sit under the controls row');
    assert.ok(html.includes('id="hist-hm-year-toggle"'), 'year toggle still in the page');
    assert.ok(html.includes('id="pa-year-label"'), 'activity label still in the page');
    assert.ok(html.includes('id="pa-info-tooltip"'), 'wheel info tooltip still in the page');
    assert.equal((html.match(/class="hsp-period-btn/g) || []).length, 6, 'six period buttons');
    // The old two-column split and the wheel-panel header are gone.
    assert.ok(!html.includes('class="pa-header"'), 'wheel-panel header is gone, controls live in the row');
    assert.ok(css.includes('grid-template-columns: repeat(4, 1fr)'), 'KPIs run four across, no fourth-item wrap');
    assert.ok(!css.includes('grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr)'), 'two-column overview split is gone');
    assert.ok(css.includes('.hist-overview {'), 'overview rule still in the stylesheet');
    assert.ok(css.includes('.hist-controls-row'), 'controls-row rule still in the stylesheet');
});

test('history table has a Trend column and the Action header sits above the action buttons', () => {
    // Hamza Dec 6: a trendline per row, and the Action header moved so it
    // sits above the Log/pencil buttons. The Trend column sits between
    // P&L and Action, so Action shifts to the far right edge.
    const pnlPos = html.indexOf('<th>P&amp;L</th>');
    const trendPos = html.indexOf('<th>Trend</th>');
    const actionPos = html.indexOf('>Action</th>');
    assert.ok(pnlPos > 0 && trendPos > pnlPos, 'Trend header follows the P&L header');
    assert.ok(actionPos > trendPos, 'Action header follows the Trend header');
    assert.ok(html.includes('<th style="text-align:right">Action</th>'),
        'Action header is right-aligned, above the right-aligned buttons');
    // The loading and empty states span all nine columns.
    assert.ok(!html.includes('colspan="7"'), 'no seven-column loading row survives');
    assert.ok(!html.includes('colspan="8"'), 'no eight-column loading row survives');
    assert.ok(appJs.includes('colspan="9"'), 'empty state spans nine columns');
    // Each row carries a trend cell with the data the sparkline needs.
    assert.ok(appJs.includes('hist-trend-cell'), 'rows render a trend cell');
    assert.ok(appJs.includes('data-entry-date'), 'trend cell carries the entry date');
    assert.ok(appJs.includes('data-close-date'), 'trend cell carries the close date');
    // The sparkline loads lazily from the same replay bars as the Play
    // chart, cached by symbol+date, and draws an SVG polyline.
    assert.ok(appJs.includes('fetchTrendBars'), 'trend bars fetch exists');
    assert.ok(appJs.includes('observeTrendSparklines'), 'trend observer exists');
    assert.ok(appJs.includes('IntersectionObserver'), 'trendlines load lazily on scroll');
    assert.ok(appJs.includes("if (Array.isArray(b)) return b[4];"),
        'replay bars are arrays [t,o,h,l,c,v], close is index 4');
    assert.ok(appJs.includes('<polyline points="'), 'sparkline draws an SVG polyline');
    assert.ok(css.includes('.hist-trend-cell'), 'trend cell has a style rule');
    assert.ok(css.includes('.hist-trend svg'), 'trend svg has a style rule');
});

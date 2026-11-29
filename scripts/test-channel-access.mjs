// Channel visibility by membership (Hamza 2026-11-28):
// admin sees all 20 channels, bundle sees the 9 live, single sees only
// their ticker. Rules live in assets/js/channel-access.js (pure module).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const access = await import(path.join(root, 'assets/js/channel-access.js'));
const { visibleChannelTickers, applyChannelVisibilityToPanel, ALL_CHANNEL_TICKERS, LIVE_CHANNEL_TICKERS } = access;

const NINE_LIVE = ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL'];

test('the channel roster is the 20 engine symbols, live is the 9 live engines', () => {
    assert.equal(ALL_CHANNEL_TICKERS.length, 20, 'expected 20 channels');
    assert.deepEqual(LIVE_CHANNEL_TICKERS, NINE_LIVE, 'live list is not the 9 live engines');
    assert.ok(!LIVE_CHANNEL_TICKERS.includes('NVDA'), 'NVDA is shadow, not live');
    for (const t of LIVE_CHANNEL_TICKERS) {
        assert.ok(ALL_CHANNEL_TICKERS.includes(t), 'live ticker missing from the roster: ' + t);
    }
});

test('admin sees every channel, live and shadow', () => {
    assert.deepEqual(visibleChannelTickers({ isStaff: true, plan: 'bundle', allowedTicker: '' }), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers({ isStaff: true, plan: 'single', allowedTicker: 'AAPL' }), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers({ isStaff: true }), ALL_CHANNEL_TICKERS);
});

test('bundle sees all of the live channels and none of the shadow ones', () => {
    const seen = visibleChannelTickers({ isStaff: false, plan: 'bundle' });
    assert.deepEqual(seen, NINE_LIVE, 'bundle does not see exactly the 9 live channels');
    assert.ok(!seen.includes('NVDA') && !seen.includes('TSM') && !seen.includes('BABA'), 'bundle sees a shadow channel');
});

test('single sees only the one channel they paid for', () => {
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single', allowedTicker: 'AAPL' }), ['AAPL']);
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single', allowedTicker: 'aapl' }), ['AAPL'], 'ticker case is not normalized');
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single', allowedTicker: 'GOOGL' }), ['GOOGL']);
});

test('single with no ticker yet sees the list (signals stay blocked separately)', () => {
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single', allowedTicker: '' }), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single' }), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: 'single', allowedTicker: 'XXXX' }), ALL_CHANNEL_TICKERS);
});

test('no plan sees the list (the signal feed blocks, not the rows)', () => {
    assert.deepEqual(visibleChannelTickers({ isStaff: false, plan: '' }), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers({}), ALL_CHANNEL_TICKERS);
    assert.deepEqual(visibleChannelTickers(null), ALL_CHANNEL_TICKERS);
});

// --- DOM application (stub panel, no browser) ---

function stubRow(ticker, selected, expanded) {
    const classes = new Set();
    if (selected) classes.add('sc2-selected');
    if (expanded) classes.add('expanded');
    return {
        dataset: { ticker },
        classList: {
            add: (c) => classes.add(c),
            remove: (c) => classes.delete(c),
            toggle: (c, force) => { if (force) classes.add(c); else classes.delete(c); },
            contains: (c) => classes.has(c)
        },
        _classes: classes
    };
}

function stubPanel(tickers, selectedTicker) {
    const rows = tickers.map((t) => stubRow(t, t === selectedTicker, false));
    return {
        querySelectorAll: (sel) => (sel === '.stock-row[data-ticker]' ? rows : []),
        _rows: rows
    };
}

function stubPanelExpanded(tickers, expandedTicker) {
    const rows = tickers.map((t) => stubRow(t, false, t === expandedTicker));
    return {
        querySelectorAll: (sel) => (sel === '.stock-row[data-ticker]' ? rows : []),
        _rows: rows
    };
}

test('blur: bundle blurs the 11 shadow rows, keeps the 9 live clear', () => {
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'bundle' }), null);
    for (const row of panel._rows) {
        const hidden = row._classes.has('row-blurred');
        if (NINE_LIVE.includes(row.dataset.ticker)) {
            assert.ok(!hidden, row.dataset.ticker + ' is live and should stay visible');
            assert.ok(!row._classes.has('row-locked'), row.dataset.ticker + ' is live and should not be locked');
        } else {
            assert.ok(hidden, row.dataset.ticker + ' is shadow and should be blurred for bundle');
            assert.ok(!row._classes.has('row-locked'), row.dataset.ticker + ' is blurred and must not be dimmed by row-locked');
        }
    }
});

test('blur: single blurs every row except their ticker and re-selects it', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'single', allowedTicker: 'AAPL' }), (t) => selected.push(t));
    for (const row of panel._rows) {
        assert.equal(row._classes.has('row-blurred'), row.dataset.ticker !== 'AAPL', row.dataset.ticker + ' visibility is wrong for single AAPL');
    }
    // SPY was selected and is now hidden, so the first visible row (AAPL) is selected.
    assert.deepEqual(selected, ['AAPL'], 'did not re-select the clear channel after blurring the selected one');
});

test('blur: admin blurs nothing and does not re-select', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ isStaff: true }), (t) => selected.push(t));
    for (const row of panel._rows) {
        assert.ok(!row._classes.has('row-blurred'), row.dataset.ticker + ' should stay clear for admin');
    }
    assert.deepEqual(selected, [], 're-selected for admin when nothing was blurred');
});

test('blur: bundle keeps SPY selected (it is live), so no re-select', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'bundle' }), (t) => selected.push(t));
    assert.deepEqual(selected, [], 're-selected for bundle when the selected channel stayed clear');
});

test('blur: a blurred expanded row (mobile) collapses and the first clear row is selected', () => {
    const selected = [];
    // Mobile grid mode: SPY is expanded, not sc2-selected.
    const panel = stubPanelExpanded(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'single', allowedTicker: 'AAPL' }), (t) => selected.push(t));
    const spy = panel._rows.find((r) => r.dataset.ticker === 'SPY');
    assert.ok(spy._classes.has('row-blurred'), 'SPY should be blurred for single AAPL');
    assert.ok(!spy._classes.has('expanded'), 'a blurred row must not stay expanded, or its detail stays visible');
    assert.deepEqual(selected, ['AAPL'], 'did not select the first clear channel after the expanded one was blurred');
});

// --- wiring ---

test('dashboard-app.js wires the visibility rules to the member state', () => {
    const app = read('assets/js/pages/dashboard-app.js');
    assert.ok(app.includes("import { visibleChannelTickers, applyChannelVisibilityToPanel } from '/assets/js/channel-access.js?v=20261128-blur'"), 'dashboard-app does not import the channel access module');
    assert.ok(app.includes('updateDashboard(state, staff)'), 'dashboard does not pass the staff flag into updateDashboard');
    assert.ok(app.includes('applyChannelVisibility(visibleChannelTickers({'), 'dashboard does not apply the visibility rules');
    assert.ok(app.includes('isStaff: Boolean(isStaff)'), 'dashboard does not pass the staff flag to the rules');
    assert.ok(!app.includes("row.classList.add('row-locked')"), 'applyPlanRestrictions still locks rows instead of blurring them');
});

test('row-blurred CSS blurs the stats and keeps the name and logo sharp, and the channels module can select by ticker', () => {
    const css = read('assets/css/pages/dashboard.css');
    assert.ok(css.includes('.stock-row.row-blurred'), 'row-blurred rule missing from dashboard.css');
    assert.ok(css.includes('.stock-row.row-blurred .sc2-ai,'), 'row-blurred does not blur the card-face AI score');
    assert.ok(css.includes('.stock-row.row-blurred .sc2-weather,'), 'row-blurred does not blur the card-face weather');
    assert.ok(css.includes('.stock-row.row-blurred .sc2-ai-badge,'), 'row-blurred does not blur the mobile row AI badge');
    assert.ok(css.includes('.stock-row.row-blurred .sc2-weather-row,'), 'row-blurred does not blur the mobile row weather');
    assert.ok(css.includes('filter: blur(12px);'), 'row-blurred does not apply a blur filter');
    assert.ok(!css.includes('.stock-row.row-hidden'), 'row-hidden rule is still in dashboard.css');
    const channels = read('assets/js/signal-channels.js');
    assert.ok(channels.includes('global.sc2SelectChannel = function (ticker)'), 'signal-channels does not expose sc2SelectChannel');
    assert.ok(channels.includes("row.classList.contains('row-blurred')"), 'selectChannel does not refuse blurred rows');
    const html = read('dashboard.html');
    for (const t of ALL_CHANNEL_TICKERS) {
        assert.ok(html.includes('data-ticker="' + t + '"'), 'dashboard row missing for ' + t);
    }
});

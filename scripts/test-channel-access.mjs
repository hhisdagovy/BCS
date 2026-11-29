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

function stubRow(ticker, selected) {
    const classes = new Set(selected ? ['sc2-selected'] : []);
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
    const rows = tickers.map((t) => stubRow(t, t === selectedTicker));
    return {
        querySelectorAll: (sel) => (sel === '.stock-row[data-ticker]' ? rows : []),
        _rows: rows
    };
}

test('hiding: bundle hides the 11 shadow rows, keeps the 9 live', () => {
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'bundle' }), null);
    for (const row of panel._rows) {
        const hidden = row._classes.has('row-hidden');
        if (NINE_LIVE.includes(row.dataset.ticker)) {
            assert.ok(!hidden, row.dataset.ticker + ' is live and should stay visible');
            assert.ok(!row._classes.has('row-locked'), row.dataset.ticker + ' is live and should not be locked');
        } else {
            assert.ok(hidden, row.dataset.ticker + ' is shadow and should be hidden for bundle');
            assert.ok(row._classes.has('row-locked'), row.dataset.ticker + ' is hidden and should also be locked');
        }
    }
});

test('hiding: single hides every row except their ticker and re-selects it', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'single', allowedTicker: 'AAPL' }), (t) => selected.push(t));
    for (const row of panel._rows) {
        assert.equal(row._classes.has('row-hidden'), row.dataset.ticker !== 'AAPL', row.dataset.ticker + ' visibility is wrong for single AAPL');
    }
    // SPY was selected and is now hidden, so the first visible row (AAPL) is selected.
    assert.deepEqual(selected, ['AAPL'], 'did not re-select the visible channel after hiding the selected one');
});

test('hiding: admin hides nothing and does not re-select', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ isStaff: true }), (t) => selected.push(t));
    for (const row of panel._rows) {
        assert.ok(!row._classes.has('row-hidden'), row.dataset.ticker + ' should stay visible for admin');
    }
    assert.deepEqual(selected, [], 're-selected for admin when nothing was hidden');
});

test('hiding: bundle keeps SPY selected (it is live), so no re-select', () => {
    const selected = [];
    const panel = stubPanel(ALL_CHANNEL_TICKERS, 'SPY');
    applyChannelVisibilityToPanel(panel, visibleChannelTickers({ plan: 'bundle' }), (t) => selected.push(t));
    assert.deepEqual(selected, [], 're-selected for bundle when the selected channel stayed visible');
});

// --- wiring ---

test('dashboard-app.js wires the visibility rules to the member state', () => {
    const app = read('assets/js/pages/dashboard-app.js');
    assert.ok(app.includes("import { visibleChannelTickers, applyChannelVisibilityToPanel } from '/assets/js/channel-access.js'"), 'dashboard-app does not import the channel access module');
    assert.ok(app.includes('updateDashboard(state, staff)'), 'dashboard does not pass the staff flag into updateDashboard');
    assert.ok(app.includes('applyChannelVisibility(visibleChannelTickers({'), 'dashboard does not apply the visibility rules');
    assert.ok(app.includes('isStaff: Boolean(isStaff)'), 'dashboard does not pass the staff flag to the rules');
    assert.ok(!app.includes("row.classList.add('row-locked')"), 'applyPlanRestrictions still locks rows instead of hiding them');
});

test('row-hidden CSS hides the row, and the channels module can select by ticker', () => {
    const css = read('assets/css/pages/dashboard.css');
    assert.ok(css.includes('.stock-row.row-hidden'), 'row-hidden rule missing from dashboard.css');
    assert.ok(css.includes('.stock-row.row-hidden {\n            display: none;'), 'row-hidden does not hide the row');
    const channels = read('assets/js/signal-channels.js');
    assert.ok(channels.includes('global.sc2SelectChannel = function (ticker)'), 'signal-channels does not expose sc2SelectChannel');
    const html = read('dashboard.html');
    for (const t of ALL_CHANNEL_TICKERS) {
        assert.ok(html.includes('data-ticker="' + t + '"'), 'dashboard row missing for ' + t);
    }
});

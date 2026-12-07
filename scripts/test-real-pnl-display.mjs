#!/usr/bin/env node
/* test-real-pnl-display.mjs — the real per-trade P&L (engine PR #131,
 * backend PR #753) shows up where a member looks for it:
 *
 *   - Dashboard signal cards: a closed trade with a recorded real P&L
 *     shows a Realized P&L block (dollars per contract, green/red).
 *     Open trades and trades without a recorded P&L show nothing.
 *   - Signal history table: a P&L column, same rule.
 *   - Signal detail panel: exit premium, entry premium, then the
 *     Realized P&L row (bare dollar figure, no source tag, no
 *     per-contract qualifier, no "(real)" on the premium labels)
 *     for closed trades with data, omitted otherwise.
 *   - History stats: a Realized P&L headline KPI summing only rows that
 *     carry a real dollar figure.
 *
 * Honesty fence, verified against the engine source
 * (/root/app/screeners/real_pnl.py): realized_pnl is (exit - entry) * 100,
 * dollars per contract, and is None whenever either premium leg is not
 * real. A modeled trade can never leak a real-looking dollar figure, so
 * "no block / em dash" is the only correct rendering for it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const BACKEND_SIGNALS = read('assets/js/backend-signals.js');
const BACKEND_SIGNALS_DOTS = read('assets/js/backend-signals-dots.js');
const BACKEND_SIGNALS_PNL = read('assets/js/backend-signals-pnl.js');
const HISTORY_APP = read('assets/js/pages/signal-history-app.js');
const DETAIL = read('assets/js/signal-detail.js');
const HISTORY_HTML = read('trade-desk.html');
const DESK_APP = read('assets/js/pages/trade-desk-journal.js');
const DASHBOARD_HTML = read('dashboard.html');
const DASHBOARD_CSS = read('assets/css/pages/dashboard.css');
const LOADER = read('assets/js/lazy-widget-loader.js');
const BACKEND_SIGNALS_PY = read('backend/routes/signals.py');

/* ── Plumb-through: the 8 fields ride every path to the renderers ── */

test('backend API serializer carries all 8 P&L fields', () => {
    for (const f of ['entry_premium_source', 'entry_premium_origin', 'exit_premium_origin',
        'entry_premium_real', 'exit_premium_real', 'realized_pnl', 'premium_source', 'premium_modeled']) {
        assert.ok(BACKEND_SIGNALS_PY.includes(`'${f}':`), `serializer missing ${f}`);
    }
});

test('normalizeSupabaseRow carries all 8 P&L fields', () => {
    for (const f of ['entry_premium_source', 'entry_premium_origin', 'exit_premium_origin',
        'entry_premium_real', 'exit_premium_real', 'realized_pnl', 'premium_source', 'premium_modeled']) {
        assert.ok(BACKEND_SIGNALS.includes(f), `normalizeSupabaseRow missing ${f}`);
    }
});

test('history mapDbRow carries all 8 P&L fields', () => {
    for (const f of ['entryPremiumSource', 'entryPremiumOrigin', 'exitPremiumOrigin',
        'entryPremiumReal', 'exitPremiumReal', 'realizedPnl', 'premiumSource', 'premiumModeled']) {
        assert.ok(HISTORY_APP.includes(f), `mapDbRow missing ${f}`);
    }
});

test('history stats query selects realized_pnl', () => {
    assert.ok(HISTORY_APP.includes('timestamp, realized_pnl'), 'stats select has no realized_pnl');
});

/* ── Dashboard card block: wiring ── */

test('buildRealizedPnlBlock exists and is wired into buildCard', () => {
    // The P&L blocks live in backend-signals-pnl.js (merge-collision split);
    // buildCard in backend-signals.js calls them through window.BCSPnlBlocks.
    assert.ok(BACKEND_SIGNALS_PNL.includes('function buildRealizedPnlBlock(s, h)'), 'block missing from pnl file');
    assert.ok(BACKEND_SIGNALS_PNL.includes('function buildLiveReturnBlock(s, h)'), 'live block missing from pnl file');
    assert.ok(!BACKEND_SIGNALS.includes('function buildRealizedPnlBlock'), 'block still defined in backend-signals.js');
    assert.ok(!BACKEND_SIGNALS.includes('function buildLiveReturnBlock'), 'live block still defined in backend-signals.js');
    assert.ok(BACKEND_SIGNALS.includes('window.BCSPnlBlocks.buildLiveReturnBlock(s, _pnlHelpers) +'),
        'live block not wired through BCSPnlBlocks');
    assert.ok(BACKEND_SIGNALS.includes('window.BCSPnlBlocks.buildRealizedPnlBlock(s, _pnlHelpers) +'),
        'block not wired through BCSPnlBlocks');
    assert.ok(BACKEND_SIGNALS.includes('window.BCSProgressDots.buildProgressDots(s, statusMeta, _dotsHelpers) +'),
        'dots not wired through BCSProgressDots');
    assert.ok(BACKEND_SIGNALS_PNL.includes("if (!h.signalIsClosed(s)) return '';"),
        'block must only render for closed trades');
    assert.ok(BACKEND_SIGNALS_PNL.includes("if (pnl == null || pnl === '' || isNaN(Number(pnl))) return '';"),
        'block must render nothing without a recorded P&L');
    assert.ok(BACKEND_SIGNALS_PNL.includes('Realized P&amp;L'), 'block label missing');
    assert.ok(BACKEND_SIGNALS_PNL.includes('sig-realized-col'), 'block missing its two-column layout');
    assert.ok(BACKEND_SIGNALS_PNL.includes('Exit Premium'), 'exit premium needs its own label');
    assert.ok(BACKEND_SIGNALS_PNL.includes('sig-realized-col-right'), 'P&L column missing');
    // Scoped to the block function: 'per contract' still lives in the
    // live-return explain text elsewhere, which is fine.
    const blockFn = BACKEND_SIGNALS_PNL.slice(BACKEND_SIGNALS_PNL.indexOf('function buildRealizedPnlBlock(s, h)'));
    const blockBody = blockFn.slice(0, blockFn.indexOf('\n    }\n') + 6);
    assert.ok(!blockBody.includes('per contract'), 'card block still says per contract');
    assert.ok(!blockBody.includes('sig-live-total-wrap'), 'card block still renders the old footer');
    assert.ok(!blockBody.includes('Exit $'), 'exit number still carries the Exit prefix');
    assert.ok(!blockBody.includes('sig-live-source'), 'card block still shows a source label');
    assert.ok(BACKEND_SIGNALS_PNL.includes('sig-live-exit'), 'exit premium needs its own span');
    assert.ok(BACKEND_SIGNALS_PNL.includes("(n >= 0 ? '+' : '−')"), 'loss must use the U+2212 minus like the other P&L surfaces');
});

/* ── History table + KPIs: wiring ── */

test('history table has a P&L column and the empty state spans 9 columns', () => {
    assert.ok(HISTORY_HTML.includes('<th>P&amp;L</th>'), 'no P&L header cell');
    assert.ok(HISTORY_APP.includes('colspan="9"'), 'empty state still spans 8');
    assert.ok(HISTORY_APP.includes('const pnlVal'), 'row render has no P&L value');
});

test('history stats panel has a Realized P&L KPI with a coverage label', () => {
    assert.ok(HISTORY_HTML.includes('id="hsh-realized-pnl"'), 'no KPI element');
    assert.ok(HISTORY_HTML.includes('Realized P&amp;L · Nov 30+'), 'KPI label hides the coverage');
    assert.ok(HISTORY_APP.includes('totalRealizedPnl'), 'stats panel never paints the total');
    assert.ok(HISTORY_APP.includes('Nov 30, 2026 onward'), 'KPI tooltip hides the coverage');
});

/* ── Cache busts: every changed link in the chain ── */

test('changed scripts carry a fresh bust', () => {
    assert.ok(LOADER.includes('backend-signals.js?v=20261203-merge-split'), 'backend-signals bust');
    assert.ok(LOADER.includes('backend-signals-dots.js?v=20261203-merge-split'), 'dots bust');
    assert.ok(LOADER.includes('backend-signals-pnl.js?v=20261203-merge-split'), 'pnl bust');
    assert.ok(BACKEND_SIGNALS.includes("bcs-options-pricing.mjs?v=20261130-real-quotes"), 'pricing module bust');
    assert.ok(LOADER.includes('signal-detail.js?v=20261130-spark-current'), 'signal-detail bust in loader');
    assert.ok(DASHBOARD_HTML.includes('lazy-widget-loader.js?v=20261207-workspace'), 'loader bust in dashboard');
    assert.ok(DASHBOARD_HTML.includes('dashboard.css?v=20261202-dot-level-prices'), 'dashboard CSS bust');
    assert.ok(DESK_APP.includes('signal-detail.js?v=20261130-spark-current'), 'signal-detail bust in history');
    assert.ok(DESK_APP.includes('signal-history-app.js?v=20261207-workspace') && HISTORY_HTML.includes('trade-desk-journal.js?v=20261207-workspace'), 'history app bust');
});

/* ── Realized block layout: each label above its own number ── */

test('realized block puts each label above its own number', () => {
    assert.ok(DASHBOARD_CSS.includes('.sig-live-block.sig-realized'), 'no realized block rule');
    assert.ok(DASHBOARD_CSS.includes('.sig-realized-col'), 'no column rule');
    assert.ok(DASHBOARD_CSS.includes('.sig-realized-col-right'), 'no right-column rule');
    assert.ok(DASHBOARD_CSS.includes('margin-left: auto'), 'P&L column must sit right');
    assert.ok(DASHBOARD_CSS.includes('.sig-live-exit'), 'no exit premium style');
    assert.ok(!DASHBOARD_CSS.includes('.sig-live-source'), 'source style still in the card CSS');
    assert.ok(!DASHBOARD_CSS.includes('.sig-live-block.sig-realized .sig-live-main'), 'old head-and-main layout still in CSS');
});

/* ── No vendor name in member-facing copy (Hamza 2026-11-30): the P&L
 * source label reads "Live quote" / "Stored quote", never "Moomoo".
 * The source now lives nowhere in member-facing copy: the card block
 * shows no source line (labels swap, PR #759) and the detail panel
 * carries the bare dollar figure. The data enum values (moomoo_live /
 * moomoo_store, lowercase with underscores) are untouched; only the
 * capitalized display strings are forbidden here. ── */

test('no Moomoo display string in the P&L renderers', () => {
    for (const bad of ['Moomoo live', 'Moomoo stored', 'Live Moomoo', 'Moomoo stored quote']) {
        assert.ok(!BACKEND_SIGNALS.includes(bad), `backend-signals.js still says "${bad}"`);
        assert.ok(!BACKEND_SIGNALS_DOTS.includes(bad), `backend-signals-dots.js still says "${bad}"`);
        assert.ok(!BACKEND_SIGNALS_PNL.includes(bad), `backend-signals-pnl.js still says "${bad}"`);
        assert.ok(!DETAIL.includes(bad), `signal-detail.js still says "${bad}"`);
    }
    assert.ok(!DETAIL.includes("'Live quote'"), 'detail panel still shows a source label');
    assert.ok(!DETAIL.includes("'Stored quote'"), 'detail panel still shows a source label');
    assert.ok(!BACKEND_SIGNALS.includes("'Live quote'"), 'card block still shows a source label');
    assert.ok(!BACKEND_SIGNALS.includes("'Stored quote'"), 'card block still shows a source label');
    assert.ok(!BACKEND_SIGNALS_PNL.includes("'Live quote'"), 'pnl block still shows a source label');
    assert.ok(!BACKEND_SIGNALS_PNL.includes("'Stored quote'"), 'pnl block still shows a source label');
});

/* ── No stored-quote freshness line (Hamza 2026-12-01): the "Stored
 * quote from N min ago." note is gone from the live card. The note
 * element itself stays, because the unavailable messages still use it
 * to say why no value is shown. ── */

test('live card carries no stored-quote freshness line', () => {
    assert.ok(!BACKEND_SIGNALS.includes('Stored quote from'), 'freshness line still in backend-signals.js');
    assert.ok(BACKEND_SIGNALS.includes('data-live-note'), 'note element gone entirely; unavailable messages need it');
    assert.ok(BACKEND_SIGNALS.includes('noteEl.textContent = msg'), 'unavailable message no longer writes to the note');
});

test('live card hides the note once a value fills', () => {
    // (2026-12-01) The note only ever carries why-no-value text, but
    // the success path never hid it: an unavailable paint followed by a
    // good quote left the stale "Live quote unavailable right now."
    // sitting under a filled value. A filled value clears it.
    assert.match(BACKEND_SIGNALS, /block\.setAttribute\('data-live-state', 'ok'\);[\s\S]*?if \(noteEl\) \{ noteEl\.hidden = true; \}/, 'success path hides the note');
    assert.match(BACKEND_SIGNALS, /if \(noteEl\)\s+\{ noteEl\.textContent = msg; noteEl\.hidden = false; \}/, 'unavailable path still shows the note');
});

test('live paint re-measures the list height after it lands', () => {
    // (2026-12-01) The live paint is async (stored-quote fetch plus the
    // pricing import), so it lands after the quote-tick sync measured.
    // A filled value or a hidden note can move a card by a couple of
    // pixels, and nothing re-measured until the next tick. The paint
    // re-syncs when it lands.
    assert.match(BACKEND_SIGNALS, /_syncCommandFeaturedHeight\(\);\n\s+\}\);\n\s+\}\);/, 'paint loop re-syncs the list height');
});

/* ── Detail panel: execute the real buildSignalDetailHtml ── */

function loadDetail() {
    const styleEl = { setAttribute() {}, textContent: '' };
    const sandbox = {
        console,
        URLSearchParams,
        document: {
            createElement: () => ({ ...styleEl, setAttribute() {}, textContent: '' }),
            head: { appendChild() {} },
            querySelector: () => null,
            addEventListener() {},
        },
        requestAnimationFrame: (fn) => { fn(); return 0; },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(DETAIL, sandbox, { filename: 'signal-detail.js' });
    return sandbox.window.buildSignalDetailHtml;
}

const CLOSED_WITH_PNL = {
    stock: 'TSLA', price: 410.0, status: 'Closed', signal_title: 'Call Momentum',
    exit_reason: 'TP1 Hit', exit_price: 415.0, closed_at: '2026-11-30T15:00:00',
    tp1_at: '2026-11-30T14:00:00', tp1_price: 414.0,
    timestamp: '2026-11-30T14:30:00',
    contract: { type: 'Call', strike: 410.0, premium: 9.15, expiration: '2026-12-04', volume: 100 },
    entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live',
    exit_premium_origin: 'moomoo_live', entry_premium_real: 9.15,
    exit_premium_real: 11.25, realized_pnl: 210.0,
    premium_source: 'moomoo_live', premium_modeled: false,
};

test('detail panel shows Realized P&L with premiums for a closed trade with data', () => {
    const build = loadDetail();
    const html = build(CLOSED_WITH_PNL, null, { playBreakdownFirst: true });
    assert.ok(html.includes('Realized P&L'), 'no Realized P&L row');
    assert.ok(html.includes('+$210.00'), 'wrong dollar amount: expected +$210.00 for (11.25 - 9.15) * 100');
    assert.ok(!html.includes('Live quote'), 'source label still in the panel');
    assert.ok(!html.includes('Stored quote'), 'source label still in the panel');
    assert.ok(!html.includes('per contract'), 'per-contract qualifier still in the panel');
    assert.ok(!html.includes('(real)'), 'real qualifier still on a premium label');
    assert.ok(html.includes('$9.15'), 'no real entry premium');
    assert.ok(html.includes('$11.25'), 'no real exit premium');
    // Order inside Entry Details: entry premium first, exit premium
    // second, realized P&L last (Hamza 2026-11-30).
    const grid = html.slice(html.indexOf('Entry Details'));
    assert.ok(grid.indexOf('Entry Premium') < grid.indexOf('Exit Premium'), 'entry premium is not first');
    assert.ok(grid.indexOf('Exit Premium') < grid.indexOf('Realized P&L'), 'realized P&L is not last');
});

test('detail panel omits Realized P&L for a closed trade without recorded P&L', () => {
    const build = loadDetail();
    const old = { ...CLOSED_WITH_PNL, realized_pnl: null, entry_premium_real: null,
        exit_premium_real: null, premium_modeled: true, premium_source: 'modeled' };
    const html = build(old, null, { playBreakdownFirst: true });
    assert.ok(!html.includes('Realized P&L'), 'modeled trade shows a P&L row');
    assert.ok(!html.includes('Entry Premium'), 'modeled trade shows a real entry premium');
    assert.ok(!html.includes('Exit Premium'), 'modeled trade shows a real exit premium');
});

test('detail panel omits Realized P&L for an open trade', () => {
    const build = loadDetail();
    const open = { ...CLOSED_WITH_PNL, status: 'Open', closed_at: null, exit_reason: null,
        exit_price: null, realized_pnl: null };
    const html = build(open, null, { playBreakdownFirst: true });
    assert.ok(!html.includes('Realized P&L'), 'open trade shows a P&L row');
});

test('detail panel shows a loss in red', () => {
    const build = loadDetail();
    const loss = { ...CLOSED_WITH_PNL, exit_premium_real: 7.15, realized_pnl: -200.0,
        exit_reason: 'Initial Stop Hit' };
    const html = build(loss, null, { playBreakdownFirst: true });
    assert.ok(html.includes('−$200.00'), 'wrong loss amount');
    assert.ok(html.includes('#f87171'), 'loss is not red');
});

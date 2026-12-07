// The backend-signals.js split (merge-collision fix): the progress dots
// and the P&L blocks live in their own files so a dots change and a card
// change no longer collide in one 2255-line file. Asserts the split pieces
// are all wired in and nothing was dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const mainSrc = read('assets/js/backend-signals.js');
const dotsSrc = read('assets/js/backend-signals-dots.js');
const pnlSrc = read('assets/js/backend-signals-pnl.js');
const loaderSrc = read('assets/js/lazy-widget-loader.js');

test('dots live in backend-signals-dots.js, not in the main file', () => {
    assert.ok(dotsSrc.includes('function buildProgressDots(s, statusMeta, h)'), 'dots builder missing');
    assert.ok(dotsSrc.includes('function progDotDetail(s, dot, h)'), 'dot detail missing');
    assert.ok(dotsSrc.includes('function progressFlags(s, statusMeta)'), 'progress flags missing');
    assert.ok(dotsSrc.includes('window.BCSProgressDots = { buildProgressDots: buildProgressDots }'), 'dots namespace missing');
    assert.ok(!mainSrc.includes('function buildProgressDots'), 'dots builder still in main file');
    assert.ok(!mainSrc.includes('function progDotDetail'), 'dot detail still in main file');
    assert.ok(!mainSrc.includes('function progressFlags'), 'progress flags still in main file');
    // directionalPct is shared (story at line ~376, spark at ~971), so it stays.
    assert.ok(mainSrc.includes('function directionalPct(s, price)'), 'shared directionalPct lost from main file');
});

test('P&L blocks live in backend-signals-pnl.js, not in the main file', () => {
    assert.ok(pnlSrc.includes('function buildLiveReturnBlock(s, h)'), 'live block missing');
    assert.ok(pnlSrc.includes('function buildRealizedPnlBlock(s, h)'), 'realized block missing');
    assert.ok(pnlSrc.includes('window.BCSPnlBlocks = { buildLiveReturnBlock: buildLiveReturnBlock, buildRealizedPnlBlock: buildRealizedPnlBlock }'), 'pnl namespace missing');
    assert.ok(!mainSrc.includes('function buildLiveReturnBlock'), 'live block still in main file');
    assert.ok(!mainSrc.includes('function buildRealizedPnlBlock'), 'realized block still in main file');
});

test('main file calls the split modules through their namespaces', () => {
    assert.ok(mainSrc.includes('window.BCSPnlBlocks.buildLiveReturnBlock(s, _pnlHelpers)'), 'live block call missing');
    assert.ok(mainSrc.includes('window.BCSPnlBlocks.buildRealizedPnlBlock(s, _pnlHelpers)'), 'realized block call missing');
    assert.ok(mainSrc.includes('window.BCSProgressDots.buildProgressDots(s, statusMeta, _dotsHelpers)'), 'dots call missing');
    assert.ok(mainSrc.includes('var _dotsHelpers = { escapeHtml: escapeHtml, fmtMoney: fmtMoney, formatSignalDateParts: formatSignalDateParts, directionalPct: directionalPct };'), 'dots helpers bridge missing');
    assert.ok(mainSrc.includes('var _pnlHelpers = { escapeHtml: escapeHtml, signalIsClosed: signalIsClosed };'), 'pnl helpers bridge missing');
});

test('loader loads dots, then pnl, then the main file, in order', () => {
    const dotsAt = loaderSrc.indexOf('backend-signals-dots.js');
    const pnlAt = loaderSrc.indexOf('backend-signals-pnl.js');
    const mainAt = loaderSrc.indexOf('backend-signals.js?v=');
    assert.ok(dotsAt !== -1 && pnlAt !== -1 && mainAt !== -1, 'a split file is missing from the loader');
    assert.ok(dotsAt < pnlAt && pnlAt < mainAt, 'split files load out of order');
    // All three are defer scripts in the same group, so they execute in order.
    assert.ok(loaderSrc.includes("assets/js/backend-signals-dots.js?v=20261207-alert-targets', defer: true"), 'dots not a defer script');
    assert.ok(loaderSrc.includes("assets/js/backend-signals-pnl.js?v=20261203-merge-split', defer: true"), 'pnl not a defer script');
});

test('the trio renders a card with dots and realized P&L', () => {
    // Minimal vm: the split modules expose their namespaces, the main file
    // consumes them through buildCard. A closed TP3 trade exercises the
    // dots (TP1/TP2 hit) and the realized block.
    const sandbox = {
        console,
        document: { querySelectorAll: () => [], addEventListener: () => {}, getElementById: () => null },
        fetch: async () => ({ ok: true, json: async () => ({ signals: [] }) }),
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {},
        requestAnimationFrame: (fn) => { fn(); return 0; },
        AbortSignal, URL,
        _listeners: {},
        addEventListener: function (type, fn) { (this._listeners[type] ||= []).push(fn); },
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(dotsSrc, sandbox, { filename: 'backend-signals-dots.js' });
    vm.runInContext(pnlSrc, sandbox, { filename: 'backend-signals-pnl.js' });
    vm.runInContext(mainSrc, sandbox, {
        filename: 'backend-signals.js',
        importModuleDynamically: async () => { throw new Error('module imports disabled in test'); },
    });
    assert.equal(typeof sandbox.window.BCSProgressDots.buildProgressDots, 'function', 'dots namespace missing at runtime');
    assert.equal(typeof sandbox.window.BCSPnlBlocks.buildLiveReturnBlock, 'function', 'live block missing at runtime');
    assert.equal(typeof sandbox.window.BCSPnlBlocks.buildRealizedPnlBlock, 'function', 'realized block missing at runtime');
    // Direct call: a closed TP3 trade renders 4 dots and a realized block.
    const helpers = sandbox.window.BCSProgressDots;
    assert.ok(helpers, 'BCSProgressDots missing');
    const s = {
        id: 'x', stock: 'SPY', status: 'Closed', exit_reason: 'TP3 Final Target',
        price: 700, exit_price: 710, realized_pnl: 120, exit_premium_real: 5.5,
        tp1_at: '2026-12-01T15:00:00.000Z', tp1_price: 702, tp2_at: '2026-12-01T16:00:00.000Z', tp2_price: 705,
        tp3_at: null, tp3_price: null, closed_at: '2026-12-01T17:00:00.000Z',
        play_tp1: 701, play_tp2: 704, play_tp3: 708, play_stop: 695,
    };
    const statusMeta = { dataStatus: 'closed' };
    const dots = sandbox.window.BCSProgressDots.buildProgressDots(s, statusMeta, {
        escapeHtml: (v) => String(v),
        fmtMoney: (v) => '$' + Number(v).toFixed(2),
        formatSignalDateParts: () => ({ date: 'Dec 1', time: '10:00 AM' }),
        directionalPct: () => 1.5,
    });
    assert.match(dots, /sig-progress-dots/, 'dots wrapper missing');
    assert.equal((dots.match(/data-prog-dot=/g) || []).length, 4, 'dots must be TP1, TP2, TP3, STOP');
    assert.match(dots, /TP1/, 'TP1 dot missing');
    assert.match(dots, /\$701\.00/, 'TP1 must carry its planned level');
    const realized = sandbox.window.BCSPnlBlocks.buildRealizedPnlBlock(s, {
        escapeHtml: (v) => String(v),
        signalIsClosed: () => true,
    });
    assert.match(realized, /Realized P&amp;L/, 'realized label missing');
    assert.match(realized, /\+\$120\.00/, 'realized P&L value missing');
    assert.match(realized, /Exit Premium/, 'exit premium label missing');
});

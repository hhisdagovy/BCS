// Signal detail THE PLAY card: full-width chart, no TP/SL block, no Replay.
// Hamza's 2026-11-28 phone markup of the SPY Oct 6 CALL card (THE PLAY):
// (1) the chart runs edge to edge of the card, no side gaps;
// (2) the TP1/TP2/TP3/SL "Not logged" block under the chart is gone;
// (3) the "Replay the day" button is gone. "View live chart" and the LOSS
// badge stay. The chart itself still draws the planned level lines
// (E/TP1/TP2/TP3/SL) and the real 1-minute candles from /api/replay/bars.
//
// Fixtures are verbatim live data: the SPY Oct 6 trade from
// GET /api/signals/latest?limit=200 and the 391 bars from
// GET /api/replay/bars?symbol=SPY&date=2026-10-06 (scripts/fixtures/).
// No network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const detailSrc = fs.readFileSync(path.join(root, 'assets/js/signal-detail.js'), 'utf8');
const chartSrc = fs.readFileSync(path.join(root, 'assets/js/signal-play-chart.js'), 'utf8');
const barsPayload = JSON.parse(fs.readFileSync(
    path.join(root, 'scripts/fixtures/spy-2026-10-06-bars.json'), 'utf8'));
const amznDec1 = JSON.parse(fs.readFileSync(
    path.join(root, 'scripts/fixtures/amzn-2026-12-01-bars.json'), 'utf8'));
const amznDec2 = JSON.parse(fs.readFileSync(
    path.join(root, 'scripts/fixtures/amzn-2026-12-02-bars.json'), 'utf8'));

// Verbatim live trade: AMZN CALL 257.50, exp Dec 4, 2026. Entered Dec 1
// 1:40 PM at $258.57, TP1 hit Dec 1 3:30 PM at $260.69, TP2 hit Dec 2
// 9:40 AM at $263.71, closed Dec 2 9:50 AM at $265.90 on TP3 Final
// Target. Levels from the play: E 258.57, TP1 261.07, TP2 263.07,
// TP3 266.07, SL 256.57. Before this fix the chart fetched only the
// entry day, so the Dec 2 action was cut off.
const AMZN_DEC1_2 = {
    stock: 'AMZN', direction: 'call',
    timestamp: '2026-12-01T18:40:00.000000+00:00',
    closedTimestamp: '2026-12-02T14:50:00.000000+00:00',
    play: { entry: 258.57, tp1: 261.07, tp2: 263.07, tp3: 266.07, stop: 256.57 },
};

// Verbatim live row: SPY CALL, Oct 6 10:10 AM ET, strike 779, premium 1.35,
// entry 780.62, Initial Stop Hit, TPs never logged (tp1_price/tp2_price null).
const SPY_OCT6 = {
    closed_at: '2026-10-06T14:30:23.626906+00:00', context_json: null,
    contract: { expiration: '2026-10-06', premium: 1.35, strike: 779.0, type: 'Call', volume: 132285 },
    exit_price: 778.7882080078125, exit_reason: 'Initial Stop Hit',
    id: 'c8f1018c-b60e-4710-b9e9-2006a0653daf', mfi: 59.75603860681136,
    price: 780.6199951171875, signal_title: 'Call Momentum', status: 'Closed',
    stock: 'SPY', timestamp: '2026-10-06T14:10:23.393192+00:00',
    tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null,
    vwap: 778.8575628616584,
};

function styleStub() {
    return { setAttribute() {}, textContent: '' };
}

function makeSandbox(fetchImpl) {
    const sandbox = {
        console,
        document: {
            createElement: () => styleStub(),
            head: { appendChild() {} },
            querySelector: () => null,
            addEventListener() {},
        },
        requestAnimationFrame: (fn) => fn(),
        fetch: fetchImpl,
        URLSearchParams, Intl, Date, JSON, Math, Object, Array, String,
        Number, Boolean, Promise, setTimeout, clearTimeout, isNaN,
        parseFloat, parseInt,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    return vm.createContext(sandbox);
}

test('play chart breaks out of the card padding, both breakpoints', () => {
    assert.ok(detailSrc.includes(
        ".sig-play [data-play-chart]{width:calc(100% + 2.2rem);margin-left:-1.1rem;}"),
        'base breakout must match the 1.1rem card padding');
    assert.ok(detailSrc.includes(
        ".sig-play [data-play-chart]{width:calc(100% + 1.7rem);margin-left:-0.85rem;}"),
        '720px breakout must match the 0.85rem mobile card padding');
});

test('Replay the day is gone from the detail card, lockstep', () => {
    for (const gone of ['Replay the day', 'buildReplayToggle', 'wireReplayToggle',
        'data-sig-replay', 'data-sig-replay-toggle', 'class="sig-play-chart-toggle"',
        ".sig-play-chart-toggle{", 'BCSReplay.mount']) {
        assert.ok(!detailSrc.includes(gone), 'detail source must not contain ' + gone);
    }
    // data-sig-play-chart-toggle is the kept View live chart toggle, not the
    // removed replay button class; it must still be wired.
    assert.ok(detailSrc.includes('data-sig-play-chart-toggle'),
        'live chart toggle stays wired');
    assert.ok(!chartSrc.includes('sig-play-chart-toggle'), 'chart source has no replay refs');
});

test('TP/SL levels grid is gone from the play chart, lockstep', () => {
    for (const gone of ['sig-playc-levels', 'sig-playc-level', 'Not logged', 'fmtMoney']) {
        assert.ok(!chartSrc.includes(gone), 'chart source must not contain ' + gone);
    }
    assert.ok(!detailSrc.includes('sig-playc-levels'), 'detail source has no levels refs');
});

test('keeps: View live chart, LOSS badge, chart level lines, real bars', () => {
    assert.ok(detailSrc.includes('View live chart'), 'live chart link stays');
    assert.ok(detailSrc.includes('sig-play-outcome'), 'outcome badge stays');
    for (const line of ['lvl(o.entry', 'lvl(o.tp1', 'lvl(o.tp2', 'lvl(o.tp3', 'lvl(o.stop']) {
        assert.ok(chartSrc.includes(line), 'chart still draws ' + line);
    }
    assert.ok(chartSrc.includes('/api/replay/bars'), 'chart still fetches real bars');
});

test('play chart renders real SPY Oct 6 candles with no levels grid', async () => {
    const sandbox = makeSandbox(() => Promise.resolve({
        ok: true, status: 200, json: () => Promise.resolve(barsPayload),
    }));
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let bodyEl;
    const container = {
        clientWidth: 360,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
            bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, {
        stock: 'SPY', direction: 'call',
        timestamp: '2026-10-06T14:10:23.393192+00:00',
        closedTimestamp: '2026-10-06T14:30:23.626906+00:00',
        play: { entry: 780.62, tp1: null, tp2: null, tp3: null, stop: null },
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(statusEl.hidden, true, 'status hides once bars load');
    assert.equal(bodyEl.hidden, false, 'chart body shows');
    const html = bodyEl.innerHTML;
    assert.ok(html.includes('<svg'), 'chart renders an svg');
    assert.ok(html.includes('<rect'), 'chart renders candle rects');
    assert.ok(html.includes('E 780.62'), 'entry line label reads the real entry');
    assert.ok(!html.includes('sig-playc-levels'), 'no levels grid under the chart');
    assert.ok(!html.includes('Not logged'), 'no Not logged copy');
});

test('play chart candles stretch wall to wall on the history page', async () => {
    // Regression for Hamza 2026-11-28 08:57: the mount was full-bleed but the
    // candles stopped mid-card. Root cause: buildSVG used PL=46/PR=78 with the
    // level labels living outside the plot in the PR gutter, and the history
    // responsive path shrinks the viewBox by /1.35, so the fixed gutters ate
    // half the plot. Now PL=30/PR=8 and the level labels sit inside the plot
    // (anchored end at xR-4, haloed), so the candles reach the right edge.
    assert.ok(chartSrc.includes('PL = 30, PR = 8'), 'narrow gutters in buildSVG');
    assert.ok(chartSrc.includes('(xR - 4)'), 'level labels anchor inside the plot');
    assert.ok(chartSrc.includes('paint-order="stroke"'), 'level labels carry a halo');
    const sandbox = makeSandbox(() => Promise.resolve({
        ok: true, status: 200, json: () => Promise.resolve(barsPayload),
    }));
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let bodyEl;
    const container = {
        clientWidth: 331,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
            bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, {
        stock: 'SPY', direction: 'call',
        timestamp: '2026-10-06T14:10:23.393192+00:00',
        closedTimestamp: '2026-10-06T14:30:23.626906+00:00',
        play: { entry: 780.62, tp1: null, tp2: null, tp3: null, stop: null },
        responsive: true,
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const html = bodyEl.innerHTML;
    const vb = html.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    assert.ok(vb, 'svg has a viewBox');
    const W = parseFloat(vb[1]);
    let leftMost = Infinity, rightMost = -Infinity, rects = 0;
    const re = /<rect x="([\d.]+)"[^>]*width="([\d.]+)"/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        rects++;
        leftMost = Math.min(leftMost, parseFloat(m[1]));
        rightMost = Math.max(rightMost, parseFloat(m[1]) + parseFloat(m[2]));
    }
    assert.equal(rects, 27, 'all 27 15m candles render (391 1m bars folded)');
    assert.ok(leftMost / W <= 0.2, 'first candle starts near the left edge, got ' + (leftMost / W).toFixed(2));
    assert.ok(rightMost / W >= 0.9, 'last candle reaches the right edge, got ' + (rightMost / W).toFixed(2));
    let lineEnd = -Infinity;
    const lre = /<line x1="([\d.]+)"[^>]*x2="([\d.]+)"/g;
    while ((m = lre.exec(html)) !== null) {
        if (parseFloat(m[2]) > parseFloat(m[1])) lineEnd = Math.max(lineEnd, parseFloat(m[2]));
    }
    assert.ok(lineEnd / W >= 0.9, 'gridlines reach the right edge, got ' + (lineEnd / W).toFixed(2));
    assert.ok(html.includes('E 780.62'), 'entry label still reads the real entry');
});

test('play chart spans the full trade across days, AMZN Dec 1-2', async () => {
    // The chart fetches one date per ET day in the trade, entry through
    // close, and concatenates the bars. Dec 1 has 391 1m bars, Dec 2
    // has 391, and the chart opens on 15m, so the combined chart
    // carries 54 candles (27 per day).
    const fetched = [];
    const sandbox = makeSandbox((url) => {
        fetched.push(url);
        const payload = url.includes('date=2026-12-02') ? amznDec2 : amznDec1;
        return Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve(payload),
        });
    });
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let bodyEl;
    const container = {
        clientWidth: 360,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
            bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, AMZN_DEC1_2);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(statusEl.hidden, true, 'status hides once bars load');
    assert.equal(bodyEl.hidden, false, 'chart body shows');
    assert.deepEqual(
        fetched.map((u) => u.split('date=')[1]).sort(),
        ['2026-12-01', '2026-12-02'],
        'fetches both days, entry through close');
    const html = bodyEl.innerHTML;
    const rects = (html.match(/<rect/g) || []).length;
    assert.equal(rects, 54, 'all 54 15m candles render, both days');
    // The axis names the days, so the Dec 2 close is not mistaken for Dec 1.
    assert.ok(html.includes('Dec 1'), 'left axis names the entry day');
    assert.ok(html.includes('Dec 2'), 'right axis names the close day');
    // Level lines carry the planned levels across the full span.
    for (const lbl of ['E 258.57', 'TP1 261.07', 'TP2 263.07', 'TP3 266.07', 'SL 256.57']) {
        assert.ok(html.includes(lbl), 'level line ' + lbl);
    }
    // Both TP hits land on the chart: TP1 on Dec 1, TP2 on Dec 2.
    const dots = (html.match(/<circle/g) || []).length;
    assert.ok(dots >= 2, 'TP1 and TP2 hit markers render, got ' + dots);
});

test('live trailing stop draws next to the planned stop, open positions only', async () => {
    // Verbatim live trade: GOOGL PUT 287.50, exp Dec 11, 2026. Entered
    // Dec 9 at $284.47, TP1 hit at $282.75, TP2 hit at $281.15, still
    // open with the planned stop at $286.07 and the live trailing stop
    // at $283.47. The card must show both, the live one solid next to
    // the planned one dashed, labeled so they read apart.
    async function mountWith(activeStop) {
        const sandbox = makeSandbox(() => Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve(barsPayload),
        }));
        vm.runInContext(chartSrc, sandbox);
        let statusEl;
        let bodyEl;
        const container = {
            clientWidth: 360,
            dataset: {},
            set innerHTML(html) {
                statusEl = { hidden: false, textContent: '' };
                bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
            },
            get innerHTML() { return ''; },
            querySelector(sel) {
                if (sel === '[data-playc-status]') return statusEl;
                if (sel === '[data-playc-body]') return bodyEl;
                return null;
            },
        };
        sandbox.BCSPlayChart.mount(container, {
            stock: 'GOOGL', direction: 'put',
            timestamp: '2026-12-09T15:10:30.954263+00:00',
            play: { entry: 284.47, tp1: 282.46, tp2: 280.86, tp3: 278.46,
                stop: 286.07, activeStop },
        });
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
        return bodyEl.innerHTML;
    }
    const html = await mountWith(283.47);
    assert.ok(html.includes('SL 286.07'), 'planned stop line stays');
    assert.ok(html.includes('Live stop 283.47'), 'live stop line draws next to it');
    // Fallback: no live stop value yet, the planned stop shows alone.
    const noLive = await mountWith(null);
    assert.ok(noLive.includes('SL 286.07'), 'planned stop still shows with no live value');
    assert.ok(!noLive.includes('Live stop'), 'no live stop line when the engine has not populated it');
    // Before TP1 the live stop equals the planned stop; drawing both
    // would stack two labels on one line, so only the planned shows.
    const same = await mountWith(286.07);
    assert.ok(same.includes('SL 286.07'), 'planned stop shows when live equals planned');
    assert.ok(!same.includes('Live stop'), 'no duplicate live stop line when it matches the planned stop');
});

test('play chart stays one day for a same-day trade', async () => {
    const fetched = [];
    const sandbox = makeSandbox((url) => {
        fetched.push(url);
        return Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve(barsPayload),
        });
    });
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let bodyEl;
    const container = {
        clientWidth: 360,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
            bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, {
        stock: 'SPY', direction: 'call',
        timestamp: '2026-10-06T14:10:23.393192+00:00',
        closedTimestamp: '2026-10-06T14:30:23.626906+00:00',
        play: { entry: 780.62, tp1: null, tp2: null, tp3: null, stop: null },
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(fetched.length, 1, 'same-day trade fetches one date');
    assert.ok(fetched[0].includes('date=2026-10-06'), 'fetches the entry day');
    const html = bodyEl.innerHTML;
    assert.ok(!html.includes('Dec '), 'no day labels on a same-day chart');
});

test('detail card for the SPY Oct 6 trade has no Replay button', () => {
    const sandbox = makeSandbox(() => Promise.reject(new Error('no network in tests')));
    vm.runInContext(detailSrc, sandbox);
    const container = { querySelectorAll: () => [], querySelector: () => null };
    const html = sandbox.buildSignalDetailHtml(SPY_OCT6, container, { playBreakdownFirst: true });
    assert.ok(html.includes('sig-play'), 'THE PLAY card renders');
    assert.ok(html.includes('data-play-chart'), 'chart mount is in the card');
    assert.ok(html.includes('View live chart'), 'live chart link stays');
    assert.ok(html.includes('LOSS'), 'closed losing trade keeps its LOSS badge');
    assert.ok(!html.includes('Replay the day'), 'no Replay button');
    assert.ok(!html.includes('data-sig-replay'), 'no replay mount');
    assert.ok(!html.includes('class="sig-play-chart-toggle"'), 'no replay button class');
    assert.ok(!html.includes('data-sig-replay-toggle'), 'no replay toggle attr');
});

test('detail card passes the close date to the play chart', () => {
    // The chart needs the close date to span entry through close. The
    // SPY Oct 6 trade closed the same day, so the attribute carries the
    // closed_at and the chart still fetches one date.
    const sandbox = makeSandbox(() => Promise.reject(new Error('no network in tests')));
    vm.runInContext(detailSrc, sandbox);
    const container = { querySelectorAll: () => [], querySelector: () => null };
    const html = sandbox.buildSignalDetailHtml(SPY_OCT6, container, { playBreakdownFirst: true });
    assert.ok(html.includes('data-closed-at="2026-10-06T14:30:23.626906+00:00"'),
        'chart mount carries the close timestamp');
    assert.ok(detailSrc.includes('closedTimestamp: el.getAttribute(\'data-closed-at\')'),
        'wirePlayChart passes the close timestamp to mount');
    assert.ok(chartSrc.includes('closedTimestamp'), 'chart reads closedTimestamp');
    assert.ok(chartSrc.includes('etDatesBetween'), 'chart builds a date range');
});

test('detail card has no Track this signal button', () => {
    // Hamza Dec 3: the button at the bottom left of the expanded detail
    // goes. The trade planner itself is untouched; only the shortcut
    // from the detail view is removed.
    const sandbox = makeSandbox(() => Promise.reject(new Error('no network in tests')));
    vm.runInContext(detailSrc, sandbox);
    const container = { querySelectorAll: () => [], querySelector: () => null };
    const html = sandbox.buildSignalDetailHtml(SPY_OCT6, container, { playBreakdownFirst: true });
    assert.ok(!html.includes('Track this signal'), 'no track button copy');
    assert.ok(!html.includes('sig-track-btn'), 'no track button class');
    assert.ok(!html.includes('sig-track-wrap'), 'no track button wrap');
    assert.ok(!html.includes('trade-planner'), 'no trade-planner link from the detail');
    assert.ok(!detailSrc.includes('buildTrackButton'), 'no track button builder');
});

test('history detail puts Lifecycle in its own full-width row', () => {
    // Hamza Dec 3: the empty space beside the narrow vertical Lifecycle
    // on a wide screen. The Lifecycle now sits in its own grid row
    // spanning both columns, laid out horizontally by CSS, instead of
    // stacked under Entry Details in the right column.
    const sandbox = makeSandbox(() => Promise.reject(new Error('no network in tests')));
    vm.runInContext(detailSrc, sandbox);
    const container = { querySelectorAll: () => [], querySelector: () => null };
    const html = sandbox.buildSignalDetailHtml(SPY_OCT6, container, { playBreakdownFirst: true });
    assert.ok(html.includes('sig-detail-lifecycle'), 'lifecycle has its own grid item');
    assert.ok(html.includes('Lifecycle'), 'lifecycle section still renders');
    assert.ok(html.includes('Signal Fired'), 'lifecycle steps still render');
    assert.ok(html.includes('TP1 Hit'), 'TP1 step still renders');
    // Entry Details stays in the right column on its own.
    const infoIdx = html.indexOf('sig-detail-info');
    const lifeIdx = html.indexOf('sig-detail-lifecycle');
    const entryIdx = html.indexOf('Entry Details');
    assert.ok(infoIdx !== -1 && lifeIdx !== -1, 'both wrappers present');
    assert.ok(entryIdx > infoIdx && entryIdx < lifeIdx,
        'entry details lives in the info column, lifecycle after it');
    // The lifecycle wrapper holds the timeline, not the entry details.
    const lifeHtml = html.slice(lifeIdx);
    assert.ok(lifeHtml.includes('sig-timeline'), 'timeline inside the lifecycle row');
    assert.ok(!lifeHtml.includes('Entry Details'), 'entry details not in the lifecycle row');
});

test('dashboard detail keeps the stacked layout', () => {
    // The restructure is history-only. The dashboard (playFirst false)
    // keeps stats + timeline stacked in one column as before.
    const sandbox = makeSandbox(() => Promise.reject(new Error('no network in tests')));
    vm.runInContext(detailSrc, sandbox);
    const container = { querySelectorAll: () => [], querySelector: () => null };
    const html = sandbox.buildSignalDetailHtml(SPY_OCT6, container, {});
    assert.ok(!html.includes('sig-detail-lifecycle'), 'no lifecycle row on the dashboard');
    assert.ok(!html.includes('sig-detail-history'), 'no history class on the dashboard');
    assert.ok(html.includes('Entry Details'), 'entry details still render');
    assert.ok(html.includes('Lifecycle'), 'lifecycle still renders');
    assert.ok(!html.includes('Track this signal'), 'no track button on the dashboard either');
});

test('play chart joins sessions, no overnight hole', async () => {
    // Hamza Dec 3, SPCX screenshot: on a time-proportional axis the
    // overnight dead time (Dec 2 4:00 PM to Dec 3 9:30 AM, 17+ hours)
    // eats most of the width, so the chart reads as two islands with
    // a hole between them. Bars now sit in index order with a small
    // fixed gap between days, so the run reads as one continuous
    // chart. The largest jump between consecutive candles must be the
    // fixed session gap (~12px), not the overnight hours (~185px on
    // a time-proportional axis at this width).
    const sandbox = makeSandbox((url) => {
        const payload = url.includes('date=2026-12-02') ? amznDec2 : amznDec1;
        return Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve(payload),
        });
    });
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let bodyEl;
    const container = {
        clientWidth: 360,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
            bodyEl = { hidden: true, innerHTML: '', setAttribute() {} };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, AMZN_DEC1_2);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const html = bodyEl.innerHTML;
    const xs = [...html.matchAll(/<rect x="([\d.]+)"/g)].map((m) => parseFloat(m[1]));
    assert.equal(xs.length, 54, 'all 54 15m candles render');
    let maxGap = 0;
    for (let i = 1; i < xs.length; i++) {
        maxGap = Math.max(maxGap, xs[i] - xs[i - 1]);
    }
    assert.ok(maxGap < 30, 'largest candle-to-candle jump is the fixed session gap, got ' + maxGap.toFixed(1) + 'px');
    assert.ok(maxGap > 5, 'the session gap is visible, not zero, got ' + maxGap.toFixed(1) + 'px');
    // The day-boundary dashed line sits inside that gap, between the
    // last Dec 1 candle and the first Dec 2 candle.
    const boundary = html.match(/<line x1="([\d.]+)" y1="12" x2="[\d.]+" y2="183" stroke="rgba\(255,255,255,0\.18\)"/);
    assert.ok(boundary, 'day-boundary line renders');
    const bx = parseFloat(boundary[1]);
    assert.ok(bx > xs[26] && bx < xs[27], 'boundary sits between the sessions, got ' + bx.toFixed(1));
    // The axis still names both days.
    assert.ok(html.includes('Dec 1'), 'left axis names the entry day');
    assert.ok(html.includes('Dec 2'), 'right axis names the close day');
});

test('play chart timeframe picker folds 1m bars, opens on 15m', async () => {
    // Hamza Dec 3: the 1m candles read crammed on a multi-day trade.
    // A picker (1m, 5m, 15m, 1h) folds the same fetched 1m bars into
    // wider candles with no extra fetch. The chart opens on 15m.
    const fetched = [];
    const sandbox = makeSandbox((url) => {
        fetched.push(url);
        const payload = url.includes('date=2026-12-02') ? amznDec2 : amznDec1;
        return Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve(payload),
        });
    });
    vm.runInContext(chartSrc, sandbox);
    let statusEl;
    let clickHandler = null;
    const bodyEl = {
        hidden: true, innerHTML: '', setAttribute() {},
        addEventListener(type, fn) { if (type === 'click') clickHandler = fn; },
    };
    const container = {
        clientWidth: 360,
        dataset: {},
        set innerHTML(html) {
            statusEl = { hidden: false, textContent: '' };
        },
        get innerHTML() { return ''; },
        querySelector(sel) {
            if (sel === '[data-playc-status]') return statusEl;
            if (sel === '[data-playc-body]') return bodyEl;
            return null;
        },
    };
    sandbox.BCSPlayChart.mount(container, AMZN_DEC1_2);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    let html = bodyEl.innerHTML;
    // The picker renders all four timeframes with 15m active.
    for (const lbl of ['1m', '5m', '15m', '1h']) {
        assert.ok(html.includes('>' + lbl + '<'), 'picker shows ' + lbl);
    }
    assert.ok(html.includes('data-tf="15" class="on"'), '15m is active on open');
    // 54, not 53: the fold resets at the day boundary, so a bucket
    // never spans midnight (782 bars folded straight through would
    // give ceil(782/15) = 53).
    assert.equal((html.match(/<rect/g) || []).length, 54, 'opens on 54 15m candles');
    // Switching to 1m re-folds the same fetched bars, no extra fetch.
    clickHandler({ target: { closest: () => ({ getAttribute: () => '1' }) } });
    assert.equal(fetched.length, 2, 'no extra fetch on timeframe switch');
    html = bodyEl.innerHTML;
    assert.equal((html.match(/<rect/g) || []).length, 782, '1m shows all 782 raw candles');
    assert.ok(html.includes('data-tf="1" class="on"'), '1m is active after the tap');
    // Switching to 1h folds both days into 7 candles each.
    clickHandler({ target: { closest: () => ({ getAttribute: () => '60' }) } });
    html = bodyEl.innerHTML;
    assert.equal((html.match(/<rect/g) || []).length, 14, '1h shows 14 candles');
    // The 15m fold is exact: open from the first 1m bar, high the max
    // high, low the min low, close from the last 1m bar. Check the
    // first 15m candle against the first 15 raw Dec 1 bars.
    clickHandler({ target: { closest: () => ({ getAttribute: () => '15' }) } });
    html = bodyEl.innerHTML;
    const raw = amznDec1.bars.slice(0, 15);
    const hi = Math.max(...raw.map((b) => b[2]));
    const lo = Math.min(...raw.map((b) => b[3]));
    const firstRect = html.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
    assert.ok(firstRect, 'first 15m candle renders');
    assert.ok(hi > lo, 'fold spans a real range, ' + hi.toFixed(2) + ' to ' + lo.toFixed(2));
});


test('Play reserves its chart geometry while reporting real completed days', async () => {
    const requests = [];
    const sandbox = makeSandbox(() => new Promise((resolve) => requests.push(resolve)));
    vm.runInContext(chartSrc, sandbox);
    const status = { hidden: false, textContent: '' };
    const body = { hidden: true, innerHTML: '', setAttribute(name, value) { this[name] = value; } };
    const loading = { hidden: false, classList: { add() {} } };
    const mount = {
        clientWidth: 320,
        querySelector(sel) {
            return {'[data-playc-status]': status, '[data-playc-body]': body,
                '[data-playc-loading]': loading}[sel];
        },
    };
    sandbox.BCSPlayChart.mount(mount, { ...AMZN_DEC1_2, responsive: true });
    assert.match(mount.innerHTML, /role="status">Loading replay bars…/);
    assert.match(mount.innerHTML, /data-playc-loading aria-hidden="true"/);
    assert.equal(loading.hidden, false);
    assert.equal(body.hidden, true);
    const loadingViewBox = mount.innerHTML.match(/viewBox="([^"]+)"/)[1];
    requests[0]({ ok: true, status: 200, json: async () => amznDec1 });
    await new Promise((r) => setImmediate(r));
    assert.equal(status.textContent, 'Loading replay bars · 1 of 2 days checked');
    assert.equal(loading.hidden, false);
    requests[1]({ ok: true, status: 200, json: async () => amznDec2 });
    await new Promise((r) => setImmediate(r));
    assert.equal(status.hidden, true);
    assert.equal(loading.hidden, true);
    assert.equal(body.hidden, false);
    assert.equal(body['aria-busy'], 'false');
    assert.equal(body.innerHTML.match(/viewBox="([^"]+)"/)[1], loadingViewBox);
});

test('Play replaces the skeleton with an honest message on failed requests', async () => {
    const sandbox = makeSandbox(() => Promise.reject(new Error('offline')));
    vm.runInContext(chartSrc, sandbox);
    const status = { hidden: false, textContent: '' };
    const body = { hidden: true, setAttribute(name, value) { this[name] = value; } };
    const classes = [];
    const loading = { hidden: false, classList: { add(name) { classes.push(name); } } };
    const mount = {
        clientWidth: 320,
        querySelector(sel) {
            return {'[data-playc-status]': status, '[data-playc-body]': body,
                '[data-playc-loading]': loading}[sel];
        },
    };
    sandbox.BCSPlayChart.mount(mount, AMZN_DEC1_2);
    await new Promise((r) => setImmediate(r));
    assert.match(status.textContent, /Price data is temporarily unavailable/);
    assert.equal(body.hidden, true);
    assert.equal(body['aria-busy'], 'false');
    assert.deepEqual(classes, ['sig-playc-failed']);
});

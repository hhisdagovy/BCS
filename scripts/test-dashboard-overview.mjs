// Dashboard Overview modes: Brief / Live / Classic.
//
// Static checks (toggle, labels, CSS mode rules, the real predictions file)
// plus a vm harness that drives the real assets/js/pages/dashboard-overview.js
// against a stub DOM and a stubbed fetch. Assertions use plain-string
// includes only, never regexes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlSrc = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'assets/css/pages/dashboard.css'), 'utf8');
const jsSrc = fs.readFileSync(path.join(root, 'assets/js/pages/dashboard-overview.js'), 'utf8');
const predJson = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/daily-predictions.json'), 'utf8'));

// --- Minimal stub DOM -------------------------------------------------------

function matches(el, sel) {
    if (!el || el.tagName === '#text') return false;
    if (sel.charAt(0) === '#') return el.getAttribute('id') === sel.slice(1);
    if (sel.charAt(0) === '.') return el.classList.contains(sel.slice(1));
    if (sel.charAt(0) === '[') {
        var inner = sel.slice(1, -1);
        var eq = inner.indexOf('="');
        if (eq === -1) return el.getAttribute(inner) !== null;
        return el.getAttribute(inner.slice(0, eq)) === inner.slice(eq + 2, -1);
    }
    return el.tagName.toLowerCase() === sel.toLowerCase();
}

function queryAll(rootEl, sel) {
    var parts = sel.split(' ').filter(Boolean);
    var out = [];
    function walk(el) {
        for (var i = 0; i < el.children.length; i++) {
            var c = el.children[i];
            if (c.tagName === '#text') continue;
            if (matches(c, parts[parts.length - 1])) {
                var ok = true;
                var anc = c.parent;
                for (var p = parts.length - 2; p >= 0; p--) {
                    var found = false;
                    while (anc) {
                        if (matches(anc, parts[p])) { found = true; anc = anc.parent; break; }
                        anc = anc.parent;
                    }
                    if (!found) { ok = false; break; }
                }
                if (ok) out.push(c);
            }
            walk(c);
        }
    }
    walk(rootEl);
    return out;
}

function parseAttrs(el, s) {
    var i = 0;
    while (i < s.length) {
        while (i < s.length && s.charAt(i) === ' ') i++;
        if (i >= s.length) break;
        var eq = s.indexOf('=', i);
        if (eq === -1) break;
        var name = s.slice(i, eq).trim();
        var q = s.charAt(eq + 1);
        var end = s.indexOf(q, eq + 2);
        if (end === -1) break;
        el.setAttribute(name, s.slice(eq + 2, end));
        i = end + 1;
    }
}

function parseHtml(parent, html) {
    parent.children = [];
    var i = 0;
    var stack = [parent];
    while (i < html.length) {
        var lt = html.indexOf('<', i);
        if (lt === -1) {
            var tail = html.slice(i);
            if (tail) stack[stack.length - 1].appendText(tail);
            break;
        }
        if (lt > i) {
            var text = html.slice(i, lt);
            if (text) stack[stack.length - 1].appendText(text);
        }
        var gt = html.indexOf('>', lt);
        if (gt === -1) break;
        var tag = html.slice(lt + 1, gt);
        if (tag.charAt(0) === '/') {
            stack.pop();
        } else {
            var selfClose = tag.charAt(tag.length - 1) === '/';
            if (selfClose) tag = tag.slice(0, -1);
            var sp = tag.indexOf(' ');
            var name = sp === -1 ? tag : tag.slice(0, sp);
            var el = new El(name);
            if (sp !== -1) parseAttrs(el, tag.slice(sp + 1));
            stack[stack.length - 1].append(el);
            if (!selfClose) stack.push(el);
        }
        i = gt + 1;
    }
}

// A real DOM decodes entities in innerHTML; the stub must do the same or
// assertions on escaped text (Fear & Greed, Today’s read) fail spuriously.
const ENTITIES = [['&amp;', '&'], ['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&middot;', '·'], ['&rsquo;', '’'], ['&hellip;', '…'], ['&nbsp;', ' ']];
function decodeEntities(s) {
    var out = String(s);
    for (var i = 0; i < ENTITIES.length; i++) {
        var parts = out.split(ENTITIES[i][0]);
        if (parts.length > 1) out = parts.join(ENTITIES[i][1]);
    }
    return out;
}

class El {
    constructor(tag) {
        this.tagName = String(tag).toUpperCase();
        this.children = [];
        this.parent = null;
        this._attrs = new Map();
        this._classes = new Set();
        this._text = '';
        this._innerHTML = '';
        this._listeners = {};
        var self = this;
        this.classList = {
            add: function (c) { self._classes.add(c); },
            remove: function (c) { self._classes.delete(c); },
            toggle: function (c, force) {
                if (force === undefined) {
                    if (self._classes.has(c)) { self._classes.delete(c); return false; }
                    self._classes.add(c); return true;
                }
                if (force) self._classes.add(c); else self._classes.delete(c);
                return force;
            },
            contains: function (c) { return self._classes.has(c); }
        };
    }
    get textContent() {
        var t = this._text;
        for (var i = 0; i < this.children.length; i++) t += this.children[i].textContent;
        return t;
    }
    set textContent(v) { this.children = []; this._text = String(v); }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(html) {
        this._innerHTML = String(html);
        this._text = '';
        parseHtml(this, this._innerHTML);
    }
    append(child) { child.parent = this; this.children.push(child); return child; }
    appendText(t) { this._text += decodeEntities(t); }
    setAttribute(n, v) {
        this._attrs.set(n, String(v));
        if (n === 'class') this._classes = new Set(String(v).split(' ').filter(Boolean));
    }
    getAttribute(n) {
        if (n === 'class') return Array.from(this._classes).join(' ');
        var v = this._attrs.get(n);
        return v === undefined ? null : v;
    }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    fire(type, ev) {
        var fns = this._listeners[type] || [];
        for (var i = 0; i < fns.length; i++) fns[i](ev || {});
    }
    querySelector(sel) { return queryAll(this, sel)[0] || null; }
    querySelectorAll(sel) { return queryAll(this, sel); }
    closest(sel) {
        var el = this;
        while (el) { if (matches(el, sel)) return el; el = el.parent; }
        return null;
    }
}

function makeDocument() {
    var byId = new Map();
    var body = new El('body');
    return {
        readyState: 'complete',
        body: body,
        _listeners: {},
        addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
        createElement: function (tag) { return new El(tag); },
        getElementById: function (id) { return byId.get(id) || null; },
        querySelector: function (sel) { return queryAll(body, sel)[0] || null; },
        querySelectorAll: function (sel) { return queryAll(body, sel); },
        _register: function (el) { var id = el.getAttribute('id'); if (id) byId.set(id, el); }
    };
}

function activityRow(sym, dir, time, status) {
    var row = new El('button');
    row.classList.add('sig-activity-row');
    var t = new El('span'); t.classList.add('sig-activity-ticker'); t.appendText(sym);
    var d = new El('span');
    d.classList.add('sig-activity-dir');
    d.classList.add(dir === 'CALL' ? 'call' : 'put');
    d.appendText(dir);
    var side = new El('span'); side.classList.add('sig-activity-side');
    var badge = new El('span'); badge.classList.add('sig-status-badge'); badge.appendText(status);
    var tm = new El('span'); tm.classList.add('sig-time'); tm.appendText(time);
    side.append(badge); side.append(tm);
    row.append(t); row.append(d); row.append(side);
    return row;
}

// Build the dashboard fragment the overview module reads and writes.
function buildDoc(opts) {
    opts = opts || {};
    var doc = makeDocument();
    function mkId(tag, id, cls) {
        var e = new El(tag);
        e.setAttribute('id', id);
        if (cls) e.classList.add(cls);
        doc._register(e);
        return e;
    }
    function mkVal(id, text, loading) {
        var e = mkId('span', id, 'econ-stat-value');
        if (loading) e.classList.add('loading');
        e.appendText(text);
        return e;
    }

    var panels = new El('div');
    panels.classList.add('dmc-panels');
    panels.setAttribute('data-ov-mode', 'brief');
    doc.body.append(panels);

    var pulse = new El('div');
    pulse.classList.add('dmc-panel');
    pulse.classList.add('pulse-panel');
    panels.append(pulse);

    var toggle = new El('div');
    toggle.classList.add('ov-toggle');
    var toggleBtns = {};
    ['brief', 'live', 'classic'].forEach(function (m) {
        var b = new El('button');
        b.setAttribute('data-ov-mode-btn', m);
        if (m === 'brief') b.classList.add('is-active');
        b.setAttribute('aria-pressed', m === 'brief' ? 'true' : 'false');
        b.appendText(m.charAt(0).toUpperCase() + m.slice(1));
        toggle.append(b);
        toggleBtns[m] = b;
    });
    pulse.append(toggle);

    var read = mkId('p', 'ov-read', 'ov-read'); pulse.append(read);
    var strip = mkId('div', 'ov-strip', 'ov-strip'); pulse.append(strip);
    var detail = mkId('div', 'ov-detail', 'ov-detail'); pulse.append(detail);
    var chart = mkId('div', 'tv-spy-chart', null); pulse.append(chart);
    var dp = mkId('div', 'ov-darkpool', 'ov-darkpool'); pulse.append(dp);
    var dpList = mkId('div', 'ov-dp-list', 'ov-dp-list'); dp.append(dpList);

    var econ = new El('div');
    econ.classList.add('bento-card'); econ.classList.add('card-econ');
    panels.append(econ);
    var econVals = {
        cpi: mkVal('econ-cpi-value', opts.econ && opts.econ.cpi !== undefined ? opts.econ.cpi : '0.0%', !(opts.econ && opts.econ.cpi !== undefined)),
        core: mkVal('econ-core-value', opts.econ && opts.econ.core !== undefined ? opts.econ.core : '0.0%', !(opts.econ && opts.econ.core !== undefined)),
        ppi: mkVal('econ-ppi-value', opts.econ && opts.econ.ppi !== undefined ? opts.econ.ppi : '0.0%', !(opts.econ && opts.econ.ppi !== undefined)),
        fed: mkVal('econ-fed-value', '4.25–4.50%', false)
    };
    econ.append(econVals.cpi); econ.append(econVals.core); econ.append(econVals.ppi); econ.append(econVals.fed);

    var fg = new El('div');
    fg.classList.add('bento-card'); fg.classList.add('card-fg');
    panels.append(fg);
    var fgVal = mkId('div', 'fg-value-num', 'fg-val-num');
    fgVal.appendText(opts.econ && opts.econ.fg !== undefined ? opts.econ.fg : '--');
    fg.append(fgVal);

    var chipsCard = new El('div');
    chipsCard.classList.add('dmc-panel'); chipsCard.classList.add('ov-chips-card');
    chipsCard.setAttribute('id', 'ov-chips-card');
    doc._register(chipsCard);
    panels.append(chipsCard);
    var chips = mkId('div', 'ov-chips', 'ov-chips'); chipsCard.append(chips);

    var list = mkId('div', 'sig-activity-list', 'sig-activity-list');
    doc.body.append(list);
    if (opts.activity === 'empty') {
        list.appendText('No recent signals.');
    } else if (opts.activity === 'loading' || !opts.activity) {
        list.appendText('Loading activity…');
    } else {
        opts.activity.forEach(function (r) { list.append(activityRow(r[0], r[1], r[2], r[3])); });
    }

    return { doc: doc, els: { panels: panels, toggle: toggle, toggleBtns: toggleBtns, read: read, strip: strip, detail: detail, dpList: dpList, chips: chips, list: list, econVals: econVals, fgVal: fgVal } };
}

function makeFetch(opts) {
    opts = opts || {};
    return function (url) {
        var u = String(url);
        if (u.indexOf('daily-predictions.json') !== -1) {
            if (opts.predictions === 'error') return Promise.reject(new Error('predictions fetch failed'));
            return Promise.resolve({ ok: true, json: function () { return Promise.resolve(opts.predictions); } });
        }
        if (u.indexOf('api/darkpool') !== -1) {
            if (opts.darkpool === 'error') return Promise.reject(new Error('darkpool fetch failed'));
            return Promise.resolve({ ok: true, json: function () { return Promise.resolve(opts.darkpool); } });
        }
        return Promise.reject(new Error('unexpected url ' + url));
    };
}

function runModule(doc, fetchImpl) {
    var sandbox = {
        document: doc,
        window: {},
        fetch: fetchImpl,
        MutationObserver: class { observe() {} disconnect() {} },
        console: console
    };
    sandbox.window.window = sandbox.window;
    vm.createContext(sandbox);
    vm.runInContext(jsSrc, sandbox, { filename: 'dashboard-overview.js' });
    return sandbox.window.BCSOverview;
}

function flush() {
    return new Promise(function (resolve) {
        setImmediate(function () { setImmediate(function () { setImmediate(resolve); }); });
    });
}

const DARKPOOL_OK = { symbols: {
    NVDA: { dark_pool_activity_pct: 54.2, dark_buy_pct: 62 },
    SPY: { dark_pool_activity_pct: 41.0, dark_buy_pct: 48 },
    AAPL: { dark_pool_activity_pct: 33.5, dark_buy_pct: 55 },
    TSLA: { dark_pool_activity_pct: 28.1, dark_buy_pct: 39 },
    META: { dark_pool_activity_pct: 19.6, dark_buy_pct: 51 },
    AMZN: { dark_pool_activity_pct: 12.3, dark_buy_pct: 44 },
    CRM: { dark_pool_activity_pct: 5.2, dark_buy_pct: 58 }
} };

// --- Static checks ---

test('toggle exists with all three modes', () => {
    assert.ok(htmlSrc.includes('data-ov-mode="brief"'), 'panels default to Brief mode');
    assert.ok(htmlSrc.includes('data-ov-mode-btn="brief"'), 'Brief toggle button missing');
    assert.ok(htmlSrc.includes('data-ov-mode-btn="live"'), 'Live toggle button missing');
    assert.ok(htmlSrc.includes('data-ov-mode-btn="classic"'), 'Classic toggle button missing');
    assert.ok(htmlSrc.includes('aria-pressed="true"'), 'active toggle is not pressed');
    assert.ok(htmlSrc.includes('role="group"'), 'toggle group has no role');
    assert.ok(htmlSrc.includes('assets/js/pages/dashboard-overview.js?v=20261128-overview'), 'overview script tag missing or unbusted');
    assert.ok(htmlSrc.includes('dashboard.css?v=20261128-overview'), 'dashboard CSS version not bumped for the overview styles');
    assert.ok(cssSrc.includes('.dmc-panels[data-ov-mode="brief"] .card-econ'), 'Brief mode does not collapse the econ card');
    assert.ok(cssSrc.includes('.dmc-panels[data-ov-mode="classic"] .ov-read'), 'Classic mode does not hide the read line');
    assert.ok(cssSrc.includes('.ov-chips-card { grid-column: 2; grid-row: 1 / span 2; }'), 'chips card does not fill the rail');
    assert.ok(jsSrc.includes("setMode"), 'overview module has no setMode');
});

test('old Pulse Dashboard label is gone', () => {
    assert.ok(!htmlSrc.includes('Pulse Dashboard'), 'Pulse Dashboard still in dashboard.html');
    assert.ok(!cssSrc.includes('Pulse Dashboard'), 'Pulse Dashboard still in dashboard.css');
    assert.ok(!jsSrc.includes('Pulse Dashboard'), 'Pulse Dashboard still in dashboard-overview.js');
    assert.ok(htmlSrc.includes('Dashboard Overview'), 'Dashboard Overview title missing');
});

test('predictions file is real and dated', () => {
    assert.equal(predJson.date, '2026-11-27', 'predictions file is not the latest daily file');
    assert.ok(predJson.thesis.includes('China chip rally'), 'thesis is not the real Fri Nov 27 brief call');
    assert.equal(predJson.predictions.length, 20, 'expected 20 Sov calls');
    var bulls = predJson.predictions.filter(function (p) { return p.direction === 'BULL'; }).length;
    assert.equal(bulls, 8, 'expected 8 BULL calls (12 PUTs, 8 CALLs on the tape)');
    predJson.predictions.forEach(function (p) {
        assert.ok(typeof p.symbol === 'string' && p.symbol, 'call without a symbol');
        assert.ok(p.direction === 'BULL' || p.direction === 'BEAR', 'call without a BULL/BEAR direction: ' + p.symbol);
        assert.ok(p.score >= 1 && p.score <= 9, 'score outside 1-9: ' + p.symbol);
        assert.equal(p.horizon, '1D', 'horizon is not 1D: ' + p.symbol);
        assert.ok(typeof p.reasoning === 'string' && p.reasoning.length > 20, 'call without reasoning: ' + p.symbol);
    });
});

test('Classic mode preserves the current panel', () => {
    assert.ok(htmlSrc.includes('id="tv-spy-chart"'), 'SPY chart mount missing from the panel');
    assert.ok(htmlSrc.includes('card-econ'), 'econ card missing from the page');
    assert.ok(htmlSrc.includes('card-fg'), 'sentiment gauge missing from the page');
    assert.ok(htmlSrc.includes('sector-flow-panel'), 'sector strip missing from the page');
    assert.ok(cssSrc.includes('.dmc-panels .card-econ { grid-column: 2; grid-row: 1; }'), 'econ card lost its rail placement');
    assert.ok(cssSrc.includes('.dmc-panels .card-fg { grid-column: 2; grid-row: 2; }'), 'sentiment gauge lost its rail placement');
    assert.ok(cssSrc.includes('.pulse-panel { grid-column: 1; grid-row: 1 / span 2;'), 'pulse panel lost its chart span');
});

// --- vm behaviour ---

test('Brief mode renders the thesis line and 20 chips', async () => {
    var ctx = buildDoc({ econ: { cpi: '4.1%', core: '2.9%', ppi: '1.2%', fg: '52' } });
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    assert.equal(api.getMode(), 'brief', 'default mode is not Brief');
    assert.ok(ctx.els.read.textContent.includes('Fri Nov 27'), 'read line does not carry the predictions date');
    assert.ok(ctx.els.read.textContent.includes('China chip rally'), 'read line is not the real brief thesis');
    var chips = ctx.els.strip.querySelectorAll('.ov-chip');
    assert.equal(chips.length, 20, 'expected 20 prediction chips');
    assert.ok(chips[0].textContent.includes('SPY'), 'first chip is not SPY');
    assert.ok(chips[0].textContent.includes('BEAR'), 'SPY chip does not say BEAR');
    assert.ok(chips[0].textContent.includes('4'), 'SPY chip does not carry its score');
    var dpRows = ctx.els.dpList.querySelectorAll('.ov-dp-row');
    assert.equal(dpRows.length, 5, 'expected the top 5 dark pool movers');
    assert.ok(dpRows[0].textContent.includes('NVDA'), 'top dark pool mover is not NVDA');
    assert.ok(!ctx.els.dpList.textContent.includes('CRM'), 'lowest dark pool mover leaked into the top 5');
    assert.ok(ctx.els.chips.textContent.includes('4.1%'), 'CPI chip does not show the loaded value');
    assert.ok(ctx.els.chips.textContent.includes('52'), 'Fear & Greed chip does not show the loaded value');
});

test('chip click expands the reasoning detail', async () => {
    var ctx = buildDoc({});
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    var chips = ctx.els.strip.querySelectorAll('.ov-chip');
    ctx.els.strip.fire('click', { target: chips[0] });
    assert.ok(ctx.els.detail.classList.contains('is-open'), 'detail did not open on chip click');
    assert.ok(ctx.els.detail.textContent.includes('Score 4/10'), 'detail does not carry the score');
    assert.ok(ctx.els.detail.textContent.includes('below VWAP 722.75'), 'detail does not carry the SPY reasoning');
    ctx.els.strip.fire('click', { target: chips[0] });
    assert.ok(!ctx.els.detail.classList.contains('is-open'), 'detail did not close on second click');
});

test('Live mode reads the activity rows', async () => {
    var ctx = buildDoc({ activity: [['AAPL', 'CALL', '2h ago', 'Open'], ['META', 'PUT', '5h ago', 'Closed'], ['TSLA', 'CALL', '1d ago', 'Open']] });
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    ctx.els.toggle.fire('click', { target: ctx.els.toggleBtns.live });
    assert.equal(api.getMode(), 'live', 'toggle did not switch to Live');
    assert.equal(ctx.els.panels.getAttribute('data-ov-mode'), 'live', 'panels attribute did not switch to Live');
    assert.ok(ctx.els.toggleBtns.live.classList.contains('is-active'), 'Live button is not active');
    assert.ok(ctx.els.toggleBtns.live.getAttribute('aria-pressed') === 'true', 'Live button is not pressed');
    assert.ok(ctx.els.read.textContent.includes('Live engine calls'), 'Live read line is not the live label');
    assert.ok(ctx.els.read.textContent.includes('3 latest'), 'Live read line does not count the rows');
    var chips = ctx.els.strip.querySelectorAll('.ov-chip');
    assert.equal(chips.length, 3, 'expected 3 live chips from the activity rows');
    assert.ok(chips[0].textContent.includes('AAPL'), 'first live chip is not AAPL');
    assert.ok(chips[0].textContent.includes('CALL'), 'AAPL chip does not say CALL');
    assert.ok(chips[0].textContent.includes('2h ago'), 'AAPL chip does not carry its time');
    assert.ok(chips[1].textContent.includes('PUT'), 'META chip does not say PUT');
});

test('Live mode with no signals shows the empty state, not fake calls', async () => {
    var ctx = buildDoc({ activity: 'empty' });
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    ctx.els.toggle.fire('click', { target: ctx.els.toggleBtns.live });
    assert.ok(ctx.els.read.textContent.includes('No recent signals.'), 'empty Live mode does not say so');
    assert.ok(ctx.els.strip.textContent.includes('No recent signals.'), 'empty Live strip does not say so');
    assert.equal(ctx.els.strip.querySelectorAll('.ov-chip').length, 0, 'empty Live mode rendered fake chips');
});

test('Classic mode keeps the current panel', async () => {
    var ctx = buildDoc({});
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    ctx.els.toggle.fire('click', { target: ctx.els.toggleBtns.classic });
    assert.equal(api.getMode(), 'classic', 'toggle did not switch to Classic');
    assert.equal(ctx.els.panels.getAttribute('data-ov-mode'), 'classic', 'panels attribute did not switch to Classic');
    assert.ok(ctx.els.toggleBtns.classic.classList.contains('is-active'), 'Classic button is not active');
});

test('unavailable predictions render the unavailable state', async () => {
    var ctx = buildDoc({});
    var api = runModule(ctx.doc, makeFetch({ predictions: 'error', darkpool: DARKPOOL_OK }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('unavailable'), 'failed read line does not say unavailable');
    assert.ok(ctx.els.strip.textContent.includes('Predictions unavailable.'), 'failed strip does not say unavailable');
    assert.equal(ctx.els.strip.querySelectorAll('.ov-chip').length, 0, 'failed predictions rendered fake chips');
    assert.ok(!ctx.els.read.textContent.includes('S&P'), 'failed read line invented a thesis');
});

test('unavailable dark pool renders the unavailable state', async () => {
    var ctx = buildDoc({});
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: 'error' }));
    await flush();
    assert.ok(ctx.els.dpList.textContent.includes('Dark pool data unavailable.'), 'failed dark pool block does not say unavailable');
    assert.equal(ctx.els.dpList.querySelectorAll('.ov-dp-row').length, 0, 'failed dark pool rendered fake rows');
});

test('econ chips show values when loaded and Unavailable when loading', async () => {
    var ctx = buildDoc({ econ: { cpi: '4.1%', core: '2.9%', ppi: '1.2%', fg: '52' } });
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    assert.ok(ctx.els.chips.textContent.includes('CPI'), 'chips row has no CPI label');
    assert.ok(ctx.els.chips.textContent.includes('4.1%'), 'CPI chip does not show the loaded value');
    assert.ok(ctx.els.chips.textContent.includes('Fear & Greed'), 'chips row has no Fear & Greed label');
    ctx.els.econVals.cpi.classList.add('loading');
    ctx.els.econVals.cpi.textContent = '0.0%';
    api.refresh();
    assert.ok(ctx.els.chips.textContent.includes('Unavailable'), 'loading CPI chip does not say Unavailable');
    assert.ok(!ctx.els.chips.textContent.includes('0.0%'), 'loading CPI value leaked into the chips row');
});

test('mapSovCall rejects rows that cannot be shown honestly', async () => {
    var ctx = buildDoc({});
    var api = runModule(ctx.doc, makeFetch({ predictions: predJson, darkpool: DARKPOOL_OK }));
    await flush();
    assert.equal(api.mapSovCall({ symbol: 'SPY', direction: 'SIDEWAYS', score: 5, horizon: '1D', reasoning: 'x' }), null, 'sideways direction mapped');
    assert.equal(api.mapSovCall({ symbol: 'SPY', direction: 'BULL', horizon: '1D', reasoning: 'x' }), null, 'missing score mapped');
    assert.equal(api.mapSovCall({ direction: 'BULL', score: 5, horizon: '1D', reasoning: 'x' }), null, 'missing symbol mapped');
    var mapped = api.mapSovCall({ symbol: 'NVDA', direction: 'BULL', score: 5, horizon: '1D', reasoning: 'tape confirms' });
    assert.equal(mapped.symbol, 'NVDA', 'good row did not map');
    assert.equal(mapped.direction, 'BULL', 'good row direction did not map');
    assert.equal(mapped.score, 5, 'good row score did not map');
    assert.equal(api.formatPredDate('2026-11-27'), 'Fri Nov 27', 'date did not format');
    assert.equal(api.formatPredDate('2026-11-30'), 'Mon Nov 30', 'Monday date did not format');
});

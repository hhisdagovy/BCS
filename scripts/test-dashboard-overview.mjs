// Dashboard Overview: Classic panel plus the market-read line.
//
// Static checks (no toggle, no modes, no strip, the real predictions file,
// the Classic panel intact) plus a vm harness that drives the real
// assets/js/pages/dashboard-overview.js against a stub DOM and a stubbed
// fetch. The prediction chips moved down to the Signal Channels cards, so
// this module only renders the thesis line. Assertions use plain-string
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
// Fixture: the last full file (Fri Nov 27, 20 calls + graded verdict). The
// live file changes twice a day (thesis-only in the morning, full at 10 AM),
// so behaviour tests pin to this fixture, not the live file.
const predFixture = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/daily-predictions-2026-11-27.json'), 'utf8'));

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
// assertions on escaped text (Today’s read) fail spuriously.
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

// Build the dashboard fragment the overview module reads and writes:
// Classic panel with the market-read line above the chart. No toggle, no
// modes, no strip: the chips moved to the Signal Channels cards.
function buildDoc() {
    var doc = makeDocument();
    function mkId(tag, id, cls) {
        var e = new El(tag);
        e.setAttribute('id', id);
        if (cls) e.classList.add(cls);
        doc._register(e);
        return e;
    }

    var panels = new El('div');
    panels.classList.add('dmc-panels');
    doc.body.append(panels);

    var pulse = new El('div');
    pulse.classList.add('dmc-panel');
    pulse.classList.add('pulse-panel');
    panels.append(pulse);

    var read = mkId('p', 'ov-read', 'ov-read'); pulse.append(read);
    var chart = mkId('div', 'tv-spy-chart', null); pulse.append(chart);

    return { doc: doc, els: { panels: panels, read: read } };
}

function makeFetch(opts) {
    opts = opts || {};
    return function (url) {
        var u = String(url);
        if (u.indexOf('daily-predictions.json') !== -1) {
            if (opts.predictions === 'error') return Promise.reject(new Error('predictions fetch failed'));
            return Promise.resolve({ ok: true, json: function () { return Promise.resolve(opts.predictions); } });
        }
        return Promise.reject(new Error('unexpected url ' + url));
    };
}

function runModule(doc, fetchImpl) {
    var sandbox = {
        document: doc,
        window: {},
        fetch: fetchImpl,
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

// --- Static checks ---

test('no toggle, no modes: the panel is Classic with the read block', () => {
    assert.ok(!htmlSrc.includes('data-ov-mode-btn'), 'toggle button still in dashboard.html');
    assert.ok(!htmlSrc.includes('ov-toggle'), 'toggle still in dashboard.html');
    assert.ok(!htmlSrc.includes('data-ov-mode='), 'mode attribute still in dashboard.html');
    assert.ok(!cssSrc.includes('data-ov-mode'), 'mode rules still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-toggle'), 'toggle styles still in dashboard.css');
    assert.ok(!jsSrc.includes('setMode'), 'setMode still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('getMode'), 'getMode still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('readLiveCalls'), 'Live reader still in dashboard-overview.js');
    assert.ok(htmlSrc.includes('Dashboard Overview'), 'Dashboard Overview title missing');
    assert.ok(htmlSrc.includes('id="dashboard-market-title"'), 'market-read line missing from the panel');
    assert.ok(!htmlSrc.includes('id="ov-strip"'), 'prediction strip still in the panel');
    assert.ok(!htmlSrc.includes('id="ov-detail"'), 'chip detail still in the panel');
    assert.ok(htmlSrc.includes('/assets/js/pages/dashboard-market-read.mjs'), 'overview script tag missing or not re-busted');
    assert.ok(htmlSrc.includes('dashboard.css?v=20261202-dot-level-prices'), 'dashboard CSS version not bumped for the channel blur styles');
});

test('no dark pool strip, no econ chips card', () => {
    assert.ok(!htmlSrc.includes('ov-darkpool'), 'dark pool block still in dashboard.html');
    assert.ok(!htmlSrc.includes('ov-dp-list'), 'dark pool list still in dashboard.html');
    assert.ok(!htmlSrc.includes('ov-chips-card'), 'chips card still in dashboard.html');
    assert.ok(!htmlSrc.includes('id="ov-chips"'), 'chips row still in dashboard.html');
    assert.ok(!cssSrc.includes('.ov-darkpool'), 'dark pool styles still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-dp-'), 'dark pool row styles still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-chips'), 'chips styles still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-chip-stat'), 'chips stat styles still in dashboard.css');
    assert.ok(!jsSrc.includes('darkpool'), 'dark pool code still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('DARKPOOL'), 'dark pool constant still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('readEconChips'), 'econ chips reader still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('ov-chips'), 'chips element still in dashboard-overview.js');
});

test('no strip: the AI scores live on the channel cards now', () => {
    assert.ok(!htmlSrc.includes('ov-strip'), 'strip still in dashboard.html');
    assert.ok(!htmlSrc.includes('ov-detail'), 'chip detail still in dashboard.html');
    assert.ok(!cssSrc.includes('.ov-strip'), 'strip styles still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-chip'), 'chip styles still in dashboard.css');
    assert.ok(!cssSrc.includes('.ov-detail'), 'chip detail styles still in dashboard.css');
    assert.ok(!jsSrc.includes('renderStrip'), 'strip renderer still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('renderDetail'), 'detail renderer still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('onStripClick'), 'strip click handler still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('ov-strip'), 'strip element still in dashboard-overview.js');
    assert.ok(!jsSrc.includes('ov-detail'), 'detail element still in dashboard-overview.js');
});

test('signals header is hidden on phones, desktop keeps it', () => {
    // (2026-11-29) Hamza: the "Updated just now" pill, the filter button,
    // and the search button are gone from the mobile UI. The whole header
    // row hides at 768px, so no empty space is left above the cards.
    // Desktop keeps the row.
    assert.match(cssSrc, /@media \(max-width: 768px\) \{[^}]*\.signals-section-header \{[^}]*display: none;[^}]*\}/s);
    assert.match(cssSrc, /\.signals-section-header \{[^}]*display: flex;/);
});

test('market-read line sits above the chart', () => {
    var readAt = htmlSrc.indexOf('id="dashboard-market-title"');
    var chartAt = htmlSrc.indexOf('id="tv-spy-chart"');
    assert.ok(readAt !== -1 && chartAt !== -1, 'read line or chart mount missing');
    assert.ok(readAt < chartAt, 'market-read line is not above the chart');
});

test('read label and verdict styles exist', () => {
    // (2026-11-28) The label names the line as the briefing prediction; the
    // verdict pill carries the end-of-day grade, green for Confirmed.
    // PR #734 restructured the read block: the verdict line is now the foot
    // (.ov-read-foot) with the evidence text in .ov-read-evidence, and
    // .ov-read-verdict no longer exists.
    assert.ok(cssSrc.includes('.ov-read-label'), 'read label styles missing');
    assert.ok(cssSrc.includes('.ov-read-foot'), 'read verdict foot styles missing');
    assert.ok(cssSrc.includes('.ov-read-evidence'), 'read verdict evidence styles missing');
    assert.ok(cssSrc.includes('.ov-verdict-confirmed'), 'confirmed verdict styles missing');
    assert.ok(cssSrc.includes('.ov-verdict-broken'), 'broken verdict styles missing');
    assert.ok(cssSrc.includes('.ov-verdict-split'), 'split verdict styles missing');
    assert.ok(jsSrc.includes('Morning Brief') && jsSrc.includes('Post-Market Brief'), 'brief links missing from the renderer');
    assert.ok(jsSrc.includes('renderVerdict'), 'verdict renderer missing from the overview module');
});

test('predictions file is real and dated', () => {
    // Structural: the live file changes twice a day (thesis-only in the
    // morning, full at 10 AM), so this asserts shape, not a pinned day.
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(predJson.date), 'predictions file date is not a real date');
    assert.ok(typeof predJson.thesis === 'string' && predJson.thesis.length > 20, 'thesis is not a real brief call');
    assert.ok(Array.isArray(predJson.predictions), 'predictions is not an array');
    // The fixture is the last full file (Fri Nov 27, 20 calls + graded
    // verdict); its content is pinned here so a bad generator is caught.
    assert.equal(predFixture.date, '2026-11-27', 'fixture is not the Fri Nov 27 file');
    assert.ok(predFixture.thesis.includes('China chip rally'), 'fixture thesis is not the real Fri Nov 27 brief call');
    assert.equal(predFixture.thesis_verdict, 'Confirmed', 'fixture verdict is not the real Nov 27 grade');
    assert.ok(typeof predFixture.thesis_grade === 'string' && predFixture.thesis_grade.indexOf('Confirmed.') === 0, 'fixture grade is not the real Nov 27 grade sentence');
    assert.equal(predFixture.predictions.length, 20, 'expected 20 Sov calls');
    var bulls = predFixture.predictions.filter(function (p) { return p.direction === 'BULL'; }).length;
    assert.equal(bulls, 8, 'expected 8 BULL calls (12 PUTs, 8 CALLs on the tape)');
    predFixture.predictions.forEach(function (p) {
        assert.ok(typeof p.symbol === 'string' && p.symbol, 'call without a symbol');
        assert.ok(p.direction === 'BULL' || p.direction === 'BEAR', 'call without a BULL/BEAR direction: ' + p.symbol);
        assert.ok(p.score >= 1 && p.score <= 9, 'score outside 1-9: ' + p.symbol);
        assert.equal(p.horizon, '1D', 'horizon is not 1D: ' + p.symbol);
        assert.ok(typeof p.reasoning === 'string' && p.reasoning.length > 20, 'call without reasoning: ' + p.symbol);
    });
});

test('Classic panel intact', () => {
    assert.ok(htmlSrc.includes('id="tv-spy-chart"'), 'SPY chart mount missing from the panel');
    assert.ok(htmlSrc.includes('card-econ'), 'econ card missing from the page');
    assert.ok(htmlSrc.includes('card-fg'), 'sentiment gauge missing from the page');
    assert.ok(htmlSrc.includes('sector-flow-panel'), 'sector strip missing from the page');
    assert.ok(cssSrc.includes('.dmc-panels .card-econ { grid-column: 2; grid-row: 1; }'), 'econ card lost its rail placement');
    assert.ok(cssSrc.includes('.dmc-panels .card-fg { grid-column: 2; grid-row: 2; }'), 'sentiment gauge lost its rail placement');
    assert.ok(cssSrc.includes('.pulse-panel { grid-column: 1; grid-row: 1 / span 2;'), 'pulse panel lost its chart span');
});

// --- vm behaviour ---

test('renders the thesis line', async () => {
    var ctx = buildDoc();
    var api = runModule(ctx.doc, makeFetch({ predictions: predFixture }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('Fri Nov 27'), 'read line does not carry the predictions date');
    assert.ok(ctx.els.read.textContent.includes('China chip rally'), 'read line is not the real brief thesis');
    // (2026-11-28) The line is labelled as the morning brief's prediction,
    // and the end-of-day verdict renders once the day is graded.
    assert.ok(ctx.els.read.textContent.includes('Post-Market Brief'), 'read line does not link to the end-of-day briefing');
    assert.ok(ctx.els.read.textContent.includes('Correct'), 'read line does not show the end-of-day verdict');
    assert.ok(ctx.els.read.textContent.includes('closed green and held most of the futures gain'), 'read line does not show the verdict evidence');
    assert.equal(ctx.doc.getElementById('ov-strip'), null, 'strip element exists in the overview doc');
    assert.equal(ctx.doc.getElementById('ov-detail'), null, 'detail element exists in the overview doc');
});

test('before the close the label shows and the verdict does not', async () => {
    var morningOnly = JSON.parse(JSON.stringify(predFixture));
    delete morningOnly.thesis_grade;
    delete morningOnly.thesis_verdict;
    var ctx = buildDoc();
    var api = runModule(ctx.doc, makeFetch({ predictions: morningOnly }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('Morning Brief'), 'label missing before the close');
    assert.ok(ctx.els.read.textContent.includes('China chip rally'), 'thesis missing before the close');
    assert.ok(!ctx.els.read.textContent.includes('Correct'), 'verdict rendered before the day was graded');
});

test('unavailable predictions render the unavailable state', async () => {
    var ctx = buildDoc();
    var api = runModule(ctx.doc, makeFetch({ predictions: 'error' }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('unavailable'), 'failed read line does not say unavailable');
    assert.ok(!ctx.els.read.textContent.includes('S&P'), 'failed read line invented a thesis');
});

// Thesis-only file (Hamza 2026-11-30, real-time thesis): the morning brief
// lands ~8:55 AM but the Sov calls are not made until 10 AM, so the file
// carries today's thesis with an empty predictions list. The panel only
// renders the thesis, so it must render it and not fall to the error state.
test('thesis-only file renders the thesis before the 10 AM calls land', async () => {
    var ctx = buildDoc();
    var thesisOnly = { date: '2026-11-30', thesis: 'The S&P closes green Monday, holding Friday\'s rebound.', predictions: [] };
    var api = runModule(ctx.doc, makeFetch({ predictions: thesisOnly }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('Mon Nov 30'), 'thesis-only file did not render today\'s date');
    assert.ok(ctx.els.read.textContent.includes('closes green Monday'), 'thesis-only file did not render the thesis');
    assert.ok(!ctx.els.read.textContent.includes('unavailable'), 'thesis-only file fell to the unavailable state');
});

// A file with no thesis at all is still an error, even with predictions.
test('file with predictions but no thesis still renders unavailable', async () => {
    var ctx = buildDoc();
    var noThesis = { date: '2026-11-30', thesis: '', predictions: predFixture.predictions };
    var api = runModule(ctx.doc, makeFetch({ predictions: noThesis }));
    await flush();
    assert.ok(ctx.els.read.textContent.includes('unavailable'), 'thesis-less file did not say unavailable');
});

test('mapSovCall rejects rows that cannot be shown honestly', async () => {
    var ctx = buildDoc();
    var api = runModule(ctx.doc, makeFetch({ predictions: predFixture }));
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

test('mobile greeting header (date + greeting) is centered, not left-aligned', () => {
    // (2026-11-29) Hamza: center the header on mobile. PR #740 had aligned it
    // left; both mobile queries (768px and 600px) must center it.
    const centered = cssSrc.match(/\.dmc-greeting-left \{ text-align: center; \}/g) || [];
    assert.ok(centered.length >= 2, 'greeting is not centered in both mobile queries (found ' + centered.length + ')');
    assert.ok(!cssSrc.includes('.dmc-greeting-left { text-align: left; }'), 'greeting is still left-aligned on mobile');
});

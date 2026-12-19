// Render check for the member dashboard signal section redesign:
// detail view as "Timeline as cards" + activity panel as a minimal list,
// 9 rows, equal-height cards, and the PUT red / CALL green color rules.
//
// Mobile follow-up: the three header icon buttons are gone, the contracts
// count sits above the entry price (open states only), the right-hand stat
// column right-aligns on phones, and the closed exit line is a big-price row
// mirroring the entry row with no outcome tail.
//
// Merged mobile card (Option 2, C1): on phones the activity panel is gone
// and the card carries its own header, the trade itself with prev/next
// arrows and a dots row, plus a View All footer with the position count.
// The exit row takes the outcome color with the faintest tint, and the
// stat grid lays out Strike / MFI, Premium / VWAP, Expiry / Volume.
// A 2px hard line closes the Why section at the end of every card, open
// and closed, desktop and mobile.
// Trend spark (Example 3, Minimal): the real underlying path over the
// contract life, beside the entry/exit prices on desktop, stacked under
// the prices on phones. Signed percent vs entry up front, green when
// winning, red when losing. Bars come from /api/replay/bars (1m, Yahoo
// via the backend); no bars, no spark, never a fabricated path.
// Desktop renders exactly as before: same DOM order, same activity list.
//
// Desktop dots + auto-fit: the PROGRESS timeline cards are gone on desktop
// and the 4 progress dots sit top-right next to the entry/exit prices,
// with the detail line under them. The card is one column: header, prices
// + dots, stat grid, Why story. The panel heading reads "Recent Signals"
// and the base list is 5 rows; the auto-fit adds rows from the fetched 9
// (cap 9) until the panel matches the card height, then spreads the rows
// evenly. Mobile is untouched: merged card, carousel, dots below the stats,
// CURRENT row.
//
// Drives the real assets/js/backend-signals.js in a vm with a stub DOM and
// a stubbed signals feed. The fixture is the live 2026-11-25 payload from
// GET /api/signals/latest?limit=9, values copied verbatim (ids shortened).
// No network, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsSrc = fs.readFileSync(path.join(root, 'assets/js/backend-signals.js'), 'utf8');
const dotsSrc = fs.readFileSync(path.join(root, 'assets/js/backend-signals-dots.js'), 'utf8');
const pnlSrc = fs.readFileSync(path.join(root, 'assets/js/backend-signals-pnl.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'assets/css/pages/dashboard.css'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');

// Live 2026-11-25 rows, newest first. Only the fields the renderers read.
const SIGNALS = [
    { id: 'aapl-open', stock: 'AAPL', timestamp: '2026-11-25T19:40:24.488681+00:00', price: 355.5050048828125, status: 'Open', exit_reason: null, exit_price: null, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 348.49125207530915, mfi: 74.02776343967048, closed_at: null, signal_title: 'Call Momentum', context_json: null, contract: { type: 'Call', strike: 352.5, premium: 4.475, expiration: '2026-11-27', volume: 11460 } },
    { id: 'meta-stop-1', stock: 'META', timestamp: '2026-11-25T15:30:24.85214+00:00', price: 574.219970703125, status: 'Closed', exit_reason: 'Initial Stop Hit', exit_price: 579.635498046875, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 576.8657156219826, mfi: 17.84148495290087, closed_at: '2026-11-25T16:40:24.6075+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 577.5, premium: 7.65, expiration: '2026-11-27', volume: 145 } },
    { id: 'meta-stop-2', stock: 'META', timestamp: '2026-11-24T17:00:25.329216+00:00', price: 586.8350219726562, status: 'Closed', exit_reason: 'Initial Stop Hit', exit_price: 590.6500244140625, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 590.4401352847203, mfi: 69.38684296096366, closed_at: '2026-11-24T17:20:24.942547+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 590.0, premium: 11.65, expiration: '2026-11-27', volume: 465 } },
    { id: 'amzn-tp3', stock: 'AMZN', timestamp: '2026-11-24T15:30:25.456699+00:00', price: 253.44590759277344, status: 'Closed', exit_reason: 'TP3 Final Target', exit_price: 239.97999572753906, tp1_at: '2026-11-24T16:40:25.027706+00:00', tp1_price: 251.08999633789062, tp2_at: '2026-11-25T14:40:23.693657+00:00', tp2_price: 239.97999572753906, vwap: 254.08186697153238, mfi: 62.032189396202604, closed_at: '2026-11-25T14:40:26.749945+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 255.0, premium: 3.825, expiration: '2026-11-27', volume: 171 } },
    { id: 'meta-trail', stock: 'META', timestamp: '2026-11-17T20:10:24.869504+00:00', price: 618.7050170898438, status: 'Closed', exit_reason: 'Trailing Stop Hit', exit_price: 616.1630249023438, tp1_at: '2026-11-18T14:50:24.356924+00:00', tp1_price: 614.5999755859375, tp2_at: '2026-11-18T16:20:24.758093+00:00', tp2_price: 611.4199829101562, vwap: 619.4073562421722, mfi: 43.757658270586646, closed_at: '2026-11-18T17:50:23.873536+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 620.0, premium: 13.925, expiration: '2026-11-20', volume: 880 } },
    { id: 'tsla-stop', stock: 'TSLA', timestamp: '2026-11-17T16:40:24.309834+00:00', price: 378.3500061035156, status: 'Closed', exit_reason: 'Initial Stop Hit', exit_price: 385.5892028808594, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 379.82611486950924, mfi: 74.12753100443231, closed_at: '2026-11-18T15:00:26.431124+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 380.0, premium: 9.325, expiration: '2026-11-20', volume: 5103 } },
    { id: 'amzn-stop', stock: 'AMZN', timestamp: '2026-11-17T16:20:24.675761+00:00', price: 255.49000549316406, status: 'Closed', exit_reason: 'Initial Stop Hit', exit_price: 261.6099853515625, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 257.52870153282805, mfi: 51.21765933510119, closed_at: '2026-11-18T14:50:24.478685+00:00', signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 257.5, premium: 5.5, expiration: '2026-11-20', volume: 616 } },
    { id: 'tsla-force', stock: 'TSLA', timestamp: '2026-11-11T19:30:24.959373+00:00', price: 392.489990234375, status: 'Closed', exit_reason: 'Thursday Force Close', exit_price: 397.31280517578125, tp1_at: '2026-11-12T20:20:22.764+00:00', tp1_price: 396.0350036621094, tp2_at: null, tp2_price: null, vwap: 393.41451614306266, mfi: 6.4582467396393355, closed_at: '2026-11-12T20:30:23.820095+00:00', signal_title: 'Call Reversal', context_json: null, contract: { type: 'Call', strike: 390.0, premium: 6.8, expiration: '2026-11-13', volume: 11441 } },
    { id: 'spy-trail', stock: 'SPY', timestamp: '2026-11-11T17:40:23.873692+00:00', price: 761.22998046875, status: 'Closed', exit_reason: 'Trailing Stop Hit', exit_price: 760.3200073242188, tp1_at: '2026-11-11T18:25:13.006622+00:00', tp1_price: 761.885009765625, tp2_at: null, tp2_price: null, vwap: 758.8982753510944, mfi: 99.05187484198701, closed_at: '2026-11-11T19:30:25.222506+00:00', signal_title: 'Call Momentum', context_json: null, contract: { type: 'Call', strike: 760.0, premium: 1.485, expiration: '2026-11-11', volume: 482786 } },
];

// --- Minimal DOM stub: enough tree for the renderers, nothing more. ---

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);

class El {
    constructor(tag) {
        this.tagName = String(tag).toUpperCase();
        this.children = [];
        this.parentNode = null;
        this.dataset = {};
        this.attributes = {};
        this.style = {};
        this._cls = new Set();
        this.classList = {
            add: (...c) => c.forEach((x) => this._cls.add(x)),
            remove: (...c) => c.forEach((x) => this._cls.delete(x)),
            toggle: (c, force) => {
                const on = force !== undefined ? force : !this._cls.has(c);
                if (on) this._cls.add(c); else this._cls.delete(c);
                return on;
            },
            contains: (c) => this._cls.has(c),
        };
        this._innerHTML = '';
        this.textContent = '';
        this.hidden = false;
        this.value = '';
        this.id = '';
        this.scrollHeight = 0;
        this.offsetHeight = 0;
        this._listeners = {};
    }
    get className() { return [...this._cls].join(' '); }
    set className(v) { this._cls = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    get innerHTML() {
        if (this._src != null && this._innerStart != null) return this._src.slice(this._innerStart, this._innerEnd);
        return this._innerHTML;
    }
    set innerHTML(html) {
        // Clear the parsed-source slice, so a later read returns the new
        // markup instead of the stale slice (a tap handler rewrites the
        // progress detail line this way).
        this._src = null;
        this._innerStart = null;
        this._innerEnd = null;
        this._innerHTML = String(html);
        this.children = [];
        parseHtml(this, this._innerHTML);
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === 'id') this.id = String(value);
        if (name === 'class') this.className = String(value);
        if (name.startsWith('data-')) this.dataset[toCamel(name.slice(5))] = String(value);
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name); }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
    closest(sel) {
        let el = this;
        while (el) {
            if (matchPart(el, sel)) return el;
            el = el.parentNode;
        }
        return null;
    }
    querySelector(sel) { return queryAll(this, sel)[0] || null; }
    querySelectorAll(sel) { return queryAll(this, sel); }
}

function toCamel(s) { return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }

function parseHtml(parent, html) {
    const stack = [parent];
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^>]*?)?)\/?>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
        const [whole, closing, tag, attrStr] = m;
        if (closing) {
            for (let i = stack.length - 1; i >= 1; i--) {
                if (stack[i].tagName === tag.toUpperCase()) {
                    const el = stack[i];
                    el._src = html;
                    el._innerStart = el._openEnd;
                    el._innerEnd = m.index;
                    stack.length = i;
                    break;
                }
            }
            continue;
        }
        const el = new El(tag);
        const attrRe = /([a-zA-Z][a-zA-Z0-9-]*)(?:="([^"]*)")?/g;
        let a;
        while ((a = attrRe.exec(attrStr || '')) !== null) {
            const [, name, value = ''] = a;
            el.setAttribute(name, value);
            if (name === 'value') el.value = value;
        }
        stack[stack.length - 1].appendChild(el);
        el._openEnd = re.lastIndex;
        const selfClosing = whole.endsWith('/>') || VOID_TAGS.has(tag.toLowerCase());
        if (!selfClosing) stack.push(el);
        else { el._src = html; el._innerStart = re.lastIndex; el._innerEnd = re.lastIndex; }
    }
}

function matchPart(el, part) {
    let rest = part;
    const tagM = rest.match(/^([a-zA-Z][a-zA-Z0-9]*)/);
    if (tagM) { if (el.tagName !== tagM[1].toUpperCase()) return false; rest = rest.slice(tagM[1].length); }
    for (const c of rest.match(/\.[a-zA-Z0-9_-]+/g) || []) {
        if (!el.classList.contains(c.slice(1))) return false;
    }
    const attrM = rest.match(/\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]/);
    if (attrM) {
        const v = el.getAttribute(attrM[1]);
        if (v === null) return false;
        if (attrM[2] !== undefined && v !== attrM[2]) return false;
    }
    const idM = rest.match(/#([a-zA-Z0-9_-]+)/);
    if (idM && el.id !== idM[1]) return false;
    return true;
}

function queryAll(root, selector) {
    const parts = selector.trim().split(/\s+/);
    let current = [root];
    for (const part of parts) {
        const next = [];
        for (const base of current) {
            (function walk(el) {
                for (const child of el.children) {
                    if (matchPart(child, part)) next.push(child);
                    walk(child);
                }
            })(base);
        }
        current = next;
    }
    return current;
}

function buildDocument() {
    const body = new El('body');
    const doc = {
        body,
        activeElement: null,
        // Document-level listeners are recorded, so tests can dispatch
        // events like 'bcs:quotes' the way the dashboard does.
        _listeners: {},
        createElement: (tag) => new El(tag),
        getElementById: (id) => queryAll(body, `#${id}`)[0] || null,
        querySelector: (sel) => queryAll(body, sel)[0] || null,
        querySelectorAll: (sel) => queryAll(body, sel),
        addEventListener: (type, fn) => { (doc._listeners[type] ||= []).push(fn); },
    };
    // Static dashboard shell the script wires into.
    const outer = new El('div'); outer.className = 'sig-carousel-outer';
    const track = new El('div'); track.id = 'latest-signals-list'; track.className = 'sig-carousel-track';
    outer.appendChild(track); body.appendChild(outer);
    const dots = new El('div'); dots.id = 'sig-carousel-dots'; body.appendChild(dots);
    const count = new El('span'); count.id = 'sig-carousel-count'; body.appendChild(count);
    const badge = new El('span'); badge.id = 'latest-signals-count'; body.appendChild(badge);
    const label = new El('span'); label.id = 'sig-refresh-label'; body.appendChild(label);
    const controls = new El('div'); controls.id = 'sig-bottom-controls'; body.appendChild(controls);
    const search = new El('input'); search.id = 'sig-search'; body.appendChild(search);
    const footer = new El('div'); footer.className = 'sig-carousel-footer'; body.appendChild(footer);
    const panel = new El('aside'); panel.className = 'sig-activity-panel';
    const carousel = new El('div'); carousel.className = 'sig-activity-carousel';
    const prev = new El('button'); prev.className = 'sig-activity-arrow sig-activity-prev';
    const next = new El('button'); next.className = 'sig-activity-arrow sig-activity-next';
    const list = new El('div'); list.id = 'sig-activity-list'; list.className = 'sig-activity-list';
    carousel.appendChild(prev); carousel.appendChild(list); carousel.appendChild(next);
    panel.appendChild(carousel); body.appendChild(panel);
    return doc;
}

async function renderWith(payload, opts = {}) {
    const doc = buildDocument();
    // Stateful localStorage, same as the browser (the journal pending
    // trade uses it; the contracts stepper is gone).
    const store = new Map();
    const sandbox = {
        console,
        document: doc,
        fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        setInterval: () => 0,
        clearInterval: () => {},
        setTimeout: () => 0,
        clearTimeout: () => {},
        // requestAnimationFrame runs synchronously here, so the auto-fit
        // scheduled after a render executes before renderWith returns.
        // (_syncCommandFeaturedHeight reads zero stub heights and no-ops.)
        requestAnimationFrame: (fn) => { fn(); return 0; },
        AbortSignal,
        URL,
        // Window-level listeners are recorded, so tests can dispatch
        // resize the way the browser does.
        _listeners: {},
        addEventListener: function (type, fn) { (this._listeners[type] ||= []).push(fn); },
    };
    // A mobile viewport answers the desktop media query false, so the
    // auto-fit never runs there. Default (no matchMedia) is desktop.
    if (opts.mobile) {
        sandbox.matchMedia = () => ({ matches: false, addEventListener: () => {} });
    }
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    // The dots and P&L blocks are split modules, loaded before the main
    // file exactly as lazy-widget-loader.js loads them in the browser.
    vm.runInContext(dotsSrc, sandbox, { filename: 'backend-signals-dots.js' });
    vm.runInContext(pnlSrc, sandbox, { filename: 'backend-signals-pnl.js' });
    vm.runInContext(jsSrc, sandbox, {
        filename: 'backend-signals.js',
        importModuleDynamically: async () => { throw new Error('module imports disabled in test'); },
    });
    // The dashboard reads bcs_signals directly under row-level security
    // since the open /api/signals/latest route retired, so the harness
    // hands it a stub client. Fixture rows keep their old nested contract
    // shape here and flatten to table columns on the way in, which keeps
    // every fixture below readable as the live payload it was copied from.
    const tableRows = payload.map(({ contract, ...row }) => ({
        ...row,
        contract_type: contract?.type, strike: contract?.strike,
        premium: contract?.premium, expiration: contract?.expiration,
        volume: contract?.volume,
    }));
    const query = {
        select: () => query, order: () => query, limit: () => query,
        in: () => query, ilike: () => query, eq: () => query,
        abortSignal: () => Promise.resolve({ data: tableRows, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
    };
    const supabase = {
        from: () => query,
        auth: { getSession: async () => ({ data: { session: null } }) },
    };
    sandbox.window.BCSSignals.init({ supabase, channelEnabled: {} });
    // Let the query promise chain and the render settle.
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    return {
        doc,
        track: doc.getElementById('latest-signals-list'),
        list: doc.getElementById('sig-activity-list'),
        sandbox,
        store,
    };
}

function dispatchDocumentEvent(doc, type) {
    const evt = { type, preventDefault() {}, stopPropagation() {} };
    for (const fn of (doc._listeners[type] || [])) fn(evt);
}

function dispatchWindowEvent(ctx, type) {
    const evt = { type, preventDefault() {}, stopPropagation() {} };
    for (const fn of (ctx.sandbox._listeners[type] || [])) fn(evt);
}

function allMatches(html, re) {
    return [...html.matchAll(re)].map((m) => m[1]);
}

const closedFirst = [SIGNALS[3], ...SIGNALS.filter((_, i) => i !== 3)];
let openCtx, closedCtx;
test.before(async () => {
    openCtx = await renderWith(SIGNALS);
    closedCtx = await renderWith(closedFirst);
});

test('closed AMZN card: timeline cards are gone, dots carry progress', () => {
    const card = closedCtx.track.querySelector('.sig-card.active');
    const html = card.innerHTML;
    assert.ok(card.classList.contains('sig-featured-card'));
    assert.equal(card.getAttribute('data-status'), 'closed');
    // No timeline column, no timeline cards anywhere in the card.
    assert.doesNotMatch(html, /sig-timeline-card/);
    assert.doesNotMatch(html, /sig-timeline-col/);
    assert.doesNotMatch(html, /sig-featured-split/);
    // The dots are the only progress view now; no date or pricing
    // renders underneath them (Hamza 2026-11-29).
    assert.equal(card.querySelectorAll('[data-prog-dot]').length, 4);
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
    assert.doesNotMatch(html, /sig-prog-detail/);
    assert.doesNotMatch(html, /vs entry/);
    assert.match(html, /Nov 24/);
    assert.match(html, /Nov 25/);
    assert.match(html, /\d{1,2}:\d{2} [AP]M/);
});

test('closed AMZN card: header, entry price, stat grid', () => {
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.match(html, /<span class="sig-detail-ticker">AMZN<\/span>/);
    assert.match(html, /<span class="sig-detail-dir put">PUT<\/span>/);
    assert.match(html, /<div class="sig-entry-price">\$253\.45<\/div>/);
    for (const [label, value] of [['Strike', '$255.00'], ['Premium', '$3.83'], ['Expiry', 'Nov 27'], ['VWAP', '$254.08'], ['MFI', '62.0'], ['Volume', '171']]) {
        assert.match(html, new RegExp(`sig-stat-cell[^>]*>\\s*<span>${label}<\\/span>`), `${label} cell present`);
        assert.ok(html.includes(value), `${label} shows ${value}`);
    }
    assert.doesNotMatch(html, /sig-live-block/);
});

test('closed AMZN card: exit row mirrors the entry row, tail removed', () => {
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.match(html, /<span class="sig-entry-label">Exited<\/span>/);
    assert.match(html, /<div class="sig-entry-price">\$239\.98<\/div>/);
    // Same classes as the entry row, so the sizes match at every breakpoint.
    assert.deepEqual(allMatches(html, /<div class="sig-entry-price">(\$[\d,]+\.\d{2})<\/div>/g), ['$253.45', '$239.98']);
    assert.doesNotMatch(html, /sig-exit-line/);
    assert.doesNotMatch(html, /sig-outcome/);
    assert.doesNotMatch(html, /open 23 hours/);
    assert.doesNotMatch(html, /· open /);
    // The why-closed story still carries the percent.
    assert.match(html, /<span class="sig-story-pct pos">\+5\.31%<\/span>/);
});

test('header icon buttons removed, open and closed states', () => {
    for (const ctx of [openCtx, closedCtx]) {
        const html = ctx.track.querySelector('.sig-card.active').innerHTML;
        assert.doesNotMatch(html, /sig-card-actions/);
        assert.doesNotMatch(html, /sig-action-btn/);
        assert.doesNotMatch(html, /openSignalChart/);
        assert.doesNotMatch(html, /logDashboardSignalToJournal/);
        assert.doesNotMatch(html, /fa-chart-line/);
        assert.doesNotMatch(html, /fa-clock-rotate-left/);
        assert.doesNotMatch(html, /fa-book-open/);
    }
    assert.doesNotMatch(cssSrc, /sig-card-actions/);
    assert.doesNotMatch(cssSrc, /sig-action-btn/);
    assert.doesNotMatch(jsSrc, /sig-card-actions/);
    assert.doesNotMatch(jsSrc, /sig-action-btn/);
});

test('open AAPL card: no contracts control at all', () => {
    const html = openCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.doesNotMatch(html, /data-live-qty/);
    assert.doesNotMatch(html, /data-live-step/);
    assert.doesNotMatch(html, /sig-qty-head/);
    assert.doesNotMatch(html, /sig-qty-row/);
    assert.doesNotMatch(html, /sig-live-qty-input/);
    assert.doesNotMatch(html, /sig-live-qty-unit/);
    assert.match(html, /Contract Value Now/);
    assert.match(html, /Open P&amp;L/);
    // Closed card has no contracts control either.
    const closedHtml = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.doesNotMatch(closedHtml, /data-live-qty/);
    assert.doesNotMatch(closedHtml, /sig-qty-head/);
    assert.doesNotMatch(closedHtml, /sig-qty-row/);
});

test('mobile: right-hand stat column right-aligns under the entry price', () => {
    // Right column is MFI, VWAP, Volume now (MFI took Premium's old spot).
    for (const ctx of [openCtx, closedCtx]) {
        const html = ctx.track.querySelector('.sig-card.active').innerHTML;
        for (const label of ['MFI', 'VWAP', 'Volume']) {
            assert.match(html, new RegExp(`sig-stat-cell[^>]*sig-stat-right[^>]*>\\s*<span>${label}<\\/span>`), `${label} is a right-column cell`);
        }
        for (const label of ['Strike', 'Premium', 'Expiry']) {
            assert.doesNotMatch(html, new RegExp(`sig-stat-cell[^>]*sig-stat-right[^>]*>\\s*<span>${label}<\\/span>`), `${label} is not a right-column cell`);
        }
    }
    const ruleAt = cssSrc.indexOf('.sig-stat-grid .sig-stat-cell.sig-stat-right { text-align: right; }');
    assert.ok(ruleAt !== -1, 'right-align rule exists');
    const mediaAt = cssSrc.lastIndexOf('@media', ruleAt);
    assert.match(cssSrc.slice(mediaAt, ruleAt), /max-width: 768px/, 'right-align fires at phone widths only');
    // Desktop grid stays 3-up.
    assert.match(cssSrc, /\.sig-stat-grid \{\s*display: grid;\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
});

test('mobile: stat grid lays out Strike / MFI, Premium / VWAP, Expiry / Volume', () => {
    // DOM order stays Strike, Premium, Expiry, VWAP, MFI, Volume, so
    // desktop renders exactly as before; phones reorder by CSS order.
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.deepEqual(allMatches(html, /sig-stat-cell[^>]*>\s*<span>([A-Za-z]+)<\/span>/g),
        ['Strike', 'Premium', 'Expiry', 'VWAP', 'MFI', 'Volume']);
    const orderRules = [
        ['.sig-stat-strike { order: 1; }', 'Strike first'],
        ['.sig-stat-mfi { order: 2; }', 'MFI second'],
        ['.sig-stat-premium { order: 3; }', 'Premium third'],
        ['.sig-stat-vwap { order: 4; }', 'VWAP fourth'],
        ['.sig-stat-expiry { order: 5; }', 'Expiry fifth'],
        ['.sig-stat-volume { order: 6; }', 'Volume sixth'],
    ];
    for (const [rule, why] of orderRules) {
        const at = cssSrc.indexOf(rule);
        assert.ok(at !== -1, `${why}: ${rule}`);
        const mediaAt = cssSrc.lastIndexOf('@media', at);
        assert.match(cssSrc.slice(mediaAt, at), /max-width: 768px/, `${why} fires at phone widths only`);
    }
});

test('closed AMZN card: story inside the card with one signed green percent', () => {
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.match(html, /<div class="sig-story-label">Why this position closed<\/div>/);
    assert.match(html, /after price ran through the final profit target/);
    assert.match(html, /<span class="sig-story-pct pos">\+5\.31%<\/span>/);
    assert.doesNotMatch(html, /sig-story-pct neg/);
    assert.match(html, /Derived from the Algo’s logged exit data/);
});

test('story expand: two sentences by default, button top-right reveals the rest', () => {
    // (2026-11-29) Hamza: the close description reads two sentences by
    // default, with a button in the top right to expand for the full
    // explanation. The AMZN closed story has five sentences; only the
    // first two (the close reason and the logged exit reason) show until
    // the button is tapped.
    const card = closedCtx.track.querySelector('.sig-card.active');
    const story = card.querySelector('.sig-story');
    assert.ok(story, 'story block present');
    const short = story.querySelector('.sig-story-text');
    const full = story.querySelector('[data-story-full]');
    const btn = story.querySelector('[data-story-expand]');
    assert.ok(short, 'short text present');
    assert.ok(full, 'full text present');
    assert.ok(btn, 'expand button present');
    assert.match(short.innerHTML, /after price ran through the final profit target/);
    assert.match(short.innerHTML, /Logged exit reason/);
    assert.doesNotMatch(short.innerHTML, /Shares exited at/);
    assert.doesNotMatch(short.innerHTML, /The position reached/);
    assert.ok(full.hasAttribute('hidden'), 'full text hidden by default');
    assert.match(full.innerHTML, /Shares exited at/);
    assert.match(btn.innerHTML, /Read more/);
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    // The button sits in the story head, top-right of the label.
    assert.ok(story.querySelector('.sig-story-head'), 'story head present');
    assert.ok(story.querySelector('.sig-story-head').innerHTML.indexOf('sig-story-label') < story.querySelector('.sig-story-head').innerHTML.indexOf('sig-story-expand'), 'button after the label in the head');
    // Tap to expand, tap again to collapse.
    // (2026-11-29) Hamza: the description is limited to two lines, so
    // the story carries sig-story-has-more while a Read more button
    // exists, and expanding adds sig-story-expanded to unclamp it.
    assert.ok(story.classList.contains('sig-story-has-more'), 'clamped while a Read more button exists');
    dispatchClick(closedCtx.doc, btn);
    assert.ok(!full.hasAttribute('hidden'), 'full text visible after expand');
    assert.equal(btn.textContent, 'Show less');
    assert.ok(story.classList.contains('sig-story-expanded'), 'expanded unclamps the short text');
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    dispatchClick(closedCtx.doc, btn);
    assert.ok(full.hasAttribute('hidden'), 'full text hidden again after collapse');
    assert.equal(btn.textContent, 'Read more');
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.ok(!story.classList.contains('sig-story-expanded'), 'collapsing re-clamps the short text');
    // CSS: the head is a flex row and the button is a small gold link.
    assert.match(cssSrc, /\.sig-story-head \{[^}]*display: flex;[^}]*justify-content: space-between;[^}]*\}/s);
    assert.match(cssSrc, /\.sig-story-expand \{[^}]*color: rgba\(201, 176, 55, 0\.95\);[^}]*\}/s);
});

test('story divider: hard line closes the Why section on open and closed cards', () => {
    // The render is shared, so the same markup serves desktop and the
    // mobile merged card; the rule itself is a base rule, not phone-only.
    for (const ctx of [openCtx, closedCtx]) {
        const html = ctx.track.querySelector('.sig-card.active').innerHTML;
        assert.equal(allMatches(html, /<div class="sig-story-rule" aria-hidden="true"><\/div>/g).length, 1, 'exactly one story rule');
        const fenceAt = html.indexOf('sig-story-fence');
        const ruleAt = html.indexOf('sig-story-rule');
        const footAt = html.indexOf('sig-merged-foot');
        assert.ok(fenceAt !== -1 && ruleAt > fenceAt, 'rule follows the story fence');
        assert.ok(footAt !== -1 && ruleAt < footAt, 'rule precedes the footer');
    }
    // No story, no rule: every rendered card carries exactly one of each.
    for (const ctx of [openCtx, closedCtx]) {
        const cards = ctx.track.querySelectorAll('.sig-card');
        assert.equal(cards.length, 9);
        for (const card of cards) {
            const html = card.innerHTML;
            assert.equal(allMatches(html, /<div class="sig-story[" ]/g).length, allMatches(html, /sig-story-rule/g).length, 'one rule per story');
        }
    }
    // Hard line: 2px, clearly visible, same neutral language as the card
    // dividers (the story top border is 1px at 0.09; this is 2px at 0.22).
    assert.match(cssSrc, /\.sig-story-rule \{\s*height: 2px;\s*margin-top: 0;\s*background: rgba\(255,255,255,0\.22\);\s*\}/);
    // Base rule, not inside any @media block: brace depth at the rule,
    // counted from the nearest preceding @media open, is zero.
    const ruleAt = cssSrc.indexOf('.sig-story-rule {');
    const mediaAt = cssSrc.lastIndexOf('@media', ruleAt);
    let depth = 0;
    for (const ch of cssSrc.slice(mediaAt, ruleAt)) {
        if (ch === '{') depth++;
        if (ch === '}') depth--;
    }
    assert.equal(depth, 0, 'story rule is a base rule, not inside a media block');
});

test('open AAPL card: live block, no timeline cards, no exit line', () => {
    const card = openCtx.track.querySelector('.sig-card.active');
    const html = card.innerHTML;
    assert.equal(card.getAttribute('data-status'), 'open');
    assert.match(html, /<span class="sig-detail-dir call">CALL<\/span>/);
    assert.match(html, /<div class="sig-entry-price">\$355\.51<\/div>/);
    assert.doesNotMatch(html, /sig-timeline-card/);
    // Progress is the dots now, all hollow, TP1 by default.
    const dots = card.querySelectorAll('[data-prog-dot]');
    assert.equal(dots.length, 4);
    for (const d of dots) assert.ok(!d.classList.contains('done'), 'nothing hit yet');
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
    assert.match(html, /Contract Value Now/);
    assert.match(html, /Open P&amp;L/);
    assert.doesNotMatch(html, /sig-exit-line/);
    assert.doesNotMatch(html, /sig-outcome/);
    assert.doesNotMatch(html, /sig-story-pct/);
    assert.match(html, /<div class="sig-story-label">Why this position opened<\/div>/);
    assert.match(html, /AAPL fired a Call Momentum signal/);
    for (const [label, value] of [['Strike', '$352.50'], ['Premium', '$4.47'], ['Expiry', 'Nov 27'], ['VWAP', '$348.49'], ['MFI', '74.0'], ['Volume', '11,460']]) {
        assert.match(html, new RegExp(`sig-stat-cell[^>]*>\\s*<span>${label}<\\/span>`), `${label} cell present`);
        assert.ok(html.includes(value), `${label} shows ${value}`);
    }
});

test('activity list: base 5 rows, minimal, ticker / direction / status / time', () => {
    const html = openCtx.list.innerHTML;
    const rows = openCtx.list.querySelectorAll('.sig-activity-row');
    assert.equal(rows.length, 5, 'base list is the 5 most recent');
    assert.ok(rows[0].classList.contains('active'), 'first row is the selected one');
    assert.deepEqual(allMatches(html, /sig-activity-ticker">([A-Z]+)</g),
        ['AAPL', 'META', 'META', 'AMZN', 'META']);
    assert.deepEqual(allMatches(html, /sig-activity-dir (call|put)">(CALL|PUT)</g),
        ['call', 'put', 'put', 'put', 'put']);
    assert.deepEqual(allMatches(html, /sig-status-badge \w+">([A-Za-z ]+)</g),
        ['Open', 'Stopped', 'Stopped', 'Closed', 'Stopped']);
    assert.equal(allMatches(html, /sig-time">(\d+[smhd] ago)</g).length, 5);
    assert.doesNotMatch(html, /sig-activity-type/);
    assert.doesNotMatch(html, /sig-activity-main/);
    assert.doesNotMatch(html, /sig-activity-top/);
    assert.doesNotMatch(html, /Momentum/);
    // The compact card names the list Recent alerts.
    assert.match(htmlSrc, /<h2 id="dd-alerts-title">Recent alerts<\/h2>/);
    assert.match(htmlSrc, /aria-labelledby="dd-alerts-title"/);
    assert.doesNotMatch(htmlSrc, /Recent Signal Activity/);
});

test('equal heights: parent stretches both cards, rows spread evenly', () => {
    assert.match(cssSrc, /\.sig-command-center \{[^}]*align-items: stretch/s);
    assert.match(cssSrc, /\.sig-command-center \.sig-activity-panel \{[^}]*align-self: stretch;[^}]*height: auto/s);
    assert.match(cssSrc, /\.sig-activity-list \{[^}]*flex: 1 1 auto;[^}]*justify-content: space-between/s);
    // Spread state (auto-fit at 9 rows, still short): even gaps, rows
    // stop growing, desktop only.
    const spreadAt = cssSrc.indexOf('.sig-command-center .sig-activity-list.sig-activity-spread { justify-content: space-evenly; }');
    assert.ok(spreadAt !== -1, 'spread list rule exists');
    const mediaAt = cssSrc.lastIndexOf('@media', spreadAt);
    assert.match(cssSrc.slice(mediaAt, spreadAt), /min-width: 769px/, 'spread fires on desktop only');
    assert.match(cssSrc, /\.sig-command-center \.sig-activity-list\.sig-activity-spread \.sig-activity-row \{ flex: 0 0 auto; \}/);
});

test('color rules: PUT red, CALL green, signed values one color', () => {
    assert.match(cssSrc, /\.sig-detail-dir\.put \{ color: #f87171; \}/);
    assert.match(cssSrc, /\.sig-detail-dir\.call \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-activity-dir\.put \{ color: #f87171; \}/);
    assert.match(cssSrc, /\.sig-activity-dir\.call \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-story-pct\.pos \{ color: #4ade80;[^}]*\}/);
    assert.match(cssSrc, /\.sig-live-pct\.pos,\n\s*\.sig-live-total\.pos \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-live-pct\.neg,\n\s*\.sig-live-total\.neg \{ color: #f87171; \}/);
    assert.match(cssSrc, /\.sig-activity-row\.active \{[^}]*border-left-color: var\(--primary-gold\)/s);
    assert.match(cssSrc, /\.sig-entry-price \{[^}]*font-weight: 300/s);
    assert.match(jsSrc, /\(pct < 0 \? '-' : '\+'\)/);
});

test('source: 9 signals fetched, base 5 rows, no story strip, no dead markup', () => {
    assert.match(jsSrc, /slice\(0, 9\)/);
    // The panel renders 5 by default; the auto-fit adds rows up to 9.
    assert.match(jsSrc, /Math\.min\(5, all\.length\)/);
    assert.match(jsSrc, /_activityShown/);
    assert.doesNotMatch(jsSrc, /_renderStoryStrip/);
    assert.doesNotMatch(jsSrc, /sig-progress-row/);
    assert.doesNotMatch(jsSrc, /sig-contract-grid/);
    assert.doesNotMatch(jsSrc, /sig-metric-grid/);
    assert.doesNotMatch(jsSrc, /sig-exit-line/);
    assert.doesNotMatch(jsSrc, /sig-outcome/);
    assert.doesNotMatch(jsSrc, /sig-card-actions/);
    assert.doesNotMatch(jsSrc, /sig-action-btn/);
    assert.doesNotMatch(jsSrc, /sig-live-foot/);
    assert.doesNotMatch(jsSrc, /sig-live-qty-box/);
    assert.doesNotMatch(jsSrc, /buildProgressRow/);
    assert.doesNotMatch(jsSrc, /sig-timeline-card/);
    assert.doesNotMatch(jsSrc, /sig-featured-split/);
    assert.doesNotMatch(jsSrc, /sig-timeline-col/);
    assert.doesNotMatch(htmlSrc, /sig-story-strip/);
    assert.doesNotMatch(cssSrc, /sig-progress-row/);
    assert.doesNotMatch(cssSrc, /sig-contract-grid/);
    assert.doesNotMatch(cssSrc, /sig-story-strip/);
    assert.doesNotMatch(cssSrc, /sig-exit-line/);
    assert.doesNotMatch(cssSrc, /sig-outcome/);
    assert.doesNotMatch(cssSrc, /sig-card-actions/);
    assert.doesNotMatch(cssSrc, /sig-action-btn/);
    assert.doesNotMatch(cssSrc, /sig-live-foot/);
    assert.doesNotMatch(cssSrc, /sig-live-qty-box/);
    assert.doesNotMatch(cssSrc, /sig-live-step/);
    assert.doesNotMatch(cssSrc, /\.sig-live-qty \{/);
    assert.doesNotMatch(cssSrc, /sig-timeline-card/);
    assert.doesNotMatch(cssSrc, /sig-featured-split/);
    assert.doesNotMatch(cssSrc, /sig-timeline-col/);
    assert.match(htmlSrc, /href="\/trade-desk.html#history">History/);
    assert.doesNotMatch(htmlSrc, /class="signals-section"|id="sig-activity-list"/);
    assert.match(htmlSrc, /id="dd-alert-list"/);
});

// --- Merged mobile card (Option 2, C1) ---

function dispatchClick(doc, target) {
    const track = doc.getElementById('latest-signals-list');
    const evt = { target, preventDefault() {}, stopPropagation() {} };
    for (const fn of (track._listeners.click || [])) fn(evt);
}

function ruleIn768(rule) {
    const at = cssSrc.indexOf(rule);
    assert.ok(at !== -1, `rule exists: ${rule}`);
    const mediaAt = cssSrc.lastIndexOf('@media', at);
    assert.match(cssSrc.slice(mediaAt, at), /max-width: 768px/, `fires at phone widths only: ${rule}`);
}

test('merged card: every card carries its own header, arrows, and dots', () => {
    const cards = openCtx.track.querySelectorAll('.sig-card');
    assert.equal(cards.length, 9);
    assert.equal(allMatches(openCtx.track.innerHTML, /data-sig-merged-nav="-1"/g).length, 9, 'one prev arrow per card');
    assert.equal(allMatches(openCtx.track.innerHTML, /data-sig-merged-nav="1"/g).length, 9, 'one next arrow per card');
    cards.forEach((card, i) => {
        const html = card.innerHTML;
        assert.match(html, /<div class="sig-merged-head">/, `card ${i} has a merged header`);
        assert.match(html, /<div class="sig-merged-dots">/, `card ${i} has a dots row`);
        assert.match(html, /<div class="sig-merged-foot">/, `card ${i} has a merged footer`);
        const dots = card.querySelectorAll('.sig-merged-dots .sig-carousel-dot');
        assert.equal(dots.length, 9, `card ${i} shows all 9 dots`);
        const active = dots.filter((d) => d.classList.contains('active'));
        assert.equal(active.length, 1, `card ${i} has exactly one active dot`);
        assert.equal(dots.indexOf(active[0]), i, `card ${i} marks its own dot active`);
    });
    // The reference trade: AMZN is 4th in the list, so its card reads 4 of 9.
    const amzn = openCtx.track.querySelector('[data-signal-id="amzn-tp3"]');
    const amznHtml = amzn.innerHTML;
    assert.match(amznHtml, /<span class="sig-merged-ticker">AMZN<\/span>/);
    assert.match(amznHtml, /<span class="sig-detail-dir put">PUT<\/span>/);
    assert.match(amznHtml, /<span class="sig-merged-status">Closed · \d+[smhd] ago<\/span>/);
    assert.match(amznHtml, /<span class="sig-merged-count">4 of 9<\/span>/);
    const aaplHtml = openCtx.track.querySelector('[data-signal-id="aapl-open"]').innerHTML;
    assert.match(aaplHtml, /<span class="sig-merged-status">Open · \d+[smhd] ago<\/span>/);
    assert.match(aaplHtml, /<span class="sig-merged-count">1 of 9<\/span>/);
});

test('merged card: arrows step through the trades, prev wraps around', () => {
    const activeId = () => openCtx.track.querySelector('.sig-card.active').getAttribute('data-signal-id');
    assert.equal(activeId(), 'aapl-open');
    const next = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="1"]');
    dispatchClick(openCtx.doc, next);
    assert.equal(activeId(), 'meta-stop-1');
    const next2 = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="1"]');
    dispatchClick(openCtx.doc, next2);
    assert.equal(activeId(), 'meta-stop-2');
    const prev = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="-1"]');
    dispatchClick(openCtx.doc, prev);
    assert.equal(activeId(), 'meta-stop-1');
    const prev2 = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="-1"]');
    dispatchClick(openCtx.doc, prev2);
    assert.equal(activeId(), 'aapl-open');
    // Prev from the first trade wraps to the last.
    const wrap = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="-1"]');
    dispatchClick(openCtx.doc, wrap);
    assert.equal(activeId(), 'spy-trail');
    // And next from the last wraps back to the first.
    const wrap2 = openCtx.track.querySelector('.sig-card.active [data-sig-merged-nav="1"]');
    dispatchClick(openCtx.doc, wrap2);
    assert.equal(activeId(), 'aapl-open');
});

test('merged card: tapping a dot jumps straight to that trade', () => {
    const activeId = () => openCtx.track.querySelector('.sig-card.active').getAttribute('data-signal-id');
    assert.equal(activeId(), 'aapl-open');
    const amznCard = openCtx.track.querySelector('[data-signal-id="amzn-tp3"]');
    const dot = amznCard.querySelectorAll('.sig-merged-dots .sig-carousel-dot')[3];
    dispatchClick(openCtx.doc, dot);
    assert.equal(activeId(), 'amzn-tp3');
});

test('merged card: order is header, entry, exit, chart, story, stats, progress, footer', () => {
    const html = openCtx.track.querySelector('[data-signal-id="amzn-tp3"]').innerHTML;
    const at = (s) => { const i = html.indexOf(s); assert.ok(i !== -1, `${s} present`); return i; };
    // DOM order (Hamza 2026-11-29): the ticker and the left/right buttons
    // are back at the top of the card. The why story sits inside the
    // detail column directly below the chart (the price row carries the
    // spark), before the stat grid. Phones read the name and controls,
    // then the numbers, the chart, the reason, the stats, and the dots.
    assert.ok(at('sig-price-row') < at('sig-story'), 'story below the chart');
    assert.ok(at('sig-story') < at('sig-stat-grid'), 'story before the strike price');
    assert.ok(at('sig-merged-head') < at('sig-detail-col'), 'header before detail column');
    assert.ok(at('sig-merged-head') < at('sig-merged-foot'), 'header before footer');
    assert.ok(at('sig-entry-price') < at('sig-exit-block'), 'entry before exit');
    assert.ok(at('sig-exit-block') < at('sig-stat-grid'), 'exit before stats');
    assert.ok(at('sig-stat-grid') < at('sig-progress-dots'), 'stats before dots in the DOM');
    assert.ok(at('sig-progress-dots') < at('sig-merged-foot'), 'dots before footer');
    assert.match(html, /<a href="signal-history" class="sig-merged-link">View All Signals &amp; History/);
    // Open card: no exit row, no contracts control.
    const openHtml = openCtx.track.querySelector('[data-signal-id="aapl-open"]').innerHTML;
    assert.doesNotMatch(openHtml, /sig-exit-block/);
    assert.doesNotMatch(openHtml, /data-live-qty/);
});

test('merged footer arrow sits on the text line, never above it', () => {
    const css = cssSrc;
    assert.match(css, /\.sig-merged-link \{\s*display: inline-flex;\s*align-items: center;/);
    assert.match(css, /\.sig-merged-link \.bcs-icon \{\s*width: 16px;\s*height: 16px;\s*\}/);
    assert.match(css, /\.sig-activity-link \.bcs-icon \{\s*width: 16px;\s*height: 16px;\s*\}/);
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.match(html, /<a href="signal-history" class="sig-merged-link">View All Signals &amp; History<img class="bcs-icon" src="\/assets\/icons\/arrow-right\.svg"/);
});

test('mobile progress dots: full-width block, dots never shrink with the detail text', () => {
    assert.match(cssSrc, /\.sig-prog-dot \{[^}]*flex-shrink: 0;/);
    ruleIn768(`.sig-detail-col .sig-progress-dots {
                display: block;
                align-self: stretch;`);
});

test('merged card: exit row takes the outcome color, C1 faintest tint, phones only', () => {
    const winHtml = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.match(winHtml, /sig-exit-block sig-exit-win/);
    assert.doesNotMatch(winHtml, /sig-exit-loss/);
    const lossCard = openCtx.track.querySelector('[data-signal-id="meta-stop-1"]');
    const lossHtml = lossCard.innerHTML;
    assert.match(lossHtml, /sig-exit-block sig-exit-loss/);
    assert.doesNotMatch(lossHtml, /sig-exit-win/);
    ruleIn768('.sig-exit-block.sig-exit-win { background: rgba(74,222,128,0.04); }');
    ruleIn768('.sig-exit-block.sig-exit-loss { background: rgba(248,113,113,0.04); }');
    ruleIn768('.sig-exit-block.sig-exit-win .sig-entry-price,');
    assert.match(cssSrc, /\.sig-exit-block\.sig-exit-win \.sig-entry-price,\s*\n\s*\.sig-exit-block\.sig-exit-win \.sig-entry-label \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-exit-block\.sig-exit-loss \.sig-entry-price,\s*\n\s*\.sig-exit-block\.sig-exit-loss \.sig-entry-label \{ color: #f87171; \}/);
    // The entry price itself stays white: no color rule on the plain entry block.
    assert.doesNotMatch(cssSrc, /\.sig-entry-block \{[^}]*color: #4ade80/s);
    assert.doesNotMatch(cssSrc, /\.sig-entry-block \{[^}]*color: #f87171/s);
    // The tail stays off the exit line; the story still carries the percent.
    assert.doesNotMatch(winHtml, /open 23 hours/);
    assert.match(winHtml, /<span class="sig-story-pct pos">\+5\.31%<\/span>/);
});

test('merged card: activity panel is gone on phones, desktop list untouched', () => {
    // Phones: the whole panel hides; the merged header replaces it.
    // (Exact text, so the base .sig-activity-panel rule cannot match.)
    const panelAt = cssSrc.indexOf('.sig-activity-panel {\n                display: none;');
    assert.ok(panelAt !== -1, 'panel hides at phone widths');
    const mediaAt = cssSrc.lastIndexOf('@media', panelAt);
    assert.match(cssSrc.slice(mediaAt, panelAt), /max-width: 768px/);
    // Desktop: the panel is still a flex column with the 5-row list.
    assert.match(cssSrc, /\.sig-activity-panel \{[^}]*display: flex;[^}]*flex-direction: column;/s);
    assert.equal(openCtx.list.querySelectorAll('.sig-activity-row').length, 5);
    // The merged header, dots, and footer hide on desktop and show on phones.
    assert.match(cssSrc, /\.sig-merged-head,\s*\.sig-merged-dots,\s*\.sig-merged-foot \{ display: none; \}/);
    ruleIn768('.sig-merged-head {\n                display: flex;');
    ruleIn768('.sig-merged-dots {\n                display: flex;');
    ruleIn768('.sig-merged-foot {\n                display: flex;');
    // The duplicated detail title hides on phones; the contracts count stays.
    ruleIn768('.sig-detail-col .sig-detail-title {');
    assert.match(cssSrc, /\.sig-detail-col \.sig-detail-title \{\s*display: none;\s*\}/);
});

test('merged card: a line sits above the ticker, and the dots are centered between the two lines', () => {
    // The head carries a top border (a line above the ticker) that separates
    // it from the TP result text, matching its bottom border below.
    assert.match(cssSrc, /\.sig-merged-head \{[^}]*border-top: 1px solid rgba\(255,255,255,0\.09\);[^}]*border-bottom: 1px solid rgba\(255,255,255,0\.09\);/s);
    ruleIn768('.sig-merged-head {\n                display: flex;');
    // The dots are vertically centered between the head line above and the
    // foot line below: 1rem of padding above matches the foot's 1rem
    // margin below, so the gap is equal on both sides.
    assert.match(cssSrc, /\.sig-merged-dots \{[^}]*padding: 1rem 0 0;/s);
    assert.match(cssSrc, /\.sig-merged-foot \{[^}]*margin-top: 1rem;/s);
});

test('signal cards fade between trades instead of cutting', () => {
    // (2026-11-29) Hamza: clicking through the trades should feel smooth,
    // not an instant cut, and not a quick glitchy flick. Two slide versions
    // failed, so this is a pure 0.6s dissolve: no slide, no scale, one
    // card dissolves into the next. Visibility flips only after the
    // fade-out, and the list height follows the tallest card instead of
    // snapping.
    var EASE = 'cubic-bezier\\(0\\.22, 1, 0\\.36, 1\\)';
    assert.match(cssSrc, new RegExp('\\.sig-card \\{[^}]*transition: opacity 0\\.6s ' + EASE + ', visibility 0s linear 0\\.6s', 's'));
    assert.match(cssSrc, new RegExp('\\.sig-card\\.active \\{[^}]*transition: opacity 0\\.6s ' + EASE + ', visibility 0s linear 0s', 's'));
    assert.match(cssSrc, new RegExp('#latest-signals-list \\{[^}]*transition: height 0\\.6s ' + EASE + ';', 's'));
    // No slide and no scale: every card state sits in place.
    assert.doesNotMatch(cssSrc, /\.sig-card \{[^}]*translateY/s);
    assert.doesNotMatch(cssSrc, /\.sig-card \{[^}]*scale\(/s);
    assert.doesNotMatch(cssSrc, /\.sig-card \{[^}]*transition: none;/s);
    // Reduced motion keeps the old instant switch.
    assert.match(cssSrc, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.sig-card,[^}]*transition: none;/s);
});

test('signal list keeps one height: the tallest card, never the active one', () => {
    // (2026-12-01) Hamza: the left side resized on every signal click,
    // which reads as a shuffle. The list is sized to the tallest card in
    // the feed and every card is stretched to that height, so switching
    // signals moves nothing below the list. The 0.6s height transition
    // stays for the real changes (resize, feed refresh, story expand).
    // The sync function itself: measure every card, size to the tallest.
    const syncFn = jsSrc.match(/function _syncCommandFeaturedHeight\(\) \{[\s\S]*?\n    \}\n/);
    assert.ok(syncFn, 'sync function present');
    assert.match(syncFn[0], /querySelectorAll\('\.sig-card'\)/, 'sync measures every card in the list');
    assert.doesNotMatch(syncFn[0], /querySelector\('\.sig-card\.active'\)/, 'sync no longer sizes to the active card');
    assert.match(syncFn[0], /var tallest = 0;[\s\S]*?card\.offsetHeight \|\| card\.scrollHeight/, 'sync takes the tallest rendered height (offsetHeight includes the card border; scrollHeight reads 2px short)');
    assert.match(syncFn[0], /container\.style\.height = tallest \+ 'px';/, 'list height is the tallest card');
    assert.match(syncFn[0], /card\.style\.minHeight = tallest \+ 'px';/, 'every card is stretched to the tallest height');
    // Re-measured when a card's height can change: resize, quote ticks,
    // and story expand/collapse.
    assert.match(jsSrc, /window\.addEventListener\('resize', function \(\) \{[\s\S]*?_syncCommandFeaturedHeight\(\);[\s\S]*?_scheduleAutofit\(\);/, 'resize re-syncs the list height');
    assert.match(jsSrc, /document\.addEventListener\('bcs:quotes', _syncCommandFeaturedHeight\);/, 'quote ticks re-sync the list height');
    assert.match(jsSrc, /storyBtn\.textContent = expanded \? 'Show less' : 'Read more';[\s\S]*?_syncCommandFeaturedHeight\(\);/, 'story expand re-syncs the list height');
});

test('progress label is gone, the dots stand on their own', () => {
    // (2026-11-29) Hamza: remove the "Progress" text above the dots.
    for (const ctx of [openCtx, closedCtx]) {
        const html = ctx.track.querySelector('.sig-card.active').innerHTML;
        assert.doesNotMatch(html, /sig-timeline-label/);
        assert.doesNotMatch(html, />Progress</);
        assert.match(html, /sig-progress-dotrow/);
    }
});

test('no progress detail: no date or pricing below the dots', () => {
    // (2026-11-29) Hamza: remove the date and the pricing below the
    // dots. The dots are the only progress view; nothing renders
    // underneath them, and the CSS for the detail is gone too.
    assert.doesNotMatch(cssSrc, /\.sig-progress-detail \{/);
    assert.doesNotMatch(cssSrc, /\.sig-prog-detail-grid \{/);
    assert.doesNotMatch(cssSrc, /\.sig-prog-detail-price \{/);
    assert.doesNotMatch(cssSrc, /\.sig-prog-detail-date \{/);
    assert.doesNotMatch(cssSrc, /\.sig-prog-pct \{/);
    assert.doesNotMatch(cssSrc, /\.sig-prog-detail-row \{/);
});

test('close description is limited to two lines, Read more reveals the rest', () => {
    // (2026-11-29) Hamza: the close description shows at most two
    // lines on the card. The clamp only applies where a Read more
    // button exists, so a two-sentence story with no button is never
    // cut. Expanding unclamps the short text.
    assert.match(cssSrc, /\.sig-story-has-more \.sig-story-text \{[^}]*-webkit-line-clamp: 2;[^}]*\}/s);
    assert.match(cssSrc, /\.sig-story-expanded \.sig-story-text \{[^}]*-webkit-line-clamp: unset;[^}]*\}/s);
});

test('spark percent reads on the right', () => {
    // (2026-11-29) Hamza: the outcome percent under the exit price sits on
    // the left; move it to the right so it lines up with the exit price.
    assert.match(cssSrc, /\.sig-spark-pct \{[^}]*text-align: right;/s);
});

// --- Progress dots 3A + CURRENT row (contracts control removed 2026-11-30) ---

test('no contracts control: neither card carries a qty input', () => {
    for (const ctx of [openCtx, closedCtx]) {
        const html = ctx.track.querySelector('.sig-card.active').innerHTML;
        assert.doesNotMatch(html, /sig-qty-row/);
        assert.doesNotMatch(html, /sig-qty-head/);
        assert.doesNotMatch(html, /data-live-qty/);
        assert.doesNotMatch(html, /data-live-step/);
        assert.doesNotMatch(html, /sig-live-qty-input/);
    }
    // No quantity machinery left in the sources either: the Open P&L
    // total is per contract now (Hamza 2026-11-30).
    assert.doesNotMatch(jsSrc, /_getQty|_setQty|QTY_KEY|data-live-qty|data-live-step|bcs_live_contract_qty/);
    assert.ok(!jsSrc.includes('perContract * qty'), 'qty multiplier still in the total paint');
    assert.doesNotMatch(cssSrc, /sig-qty-row|sig-qty-head|sig-live-qty-input|sig-qty-step|sig-qty-row-label|sig-live-qty-unit/);
    // The CURRENT row is untouched by this removal: it still shows at
    // every width, stacked under the entry price.
    assert.ok(!cssSrc.includes('.sig-current-block { display: none; }'), 'current row back in the hide group');
});

test('no contracts control: the open card carries no qty input to sync', () => {
    const card = openCtx.track.querySelector('[data-signal-id="aapl-open"]');
    assert.equal(card.querySelectorAll('[data-live-qty]').length, 0);
    assert.equal(card.querySelectorAll('[data-live-step]').length, 0);
    assert.equal(card.querySelector('.sig-qty-row'), null);
    assert.equal(card.querySelector('.sig-qty-head'), null);
});

test('progress dots 3A: closed AMZN shows three green, one hollow red, TP3 detail', () => {
    const card = closedCtx.track.querySelector('.sig-card.active');
    const dots = card.querySelectorAll('[data-prog-dot]');
    assert.equal(dots.length, 4);
    assert.deepEqual(dots.map((d) => d.getAttribute('data-prog-dot')), ['TP1', 'TP2', 'TP3', 'STOP']);
    for (let i = 0; i < 3; i++) assert.ok(dots[i].classList.contains('done'), `TP${i + 1} filled green`);
    assert.ok(!dots[3].classList.contains('done'), 'stop never fired, stays hollow');
    assert.ok(dots[3].classList.contains('sig-prog-stop'), 'stop dot is the red one');
    assert.ok(dots[2].classList.contains('selected'), 'TP3 selected by default, the latest reached step');
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
});

test('progress dots 3A: open AAPL shows all hollow, TP1 selected by default', () => {
    const card = openCtx.track.querySelector('[data-signal-id="aapl-open"]');
    const dots = card.querySelectorAll('[data-prog-dot]');
    assert.equal(dots.length, 4);
    for (const d of dots) assert.ok(!d.classList.contains('done'), 'nothing hit yet');
    assert.ok(dots[3].classList.contains('sig-prog-stop'));
    assert.ok(dots[0].classList.contains('selected'));
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
});

test('progress dots 3A: stopped META fills the red stop; tapping a dot moves the ring', () => {
    const card = openCtx.track.querySelector('[data-signal-id="meta-stop-1"]');
    const dots = card.querySelectorAll('[data-prog-dot]');
    for (let i = 0; i < 3; i++) assert.ok(!dots[i].classList.contains('done'));
    assert.ok(dots[3].classList.contains('done') && dots[3].classList.contains('sig-prog-stop'), 'stop filled red');
    assert.ok(dots[3].classList.contains('selected'), 'stop selected by default, the latest reached step');
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
    dispatchClick(openCtx.doc, dots[0]);
    assert.ok(dots[0].classList.contains('selected'));
    assert.ok(!dots[3].classList.contains('selected'));
    assert.equal(card.querySelector('[data-prog-detail-line]'), null, 'still no detail line after tapping');
});

test('progress dots 3A: CALL percent is price minus entry, in the dot aria-label', () => {
    const card = openCtx.track.querySelector('[data-signal-id="tsla-force"]');
    const dots = card.querySelectorAll('[data-prog-dot]');
    assert.ok(dots[0].classList.contains('done'), 'TP1 hit');
    assert.ok(dots[0].classList.contains('selected'), 'TP1 is the latest reached step');
    assert.match(dots[0].getAttribute('aria-label'), /TP1 \$396\.04 Nov 12, 03:20 PM \+0\.90%/);
});

test('progress dots 3A: timeline cards are gone, dots show on desktop and phones', () => {
    for (const card of openCtx.track.querySelectorAll('.sig-card')) {
        assert.doesNotMatch(card.innerHTML, /sig-timeline-card/);
        assert.ok(card.querySelector('.sig-progress-dots'), 'dots present in the DOM');
        assert.equal(card.querySelectorAll('[data-prog-dot]').length, 4);
    }
    // No timeline hide rule left on phones: the cards are gone, not hidden.
    assert.doesNotMatch(cssSrc, /\.sig-timeline \{ display: none; \}/);
    // The dots show on phones (below the stats) and on desktop (top-right
    // next to the prices): they are out of the phone-only hide group.
    // Exact rule text, so the base desktop rule cannot match first.
    ruleIn768('.sig-detail-col .sig-progress-dots {\n                display: block;\n                align-self: stretch;\n                border-left: 0;\n                padding-left: 0;');
    assert.doesNotMatch(cssSrc, /\.sig-qty-row,\s*\.sig-progress-dots,\s*\.sig-current-block \{ display: none; \}/);
    assert.match(cssSrc, /\.sig-prog-dot\.done \.sig-prog-mark \{ background: #4ade80; border-color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-prog-dot\.sig-prog-stop\.done \.sig-prog-mark \{ background: #f87171; border-color: #f87171; \}/);
});

test('progress dots: planned play levels show above the dots on an open trade', async () => {
    // Hamza 2026-12-02: the TP1/TP2/TP3/stop prices hover above their
    // circles so the levels read without opening Telegram. The planned
    // levels come from play_tp1/play_tp2/play_tp3/play_stop, the engine
    // snapshot at signal time; they show even before anything hits.
    const planned = [{ id: 'msft-plan', stock: 'MSFT', timestamp: '2026-12-02T15:30:00.000000+00:00', price: 469.23, status: 'Open', exit_reason: null, exit_price: null, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, play_tp1: 472.10, play_tp2: 474.50, play_tp3: 478.00, play_stop: 466.50, vwap: 468.00, mfi: 55, closed_at: null, signal_title: 'Call Momentum', context_json: null, contract: { type: 'Call', strike: 470.0, premium: 5.00, expiration: '2026-12-04', volume: 100 } }];
    const ctx = await renderWith(planned);
    const card = ctx.track.querySelector('[data-signal-id="msft-plan"]');
    const prices = card.querySelectorAll('.sig-prog-price');
    assert.equal(prices.length, 4);
    // The stub never populates textContent from parsed HTML; read the
    // price from innerHTML, which carries the parsed source slice.
    assert.deepEqual(prices.map((p) => p.innerHTML), ['$472.10', '$474.50', '$478.00', '$466.50']);
    // The price sits above the circle in the DOM: price, then mark, then label.
    const dots = card.querySelectorAll('[data-prog-dot]');
    for (const d of dots) {
        const html = d.innerHTML;
        assert.ok(html.indexOf('sig-prog-price') < html.indexOf('sig-prog-mark'), 'price above the mark');
        assert.ok(html.indexOf('sig-prog-mark') < html.indexOf('sig-prog-label'), 'mark above the label');
    }
    // The planned level wins over a stamped touch price when both exist.
    assert.match(cssSrc, /\.sig-prog-price \{[^}]*font-size: 0\.72rem;[^}]*font-weight: 600;[^}]*white-space: nowrap;/);
});

test('progress dots: the price above a dot is always the planned level, hit or not', async () => {
    // Hamza 2026-12-03: the dots show the level the trade is SUPPOSED to
    // hit, always. The dot itself turns green to show the hit; the price
    // above it never flips to the actual. TP1 hit at $471.85 against a
    // $472.10 plan, so TP1 still reads the $472.10 plan.
    const flipped = [{ id: 'msft-flip', stock: 'MSFT', timestamp: '2026-12-02T15:30:00.000000+00:00', price: 469.23, status: 'Open', exit_reason: null, exit_price: null, tp1_at: '2026-12-02T16:00:00.000000+00:00', tp1_price: 471.85, tp2_at: null, tp2_price: null, play_tp1: 472.10, play_tp2: 474.50, play_tp3: 478.00, play_stop: 466.50, vwap: 468.00, mfi: 55, closed_at: null, signal_title: 'Call Momentum', context_json: null, contract: { type: 'Call', strike: 470.0, premium: 5.00, expiration: '2026-12-04', volume: 100 } }];
    const ctx = await renderWith(flipped);
    const card = ctx.track.querySelector('[data-signal-id="msft-flip"]');
    const prices = card.querySelectorAll('.sig-prog-price');
    assert.equal(prices.length, 4);
    assert.deepEqual(prices.map((p) => p.innerHTML), ['$472.10', '$474.50', '$478.00', '$466.50']);
    const dots = card.querySelectorAll('[data-prog-dot]');
    assert.ok(dots[0].classList.contains('done'), 'TP1 filled green');
    assert.ok(!dots[1].classList.contains('done'), 'TP2 still pending');
});

test('progress dots: no play snapshot means dashes, hit or not', () => {
    // Closed AMZN TP3, no play snapshot (the engine never sent one): the
    // level is unknown, so all four dots read a dash, never a stamped
    // price and never an invented level. The dots themselves still show
    // which levels hit.
    const closedCard = closedCtx.track.querySelector('.sig-card.active');
    const closedPrices = closedCard.querySelectorAll('.sig-prog-price');
    assert.equal(closedPrices.length, 4);
    assert.deepEqual(closedPrices.map((p) => p.innerHTML), ['—', '—', '—', '—']);
    // Open AAPL, nothing hit and no play snapshot: all four are dashes,
    // never an invented level.
    const openCard = openCtx.track.querySelector('[data-signal-id="aapl-open"]');
    const openPrices = openCard.querySelectorAll('.sig-prog-price');
    assert.equal(openPrices.length, 4);
    assert.deepEqual(openPrices.map((p) => p.innerHTML), ['—', '—', '—', '—']);
});

test('CURRENT row: open card shows CURRENT, closed shows EXITED', () => {
    const openHtml = openCtx.track.querySelector('[data-signal-id="aapl-open"]').innerHTML;
    assert.match(openHtml, /<div class="sig-entry-block sig-current-block" data-current-for="aapl-open">/);
    assert.match(openHtml, /<span class="sig-entry-label">Current stock price<\/span>/);
    assert.match(openHtml, /<div class="sig-entry-price" data-current-price>—<\/div>/);
    // In the exit row's slot: after entry, before stats.
    assert.ok(openHtml.indexOf('sig-current-block') > openHtml.indexOf('sig-entry-price'));
    assert.ok(openHtml.indexOf('sig-current-block') < openHtml.indexOf('sig-stat-grid'));
    assert.doesNotMatch(openHtml, /sig-exit-block/);
    const closedHtml = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.doesNotMatch(closedHtml, /sig-current-block/);
    assert.match(closedHtml, /sig-exit-block sig-exit-win/);
    // The row shows at every width now (Hamza 2026-11-30): no hide rule
    // anywhere, and the win/loss tint lives at base, not in the 768 block.
    assert.doesNotMatch(cssSrc, /\.sig-current-block \{ display: none; \}/);
    assert.match(cssSrc, /\.sig-current-block\.sig-current-win \{ background: rgba\(74,222,128,0\.04\); \}/);
    assert.match(cssSrc, /\.sig-current-block\.sig-current-loss \{ background: rgba\(248,113,113,0\.04\); \}/);
    assert.match(cssSrc, /\.sig-current-block\.sig-current-win \.sig-entry-price,\s*\n\s*\.sig-current-block\.sig-current-win \.sig-entry-label \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-current-block\.sig-current-loss \.sig-entry-price,\s*\n\s*\.sig-current-block\.sig-current-loss \.sig-entry-label \{ color: #f87171; \}/);
});

test('CURRENT row: paints from the quote tick, green above entry for a CALL', () => {
    const card = openCtx.track.querySelector('[data-signal-id="aapl-open"]');
    const row = card.querySelector('[data-current-for="aapl-open"]');
    const priceEl = row.querySelector('[data-current-price]');
    assert.equal(priceEl.innerHTML, '—', 'no quote yet');
    openCtx.sandbox.window.bcsLiveQuotes = { AAPL: 355.58 };
    dispatchDocumentEvent(openCtx.doc, 'bcs:quotes');
    assert.equal(priceEl.textContent, '$355.58');
    assert.ok(row.classList.contains('sig-current-win'), 'CALL above entry is in the money');
    assert.ok(!row.classList.contains('sig-current-loss'));
    openCtx.sandbox.window.bcsLiveQuotes = { AAPL: 350.0 };
    dispatchDocumentEvent(openCtx.doc, 'bcs:quotes');
    assert.equal(priceEl.textContent, '$350.00');
    assert.ok(row.classList.contains('sig-current-loss'), 'CALL below entry is out of the money');
    assert.ok(!row.classList.contains('sig-current-win'));
    openCtx.sandbox.window.bcsLiveQuotes = {};
    dispatchDocumentEvent(openCtx.doc, 'bcs:quotes');
    assert.equal(priceEl.textContent, '—', 'quote gone, back to a dash');
    assert.ok(!row.classList.contains('sig-current-win'));
    assert.ok(!row.classList.contains('sig-current-loss'));
});

test('CURRENT row: green below entry for a PUT, red above', async () => {
    const putOpen = [{ id: 'put-open', stock: 'AMZN', timestamp: '2026-11-25T15:30:25.456699+00:00', price: 255.49, status: 'Open', exit_reason: null, exit_price: null, tp1_at: null, tp1_price: 251.09, tp2_at: null, tp2_price: null, vwap: 257.53, mfi: 51.2, closed_at: null, signal_title: 'Put Momentum', context_json: null, contract: { type: 'Put', strike: 257.5, premium: 5.5, expiration: '2026-11-27', volume: 616 } }];
    const ctx = await renderWith(putOpen);
    const row = ctx.track.querySelector('[data-current-for="put-open"]');
    const priceEl = row.querySelector('[data-current-price]');
    ctx.sandbox.window.bcsLiveQuotes = { AMZN: 250.0 };
    dispatchDocumentEvent(ctx.doc, 'bcs:quotes');
    assert.equal(priceEl.textContent, '$250.00');
    assert.ok(row.classList.contains('sig-current-win'), 'PUT below entry is in the money');
    ctx.sandbox.window.bcsLiveQuotes = { AMZN: 260.0 };
    dispatchDocumentEvent(ctx.doc, 'bcs:quotes');
    assert.equal(priceEl.textContent, '$260.00');
    assert.ok(row.classList.contains('sig-current-loss'), 'PUT above entry is out of the money');
});

// --- Trend spark (Example 3, Minimal) ---

const T = (s) => Date.parse(s);
// 1m bars [ts_ms, open, high, low, close, volume] around the AMZN TP3
// window (entry Nov 24 15:30 UTC, close Nov 25 14:40 UTC), with one bar
// before entry and one after close to prove the window filter.
const AMZN_BARS = [
    [T('2026-11-24T15:29:00.000Z'), 253.60, 253.70, 253.50, 253.55, 900],
    [T('2026-11-24T15:31:00.000Z'), 253.40, 253.50, 253.30, 253.44, 1000],
    [T('2026-11-24T16:40:00.000Z'), 251.20, 251.30, 251.00, 251.09, 2000],
    [T('2026-11-25T09:30:00.000Z'), 245.00, 245.20, 244.80, 244.90, 3000],
    [T('2026-11-25T14:39:00.000Z'), 240.10, 240.20, 239.90, 240.00, 4000],
    [T('2026-11-25T14:41:00.000Z'), 239.90, 240.00, 239.80, 239.95, 500],
];
// 1m bars around the AAPL open window (entry Nov 25 19:40 UTC).
const AAPL_BARS = [
    [T('2026-11-25T19:41:00.000Z'), 355.55, 355.65, 355.50, 355.60, 1000],
    [T('2026-11-26T15:00:00.000Z'), 354.10, 354.20, 353.90, 354.00, 2000],
    [T('2026-11-27T13:59:00.000Z'), 356.00, 356.20, 355.90, 356.10, 3000],
];
// The live AAPL close (entry Nov 25 19:40 UTC, exit Nov 27 14:40 UTC):
// Nov 26 was Thanksgiving, zero bars, so the path must break there.
const AAPL_CLOSED = { ...SIGNALS[0], id: 'aapl-closed', status: 'Closed', closed_at: '2026-11-27T14:40:00.000Z', exit_price: 356.20001220703125 };
const AAPL_CLOSED_BARS = [
    [T('2026-11-25T19:41:00.000Z'), 355.55, 355.65, 355.50, 355.60, 1000],
    [T('2026-11-25T20:59:00.000Z'), 355.85, 355.95, 355.80, 355.90, 2000],
    [T('2026-11-27T13:31:00.000Z'), 356.00, 356.10, 355.90, 356.00, 3000],
    [T('2026-11-27T14:39:00.000Z'), 356.05, 356.20, 356.00, 356.10, 4000],
];

test('spark: every card carries an empty spark container beside the prices', () => {
    const boxes = openCtx.track.querySelectorAll('[data-spark-for]');
    assert.equal(boxes.length, 9, 'one container per card');
    for (const ctx of [openCtx, closedCtx]) {
        ctx.track.querySelectorAll('.sig-card').forEach((card) => {
            const html = card.innerHTML;
            assert.ok(html.includes('sig-price-row'), 'prices sit in a row with the spark');
            assert.ok(html.indexOf('sig-price-row') < html.indexOf('sig-stat-grid'), 'row is before the stats');
            const boxAt = html.indexOf('data-spark-for');
            assert.ok(boxAt > html.indexOf('sig-entry-price'), 'spark is beside the entry price');
            assert.ok(boxAt < html.indexOf('sig-stat-grid'), 'spark is before the stat grid');
        });
    }
    // The stub feed carries no bars, so the active card degrades honestly:
    // empty container, marked unavailable, card reads as before.
    const activeBox = openCtx.track.querySelector('.sig-card.active [data-spark-for]');
    assert.equal(activeBox.innerHTML, '');
    assert.equal(activeBox.getAttribute('data-spark-state'), 'unavailable');
});

test('spark: window and ET dates derive from the signal', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const amzn = SIGNALS[3];
    const win = Spark.window(amzn);
    assert.equal(win.fromMs, T('2026-11-24T15:30:25.456699+00:00'));
    assert.equal(win.toMs, T('2026-11-25T14:40:26.749945+00:00'));
    assert.equal(win.closed, true);
    // Dates come back from the vm realm, so compare as a joined string,
    // not deepStrictEqual (cross-realm prototypes never match).
    assert.equal(Spark.dates(win.fromMs, win.toMs).join(','), '2026-11-24,2026-11-25');
    const openWin = Spark.window(SIGNALS[0], T('2026-11-27T14:00:00.000Z'));
    assert.equal(openWin.closed, false);
    assert.equal(openWin.fromMs, T('2026-11-25T19:40:24.488681+00:00'));
    assert.equal(openWin.toMs, T('2026-11-27T14:00:00.000Z'));
    assert.equal(Spark.dates(openWin.fromMs, openWin.toMs).join(','), '2026-11-25,2026-11-26,2026-11-27');
    assert.equal(Spark.window({ ...amzn, timestamp: 'not a date' }), null, 'unparseable entry');
    assert.equal(Spark.window({ ...amzn, closed_at: '2026-11-24T15:00:00.000Z' }), null, 'close before entry');
    assert.equal(Spark.window({ ...amzn, timestamp: '2026-09-01T15:30:00.000Z', closed_at: '2026-11-25T14:40:00.000Z' }), null, 'over the 45-day cap');
});

test('spark: points filter to the window and anchor on entry and exit', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(SIGNALS[3]);
    const pts = Spark.points(AMZN_BARS, win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price);
    assert.equal(pts.length, 6, '4 bars in window plus entry and exit anchors');
    // Point objects come back from the vm realm, so assert fields, not
    // deepStrictEqual (cross-realm prototypes never match).
    assert.equal(pts[0].t, win.fromMs);
    assert.equal(pts[0].c, SIGNALS[3].price);
    assert.equal(pts[pts.length - 1].t, win.toMs);
    assert.equal(pts[pts.length - 1].c, SIGNALS[3].exit_price);
    assert.ok(pts.every((p, i) => i === 0 || p.t >= pts[i - 1].t), 'sorted by time');
    const many = [];
    for (let i = 0; i < 200; i++) many.push([win.fromMs + i * 60000, 250, 251, 249, 250 + (i % 5), 100]);
    const down = Spark.points(many, win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price);
    assert.equal(down.length, 64, 'downsampled to the cap');
    assert.equal(down[0].t, win.fromMs);
    assert.equal(down[0].c, SIGNALS[3].price);
    assert.equal(down[down.length - 1].t, win.toMs);
    assert.equal(down[down.length - 1].c, SIGNALS[3].exit_price);
});

test('spark: svg is a minimal line with area fill and two dots, green win red loss', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(SIGNALS[3]);
    const pts = Spark.points(AMZN_BARS, win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price);
    const svg = Spark.svg(pts, 'pos');
    assert.match(svg, /<svg class="sig-spark-svg" viewBox="0 0 260 48"/);
    assert.match(svg, /<polygon points="[^"]+" fill="#4ade80" fill-opacity="0\.12"\/>/);
    assert.match(svg, /<polyline points="[^"]+" fill="none" stroke="#4ade80" stroke-width="2"/);
    assert.equal(allMatches(svg, /<circle /g).length, 2, 'entry dot and end dot');
    assert.match(svg, /<circle[^>]+stroke="#e8e8e8"/, 'entry dot has the white ring');
    assert.doesNotMatch(svg, /NaN|Infinity/, 'finite coordinates');
    const loss = Spark.svg(pts, 'neg');
    assert.match(loss, /stroke="#f87171"/);
    assert.match(loss, /fill="#f87171" fill-opacity="0\.12"/);
    const flat = Spark.svg([{ t: 1, c: 100 }, { t: 2, c: 100 }, { t: 3, c: 100 }], 'pos');
    assert.doesNotMatch(flat, /NaN|Infinity/, 'flat range does not divide by zero');
});

test('spark: shallow aspect keeps the chart inside the price band at the widest card', () => {
    // The chart stretches to fill the price row, so its aspect sets its
    // rendered height at any card width. At the old 260x96 the SVG ran
    // 241px tall against a 128px price column on a wide desktop and
    // dangled far below the dots block. The price column is two 58px
    // entry blocks plus a 12px gap (128px); the spark block is the
    // 18px percent line plus a 4px gap plus the SVG. At the widest the
    // spark ever gets, 652px under the 1760px container cap, the SVG
    // must stay short enough that the whole block fits that band.
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(SIGNALS[3]);
    const pts = Spark.points(AMZN_BARS, win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price);
    const svg = Spark.svg(pts, 'pos');
    const box = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    assert.ok(box, 'viewBox present');
    const w = Number(box[1]), h = Number(box[2]);
    const svgH = Math.round(652 * h / w);
    assert.ok(svgH <= 120, 'worst-case SVG height stays inside the band, got ' + svgH + 'px');
    assert.ok(18 + 4 + svgH <= 128 + 15, 'percent + chart fits the 128px price column');
});

test('spark: render shows the signed story percent, green for the AMZN win', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const amzn = SIGNALS[3];
    const box = closedCtx.track.querySelector('[data-spark-for="amzn-tp3"]');
    assert.equal(Spark.render(box, amzn, AMZN_BARS, Spark.window(amzn)), true);
    assert.equal(box.getAttribute('data-spark-state'), 'ready');
    assert.match(box.innerHTML, /<div class="sig-spark-pct pos">\+5\.31%<\/div>/, 'PUT win reuses the story percent');
    assert.match(box.innerHTML, /<svg class="sig-spark-svg"/);
    const meta = SIGNALS[1];
    const metaBox = openCtx.track.querySelector('[data-spark-for="meta-stop-1"]');
    // Bars inside the META stop window (entry Nov 25 15:30 UTC, close 16:40 UTC).
    const metaBars = [
        [T('2026-11-25T15:31:00.000Z'), 574.50, 574.60, 574.30, 574.40, 1000],
        [T('2026-11-25T16:39:00.000Z'), 579.50, 579.70, 579.40, 579.60, 2000],
    ];
    assert.equal(Spark.render(metaBox, meta, metaBars, Spark.window(meta)), true);
    assert.match(metaBox.innerHTML, /<div class="sig-spark-pct neg">-0\.94%<\/div>/, 'PUT stop is a red loss');
});

test('spark: no bars means no spark, never a straight-line path', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(SIGNALS[3]);
    assert.equal(Spark.points([], win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price), null, 'empty bars');
    assert.equal(Spark.points([AMZN_BARS[0], AMZN_BARS[5]], win.fromMs, win.toMs, SIGNALS[3].price, SIGNALS[3].exit_price), null, 'bars all outside the window');
    const box = closedCtx.track.querySelector('[data-spark-for="amzn-tp3"]');
    assert.equal(Spark.render(box, SIGNALS[3], [], win), false);
    assert.equal(box.getAttribute('data-spark-state'), 'unavailable');
    assert.equal(box.innerHTML, '', 'container stays empty');
});

test('spark: open tail repaints on the quote tick, percent follows the spot', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const box = openCtx.track.querySelector('[data-spark-for="aapl-open"]');
    const win = Spark.window(SIGNALS[0], T('2026-11-27T14:00:00.000Z'));
    assert.equal(Spark.render(box, SIGNALS[0], AAPL_BARS, win), true);
    assert.match(box.innerHTML, /<div class="sig-spark-pct pos">\+0\.17%<\/div>/, 'no quote yet, ends at the last bar close');
    openCtx.sandbox.window.bcsLiveQuotes = { AAPL: 360.0 };
    dispatchDocumentEvent(openCtx.doc, 'bcs:quotes');
    assert.match(box.innerHTML, /<div class="sig-spark-pct pos">\+1\.26%<\/div>/, 'CALL above entry is winning');
    openCtx.sandbox.window.bcsLiveQuotes = { AAPL: 350.0 };
    dispatchDocumentEvent(openCtx.doc, 'bcs:quotes');
    assert.match(box.innerHTML, /<div class="sig-spark-pct neg">-1\.55%<\/div>/, 'CALL below entry is losing');
});

test('spark: open path ends at the last traded bar, no flat line past the close', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    // The real META open trade, Nov 30 2026: entered 10:20 ET at $627.40,
    // session bars to the 16:00 close. Hamza's screenshot showed the line
    // dragging flat from the close to 21:08, because the window ran to now.
    const metaOpen = { id: 'meta-open', stock: 'META', timestamp: '2026-11-30T15:20:27.959435+00:00', price: 627.4000244140625, status: 'Open', exit_reason: null, exit_price: null, tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null, vwap: 631.47, mfi: 59.0, closed_at: null, signal_title: 'Call Reversal', context_json: null, contract: { type: 'Call', strike: 625.0, premium: 15.55, expiration: '2026-12-04', volume: 155 } };
    const META_BARS = [
        [T('2026-11-30T15:30:00.000Z'), 630.90, 631.00, 626.47, 629.16, 805069],
        [T('2026-11-30T17:00:00.000Z'), 629.00, 629.50, 627.00, 628.37, 120000],
        [T('2026-11-30T18:30:00.000Z'), 633.00, 634.20, 632.50, 634.17, 150000],
        [T('2026-11-30T20:00:00.000Z'), 632.50, 633.00, 632.00, 632.81, 110000],
        [T('2026-11-30T21:00:00.000Z'), 633.47, 633.47, 633.47, 633.47, 0],
    ];
    const winNight = Spark.window(metaOpen, T('2026-12-01T02:08:00.000Z'));
    assert.equal(winNight.closed, false);
    const boxNight = new El('div');
    assert.equal(Spark.render(boxNight, metaOpen, META_BARS, winNight), true);
    assert.equal(boxNight.getAttribute('data-spark-state'), 'ready');
    // The same trade rendered at the close must be identical: the night
    // render ends at the last bar, it does not drag to now.
    const winClose = Spark.window(metaOpen, T('2026-11-30T21:00:00.000Z'));
    const boxClose = new El('div');
    assert.equal(Spark.render(boxClose, metaOpen, META_BARS, winClose), true);
    assert.equal(boxNight.innerHTML, boxClose.innerHTML, 'after-close render equals at-close render');
    assert.match(boxNight.innerHTML, /<div class="sig-spark-pct pos">\+0\.97%<\/div>/);
});

test('spark: CSS rules, desktop beside the prices, stacked on phones', () => {
    assert.match(cssSrc, /\.sig-price-row \{\s*display: flex;\s*gap: 1rem;\s*align-items: stretch;\s*\}/);
    assert.match(cssSrc, /\.sig-spark \{\s*flex: 1 1 auto;/);
    assert.match(cssSrc, /\.sig-spark:empty \{ display: none; \}/);
    assert.match(cssSrc, /\.sig-spark-pct\.pos \{ color: #4ade80; \}/);
    assert.match(cssSrc, /\.sig-spark-pct\.neg \{ color: #f87171; \}/);
    ruleIn768('.sig-price-row {\n                flex-direction: column;\n                gap: 0.5rem;\n            }');
    ruleIn768('.sig-spark { flex-basis: auto; }');
});

test('spark: segments split by ET date, no line or fill crosses a dead day', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(AAPL_CLOSED);
    assert.equal(Spark.dates(win.fromMs, win.toMs).join(','), '2026-11-25,2026-11-26,2026-11-27');
    const pts = Spark.points(AAPL_CLOSED_BARS, win.fromMs, win.toMs, AAPL_CLOSED.price, AAPL_CLOSED.exit_price);
    assert.equal(pts.length, 6, 'entry anchor, 4 bars, exit anchor');
    const segs = Spark.segments(pts);
    assert.equal(segs.length, 2, 'Nov 25 and Nov 27, Nov 26 had no bars');
    assert.equal(segs.map((s) => s.day).join(','), '2026-11-25,2026-11-27');
    assert.equal(segs[0].points.length, 3);
    assert.equal(segs[1].points.length, 3);
    const svg = Spark.svg(pts, 'pos');
    assert.equal(allMatches(svg, /<polyline /g).length, 2, 'one line per session');
    assert.equal(allMatches(svg, /<polygon /g).length, 2, 'one fill per session');
    assert.equal(allMatches(svg, /<circle /g).length, 2, 'entry dot and end dot only');
    // The gap is real horizontal space: every x of the first session sits
    // left of every x of the second, with room between them.
    const lines = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1].split(' ').map((xy) => Number(xy.split(',')[0])));
    assert.ok(Math.max(...lines[0]) + 9 <= Math.min(...lines[1]), 'at least a 9px gap between sessions');
    const areas = [...svg.matchAll(/<polygon points="([^"]+)"/g)].map((m) => m[1].split(' ').map((xy) => Number(xy.split(',')[0])));
    assert.ok(Math.max(...areas[0]) + 9 <= Math.min(...areas[1]), 'fills do not cross the gap either');
    // Dots ride the ends: entry on the first point, exit on the last.
    const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => Number(m[1]));
    assert.equal(dots[0], Math.min(...lines[0]));
    assert.equal(dots[1], Math.max(...lines[1]));
});

test('spark: a dashed bridge joins consecutive sessions, no fill under it', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(AAPL_CLOSED);
    const pts = Spark.points(AAPL_CLOSED_BARS, win.fromMs, win.toMs, AAPL_CLOSED.price, AAPL_CLOSED.exit_price);
    const svg = Spark.svg(pts, 'pos');
    const bridges = [...svg.matchAll(/<line class="sig-spark-bridge" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="([^"]+)" stroke-width="2" stroke-dasharray="([^"]+)" opacity="([^"]+)" stroke-linecap="round"\/>/g)];
    assert.equal(bridges.length, 1, 'one bridge between the two sessions');
    // The bridge runs from the last point of the Nov 25 line to the first
    // point of the Nov 27 line: same endpoints, same color, faint, dashed.
    const lines = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1].split(' '));
    const firstEnd = lines[0][lines[0].length - 1].split(',');
    const secondStart = lines[1][0].split(',');
    assert.equal(bridges[0][1], firstEnd[0], 'bridge starts at the last Nov 25 x');
    assert.equal(bridges[0][2], firstEnd[1], 'bridge starts at the last Nov 25 y');
    assert.equal(bridges[0][3], secondStart[0], 'bridge ends at the first Nov 27 x');
    assert.equal(bridges[0][4], secondStart[1], 'bridge ends at the first Nov 27 y');
    assert.equal(bridges[0][5], '#4ade80', 'bridge takes the spark color');
    assert.equal(bridges[0][6], '4 3', 'dashed, not a solid traded line');
    assert.equal(bridges[0][7], '0.35', 'faint, an overnight bridge not trading');
    assert.equal(allMatches(svg, /<polygon /g).length, 2, 'fills stay per session, none under the bridge');
    const loss = Spark.svg(pts, 'neg');
    assert.match(loss, /<line class="sig-spark-bridge"[^>]+stroke="#f87171"/, 'bridge follows the loss color too');
    assert.equal(allMatches(loss, /sig-spark-bridge/g).length, 1);
});

test('spark: single-day trade renders one segment, same shape as before', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const meta = SIGNALS[1];
    const metaBars = [
        [T('2026-11-25T15:31:00.000Z'), 574.50, 574.60, 574.30, 574.40, 1000],
        [T('2026-11-25T16:39:00.000Z'), 579.50, 579.70, 579.40, 579.60, 2000],
    ];
    const win = Spark.window(meta);
    const pts = Spark.points(metaBars, win.fromMs, win.toMs, meta.price, meta.exit_price);
    assert.equal(pts.length, 4, 'entry anchor, 2 bars, exit anchor');
    assert.equal(Spark.segments(pts).length, 1, 'one session, one segment');
    const svg = Spark.svg(pts, 'neg');
    assert.equal(allMatches(svg, /<polyline /g).length, 1);
    assert.equal(allMatches(svg, /<polygon /g).length, 1);
    assert.equal(allMatches(svg, /<circle /g).length, 2);
    assert.equal(allMatches(svg, /sig-spark-bridge/g).length, 0, 'one session, nothing to bridge');
});

test('spark: a lone bar on a middle date draws nothing, never a bridge', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(AAPL_CLOSED);
    const lone = [[T('2026-11-26T15:00:00.000Z'), 354.10, 354.20, 353.90, 354.00, 2000]];
    assert.equal(Spark.points(lone, win.fromMs, win.toMs, AAPL_CLOSED.price, AAPL_CLOSED.exit_price), null, 'one bar, no session has two points');
    const box = closedCtx.track.querySelector('[data-spark-for="amzn-tp3"]');
    assert.equal(Spark.render(box, AAPL_CLOSED, lone, win), false);
    assert.equal(box.getAttribute('data-spark-state'), 'unavailable');
    assert.equal(box.innerHTML, '', 'container stays empty');
});

test('spark: downsample keeps the 64 cap across sessions, each keeps its ends', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const win = Spark.window(AAPL_CLOSED);
    const many = [];
    for (let i = 0; i < 100; i++) many.push([T('2026-11-25T19:41:00.000Z') + i * 60000, 355, 356, 354, 355 + (i % 3), 100]);
    for (let i = 0; i < 100; i++) many.push([T('2026-11-27T13:31:00.000Z') + i * 60000, 356, 357, 355, 356 + (i % 3), 100]);
    const pts = Spark.points(many, win.fromMs, win.toMs, AAPL_CLOSED.price, AAPL_CLOSED.exit_price);
    assert.ok(pts.length <= 64, 'shared cap, got ' + pts.length);
    assert.equal(pts[0].t, win.fromMs);
    assert.equal(pts[pts.length - 1].t, win.toMs);
    const segs = Spark.segments(pts);
    assert.equal(segs.length, 2);
    assert.ok(segs.every((sg) => sg.points.length >= 2), 'each session keeps at least two points');
    assert.equal(segs[0].points[0].t, win.fromMs, 'first session keeps the entry anchor');
    assert.equal(segs[1].points[segs[1].points.length - 1].t, win.toMs, 'last session keeps the exit anchor');
});

test('spark: render of the AAPL close shows +0.20% and two segments', () => {
    const Spark = openCtx.sandbox.window.BCSSignalSpark;
    const box = closedCtx.track.querySelector('[data-spark-for="amzn-tp3"]');
    assert.equal(Spark.render(box, AAPL_CLOSED, AAPL_CLOSED_BARS, Spark.window(AAPL_CLOSED)), true);
    assert.equal(box.getAttribute('data-spark-state'), 'ready');
    assert.match(box.innerHTML, /<div class="sig-spark-pct pos">\+0\.20%<\/div>/, 'CALL win reuses the story percent');
    assert.equal(allMatches(box.innerHTML, /<polyline /g).length, 2, 'Thanksgiving gap stays empty');
    assert.equal(allMatches(box.innerHTML, /<polygon /g).length, 2);
    assert.equal(allMatches(box.innerHTML, /sig-spark-bridge/g).length, 1, 'one dashed bridge joins the sessions in the render path');
});

// --- Desktop dots + activity auto-fit ---

test('desktop dots: one column, dots beside the prices, stats full width', () => {
    const html = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    const at = (s) => { const i = html.indexOf(s); assert.ok(i !== -1, `${s} present`); return i; };
    // The card is one column now: no split, no timeline column.
    assert.doesNotMatch(html, /sig-featured-split/);
    assert.doesNotMatch(html, /sig-timeline-col/);
    // DOM order inside the detail column: head, prices, stats, live, dots.
    assert.ok(at('sig-detail-head') < at('sig-price-col'), 'head first');
    assert.ok(at('sig-price-col') < at('sig-stat-grid'), 'prices before stats');
    assert.ok(at('sig-stat-grid') < at('sig-progress-dots'), 'stats before dots in the DOM');
    // Desktop grid lifts the dots to row 2, column 2, beside the prices,
    // with the divider the timeline column used to carry.
    assert.match(cssSrc, /\.sig-detail-col \{\s*min-width: 0;\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) 300px;/);
    assert.match(cssSrc, /\.sig-detail-col \.sig-detail-head \{ grid-column: 1 \/ -1; grid-row: 1; \}/);
    assert.match(cssSrc, /\.sig-detail-col \.sig-price-row \{ grid-column: 1; grid-row: 2; \}/);
    assert.match(cssSrc, /\.sig-detail-col \.sig-stat-grid \{ grid-column: 1 \/ -1; grid-row: 5; \}/);
    assert.match(cssSrc, /\.sig-detail-col \.sig-progress-dots \{\s*grid-column: 2;\s*grid-row: 2;\s*border-left: 1px solid rgba\(255,255,255,0\.09\);\s*padding-left: 1\.25rem;/);
    // Phones stack the column instead (flex, DOM order), no divider.
    const colAt = cssSrc.indexOf('.sig-detail-col {\n                display: flex;');
    assert.ok(colAt !== -1, 'phone detail column is flex');
    const mediaAt = cssSrc.lastIndexOf('@media', colAt);
    assert.match(cssSrc.slice(mediaAt, colAt), /max-width: 768px/, 'flex column fires at phone widths only');
    assert.doesNotMatch(cssSrc, /\.sig-detail-col \{\s*order: -1;/);
});

test('spark: chart flexes to fill the price row, prices hug the left', () => {
    // The price column used to grow and leave a dead gap between the
    // prices and the chart; the chart was a fixed 240px sliver at the
    // far right. Now the prices take only their content width and the
    // chart stretches from them to the dots, so the line spans the
    // whole middle of the card at any viewport width.
    assert.match(cssSrc, /\.sig-price-col \{\s*flex: 0 0 auto;/);
    assert.match(cssSrc, /\.sig-spark \{\s*flex: 1 1 auto;/);
    // The chart still stacks full-width under the prices on phones.
    assert.match(cssSrc, /\.sig-spark \{ flex-basis: auto; \}/);
});

test('desktop dots: fixed 300px column, no detail line to stretch it', async () => {
    // The dots column was auto-sized, so a long detail line made the
    // whole column three times wider than a short one and shoved the
    // prices and the chart around. The column is fixed now, and the
    // detail line is gone entirely (Hamza 2026-11-29), so there is
    // nothing left that could stretch it.
    assert.match(cssSrc, /grid-template-columns: minmax\(0, 1fr\) 300px;/);
    assert.match(cssSrc, /\.sig-detail-col \.sig-progress-dots \{\s*align-self: center;/);
    assert.doesNotMatch(cssSrc, /\.sig-progress-detail \{/);
    const freshClosed = await renderWith(closedFirst);
    const freshOpen = await renderWith(SIGNALS);
    const stop = freshClosed.track.querySelector('[data-signal-id="meta-stop-1"]');
    const open = freshOpen.track.querySelector('.sig-card.active');
    assert.equal(stop.querySelector('[data-prog-detail-line]'), null, 'no detail line on the stopped card');
    assert.equal(open.querySelector('[data-prog-detail-line]'), null, 'no detail line on the open card');
});

test('desktop dots: dots render beside the prices with correct states', async () => {
    // Fresh contexts: the shared openCtx/closedCtx cards were already
    // tapped by the dots tests above, which moves their selection rings.
    const freshClosed = await renderWith(closedFirst);
    const freshOpen = await renderWith(SIGNALS);
    // Closed AMZN: three green, one hollow red, TP3 selected.
    const win = freshClosed.track.querySelector('.sig-card.active');
    const winDots = win.querySelectorAll('[data-prog-dot]');
    assert.equal(winDots.length, 4);
    for (let i = 0; i < 3; i++) assert.ok(winDots[i].classList.contains('done'), `TP${i + 1} filled green`);
    assert.ok(!winDots[3].classList.contains('done'), 'stop never fired, stays hollow');
    // Stopped META: three hollow, red stop filled.
    const loss = freshOpen.track.querySelector('[data-signal-id="meta-stop-1"]');
    const lossDots = loss.querySelectorAll('[data-prog-dot]');
    for (let i = 0; i < 3; i++) assert.ok(!lossDots[i].classList.contains('done'));
    assert.ok(lossDots[3].classList.contains('done') && lossDots[3].classList.contains('sig-prog-stop'));
    assert.equal(loss.querySelector('[data-prog-detail-line]'), null, 'no detail line below the dots');
    // Tapping a dot moves the selection ring; there is no detail line left to swap.
    dispatchClick(freshOpen.doc, lossDots[0]);
    assert.ok(lossDots[0].classList.contains('selected'), 'tapping TP1 moves the ring to it');
});

// The auto-fit reads stub heights: the stub has no layout engine, so
// tests set offsetHeight on the card, the panel, and the first row, then
// dispatch a resize to re-run the fit. At initial render all heights are
// zero, so the fit early-returns and the list stays at 5.
function autofitHeights(ctx, { cardH, panelH, rowH }) {
    const card = ctx.track.querySelector('.sig-card.active');
    card.offsetHeight = cardH;
    const panel = ctx.doc.querySelector('.sig-activity-panel');
    panel.offsetHeight = panelH;
    const row = ctx.list.querySelector('.sig-activity-row');
    if (row) row.offsetHeight = rowH;
    return { card, panel };
}

test('activity rows: status pill and time share one line, time right of the pill', () => {
    assert.match(cssSrc, /\.sig-activity-side \{[^}]*flex-direction: row;/s, 'side is a row, not a column');
    assert.match(cssSrc, /\.sig-activity-side \{[^}]*align-items: center;/s, 'pill and time vertically centered');
});

test('auto-fit: taller card adds rows from the fetched 9', async () => {
    const ctx = await renderWith(SIGNALS);
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5);
    // Card 600, panel 300 natural, rows 60: missing 300 needs 5 more
    // rows, but only 4 remain (6-9), so the list grows to 9.
    autofitHeights(ctx, { cardH: 600, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 9);
    // The stub parses markup without text nodes, so tickers read from
    // the list HTML, not textContent.
    assert.deepEqual(allMatches(ctx.list.innerHTML, /sig-activity-ticker">([A-Z]+)</g),
        ['AAPL', 'META', 'META', 'AMZN', 'META', 'TSLA', 'AMZN', 'TSLA', 'SPY']);
    // 9 rows at 60 plus the 300 base is 540, still short of 600, so the
    // rows spread to fill the remainder.
    assert.ok(ctx.list.classList.contains('sig-activity-spread'), 'spread at 9 rows, still short');
    // The selected row stays marked after the re-render.
    assert.ok(ctx.list.querySelector('.sig-activity-row').classList.contains('active'));
});

test('auto-fit: small gap adds one row and stops, no spread', async () => {
    const ctx = await renderWith(SIGNALS);
    // Card 330, panel 300 natural, rows 60: missing 30 needs 1 row.
    autofitHeights(ctx, { cardH: 330, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 6);
    assert.ok(!ctx.list.classList.contains('sig-activity-spread'), '6 rows cover the card');
});

test('auto-fit: panel already tall enough adds nothing, never below 5', async () => {
    const ctx = await renderWith(SIGNALS);
    autofitHeights(ctx, { cardH: 200, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5);
    assert.ok(!ctx.list.classList.contains('sig-activity-spread'));
    // Re-running the fit with the same heights changes nothing.
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5);
});

test('auto-fit: spread clears when the card shrinks back', async () => {
    const ctx = await renderWith(SIGNALS);
    autofitHeights(ctx, { cardH: 600, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 9);
    assert.ok(ctx.list.classList.contains('sig-activity-spread'));
    // A shorter story (shorter card) needs no spread; the list re-renders
    // at the base 5 on the next trade change, then the fit re-runs.
    autofitHeights(ctx, { cardH: 200, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.ok(!ctx.list.classList.contains('sig-activity-spread'));
});

test('auto-fit: re-balances when the selected trade changes', async () => {
    const ctx = await renderWith(SIGNALS);
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5);
    // Step to the AMZN trade (longer story, taller card) via the merged
    // next arrow; the carousel step re-schedules the fit. Every card
    // carries the tall height, so whichever becomes active measures 600.
    for (const c of ctx.track.querySelectorAll('.sig-card')) c.offsetHeight = 600;
    const panel = ctx.doc.querySelector('.sig-activity-panel');
    panel.offsetHeight = 300;
    ctx.list.querySelector('.sig-activity-row').offsetHeight = 60;
    const card = ctx.track.querySelector('.sig-card.active');
    dispatchClick(ctx.doc, card.querySelector('[data-sig-merged-nav="1"]'));
    assert.equal(ctx.track.querySelector('.sig-card.active').getAttribute('data-signal-id'), 'meta-stop-1');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 9);
});

test('auto-fit: never runs on a mobile viewport', async () => {
    const ctx = await renderWith(SIGNALS, { mobile: true });
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5);
    autofitHeights(ctx, { cardH: 600, panelH: 300, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 5, 'still 5 rows on phones');
    assert.ok(!ctx.list.classList.contains('sig-activity-spread'));
});

test('auto-fit: fewer than 5 signals renders what exists, no spread crash', async () => {
    const ctx = await renderWith(SIGNALS.slice(0, 3));
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 3);
    autofitHeights(ctx, { cardH: 600, panelH: 100, rowH: 60 });
    dispatchWindowEvent(ctx, 'resize');
    assert.equal(ctx.list.querySelectorAll('.sig-activity-row').length, 3, 'no rows to add');
    assert.ok(ctx.list.classList.contains('sig-activity-spread'), 'spreads what it has');
});


test('merged card: the why story sits below the chart, before the stats', () => {
    // (2026-11-29) Hamza: move "Why this position closed" so it is above
    // the strike price at the top of the card. The story block now renders
    // first in every card that has one, before the detail column, and the
    // detail column, and the merged head (name, status, prev/next arrows,
    // dots) sits at the top of the card, above the detail column.
    const cards = openCtx.track.querySelectorAll('.sig-card');
    assert.ok(cards.length > 0, 'no cards rendered');
    cards.forEach((card, i) => {
        const html = card.innerHTML;
        const headAt = html.indexOf('sig-merged-head');
        const storyAt = html.indexOf('sig-story');
        const colAt = html.indexOf('sig-detail-col');
        assert.ok(headAt !== -1, `card ${i} has no merged header`);
        assert.ok(colAt !== -1, `card ${i} has no detail column`);
        assert.ok(headAt < colAt, `card ${i}: merged header is not at the top, above the detail column`);
        if (storyAt !== -1) {
            // (Hamza 2026-11-29) The story sits inside the detail column,
            // directly below the chart, before the stat grid.
            assert.ok(storyAt > colAt, `card ${i}: story is not inside the detail column`);
            assert.ok(storyAt > html.indexOf('sig-price-row'), `card ${i}: story is not below the chart`);
            assert.ok(storyAt < html.indexOf('sig-stat-grid'), `card ${i}: story is not before the strike price`);
        }
    });
});

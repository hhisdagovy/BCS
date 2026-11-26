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
// Desktop renders exactly as before: same DOM order, same activity list.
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
        createElement: (tag) => new El(tag),
        getElementById: (id) => queryAll(body, `#${id}`)[0] || null,
        querySelector: (sel) => queryAll(body, sel)[0] || null,
        querySelectorAll: (sel) => queryAll(body, sel),
        addEventListener: () => {},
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

async function renderWith(payload) {
    const doc = buildDocument();
    const sandbox = {
        console,
        document: doc,
        fetch: async () => ({ ok: true, status: 200, json: async () => ({ signals: payload }) }),
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        setInterval: () => 0,
        clearInterval: () => {},
        setTimeout: () => 0,
        clearTimeout: () => {},
        requestAnimationFrame: () => 0,
        AbortSignal,
        URL,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(jsSrc, sandbox, {
        filename: 'backend-signals.js',
        importModuleDynamically: async () => { throw new Error('module imports disabled in test'); },
    });
    sandbox.window.BCSSignals.init({});
    // Let the fetch promise chain and the render settle.
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    return {
        doc,
        track: doc.getElementById('latest-signals-list'),
        list: doc.getElementById('sig-activity-list'),
    };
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

test('closed AMZN card: timeline as cards, five milestones in order', () => {
    const card = closedCtx.track.querySelector('.sig-card.active');
    const html = card.innerHTML;
    assert.ok(card.classList.contains('sig-featured-card'));
    assert.equal(card.getAttribute('data-status'), 'closed');
    assert.deepEqual(allMatches(html, /sig-timeline-card-label">([A-Za-z0-9]+)</g), ['Entry', 'TP1', 'TP2', 'TP3', 'Closed']);
    assert.match(html, /sig-timeline-card-value">\$253\.45</);
    assert.match(html, /sig-timeline-card-value">\$251\.09</);
    assert.match(html, /sig-timeline-card-value">\$239\.98</);
    assert.match(html, /sig-timeline-card done closed current/);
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

test('open AAPL card: contracts count sits above the entry price', () => {
    const html = openCtx.track.querySelector('.sig-card.active').innerHTML;
    const qtyAt = html.indexOf('data-live-qty');
    assert.ok(qtyAt !== -1, 'qty input present');
    assert.ok(qtyAt < html.indexOf('sig-entry-price'), 'qty input comes before the entry price');
    assert.match(html, /<div class="sig-qty-head">/);
    assert.match(html, /<input type="number" class="sig-live-qty-input" data-live-qty min="1" max="999" step="1" value="1" aria-label="Number of contracts">/);
    assert.match(html, /<span class="sig-live-qty-unit">Contracts<\/span>/);
    assert.doesNotMatch(html, /sig-live-foot/);
    assert.doesNotMatch(html, /sig-live-qty-box/);
    assert.match(html, /Contract Value Now/);
    assert.match(html, /Open P&amp;L/);
    // Closed card has no contracts control at all.
    const closedHtml = closedCtx.track.querySelector('.sig-card.active').innerHTML;
    assert.doesNotMatch(closedHtml, /data-live-qty/);
    assert.doesNotMatch(closedHtml, /sig-qty-head/);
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

test('open AAPL card: live block, pending timeline, no exit line', () => {
    const card = openCtx.track.querySelector('.sig-card.active');
    const html = card.innerHTML;
    assert.equal(card.getAttribute('data-status'), 'open');
    assert.match(html, /<span class="sig-detail-dir call">CALL<\/span>/);
    assert.match(html, /<div class="sig-entry-price">\$355\.51<\/div>/);
    assert.deepEqual(allMatches(html, /sig-timeline-card-label">([A-Za-z0-9]+)</g), ['Entry', 'TP1', 'TP2']);
    assert.match(html, /sig-timeline-card done entry current/);
    assert.match(html, /sig-timeline-card pending tp1/);
    assert.match(html, /sig-timeline-card pending tp2/);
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

test('activity list: all 9 rows, minimal, ticker / direction / status / time', () => {
    const html = openCtx.list.innerHTML;
    const rows = openCtx.list.querySelectorAll('.sig-activity-row');
    assert.equal(rows.length, 9);
    assert.ok(rows[0].classList.contains('active'), 'first row is the selected one');
    assert.deepEqual(allMatches(html, /sig-activity-ticker">([A-Z]+)</g),
        ['AAPL', 'META', 'META', 'AMZN', 'META', 'TSLA', 'AMZN', 'TSLA', 'SPY']);
    assert.deepEqual(allMatches(html, /sig-activity-dir (call|put)">(CALL|PUT)</g),
        ['call', 'put', 'put', 'put', 'put', 'put', 'put', 'call', 'call']);
    assert.deepEqual(allMatches(html, /sig-status-badge \w+">([A-Za-z ]+)</g),
        ['Open', 'Stopped', 'Stopped', 'Closed', 'Stopped', 'Stopped', 'Stopped', 'Closed', 'Stopped']);
    assert.equal(allMatches(html, /sig-time">(\d+[smhd] ago)</g).length, 9);
    assert.doesNotMatch(html, /sig-activity-type/);
    assert.doesNotMatch(html, /sig-activity-main/);
    assert.doesNotMatch(html, /sig-activity-top/);
    assert.doesNotMatch(html, /Momentum/);
});

test('equal heights: parent stretches both cards, rows spread evenly', () => {
    assert.match(cssSrc, /\.sig-command-center \{[^}]*align-items: stretch/s);
    assert.match(cssSrc, /\.sig-command-center \.sig-activity-panel \{[^}]*align-self: stretch;[^}]*height: auto/s);
    assert.match(cssSrc, /\.sig-activity-list \{[^}]*flex: 1 1 auto;[^}]*justify-content: space-between/s);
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
    assert.match(cssSrc, /\.sig-timeline-card\.done\.closed \{[^}]*background: rgba\(74,222,128,0\.07\)/s);
    assert.match(cssSrc, /\.sig-entry-price \{[^}]*font-weight: 300/s);
    assert.match(jsSrc, /\(pct < 0 \? '-' : '\+'\)/);
});

test('source: 9 rows, no story strip, no horizontal stepper left', () => {
    assert.match(jsSrc, /slice\(0, 9\)/);
    assert.doesNotMatch(jsSrc, /slice\(0, 5\)/);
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
    assert.match(htmlSrc, /View All Signals &amp; History/);
    assert.match(htmlSrc, /class="signals-section"/);
    assert.match(htmlSrc, /id="sig-activity-list"/);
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

test('merged card: order is header, entry, exit, stats, progress, story, footer', () => {
    const html = openCtx.track.querySelector('[data-signal-id="amzn-tp3"]').innerHTML;
    const at = (s) => { const i = html.indexOf(s); assert.ok(i !== -1, `${s} present`); return i; };
    // DOM order: merged header first, story and footer after the split.
    // Inside the split the timeline column precedes the detail column in
    // the DOM; phones flip them visually with order: -1 on the detail
    // column, so entry, exit, and stats read before Progress there.
    assert.ok(at('sig-merged-head') < at('sig-featured-split'), 'header first');
    assert.ok(at('sig-featured-split') < at('sig-story'), 'split before story');
    assert.ok(at('sig-story') < at('sig-merged-foot'), 'story before footer');
    const detailAt = html.indexOf('sig-detail-col');
    assert.ok(at('sig-entry-price') > detailAt, 'entry lives in the detail column');
    assert.ok(at('sig-entry-price') < at('sig-exit-block'), 'entry before exit');
    assert.ok(at('sig-exit-block') < at('sig-stat-grid'), 'exit before stats');
    const orderAt = cssSrc.indexOf('.sig-detail-col {\n                order: -1;');
    assert.ok(orderAt !== -1, 'detail column orders first on phones');
    const mediaAt = cssSrc.lastIndexOf('@media', orderAt);
    assert.match(cssSrc.slice(mediaAt, orderAt), /max-width: 768px/);
    assert.match(html, /<a href="signal-history" class="sig-merged-link">View All Signals &amp; History/);
    // Open card: no exit row, contracts count still above the entry price.
    const openHtml = openCtx.track.querySelector('[data-signal-id="aapl-open"]').innerHTML;
    assert.doesNotMatch(openHtml, /sig-exit-block/);
    assert.ok(openHtml.indexOf('data-live-qty') < openHtml.indexOf('sig-entry-price'), 'qty above entry price');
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
    // Desktop: the panel is still a flex column with the 9-row list.
    assert.match(cssSrc, /\.sig-activity-panel \{[^}]*display: flex;[^}]*flex-direction: column;/s);
    assert.equal(openCtx.list.querySelectorAll('.sig-activity-row').length, 9);
    // The merged header, dots, and footer hide on desktop and show on phones.
    assert.match(cssSrc, /\.sig-merged-head,\s*\.sig-merged-dots,\s*\.sig-merged-foot \{ display: none; \}/);
    ruleIn768('.sig-merged-head {\n                display: flex;');
    ruleIn768('.sig-merged-dots {\n                display: flex;');
    ruleIn768('.sig-merged-foot {\n                display: flex;');
    // The duplicated detail title hides on phones; the contracts count stays.
    ruleIn768('.sig-detail-col .sig-detail-title {');
    assert.match(cssSrc, /\.sig-detail-col \.sig-detail-title \{\s*display: none;\s*\}/);
});

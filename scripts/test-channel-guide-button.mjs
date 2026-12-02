/* Mobile guide button: tapping a channel row on mobile must move the
 * View Guide button to that row. The mobile tap is a delegated handler
 * in dashboard.js that used to toggle `expanded` directly and never
 * select the channel, so the button stayed stuck on the first channel
 * (whatever selectChannel ran at init). It now routes through
 * sc2SelectChannel, which updates the button before toggling the row
 * open in grid mode. */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CH = fs.readFileSync(path.join(root, 'assets/js/signal-channels.js'), 'utf8');
const DASH = fs.readFileSync(path.join(root, 'assets/js/pages/dashboard.js'), 'utf8');
const HTML = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');

const GUIDES = new Set(['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN']);

/* --- Minimal DOM stub --- */
class El {
    constructor(cls, opts) {
        this.children = [];
        this.parentNode = null;
        this._cls = new Set((cls || '').split(/\s+/).filter(Boolean));
        this.id = (opts && opts.id) || '';
        this.tag = (opts && opts.tag) || 'div';
        this.dataset = (opts && opts.dataset) || {};
        this.style = {};
    }
    get classList() {
        const self = this;
        return {
            contains: (c) => self._cls.has(c),
            add: (c) => self._cls.add(c),
            remove: (c) => self._cls.delete(c),
            toggle: (c, force) => { const on = force !== undefined ? force : !self._cls.has(c); if (on) self._cls.add(c); else self._cls.delete(c); return on; },
        };
    }
    appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.children.push(child);
        return child;
    }
    removeChild(child) {
        const i = this.children.indexOf(child);
        if (i !== -1) { this.children.splice(i, 1); child.parentNode = null; }
        return child;
    }
    querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
    }
    querySelectorAll(sel) {
        const out = [];
        const match = (el) => {
            if (sel.startsWith('#')) return el.id === sel.slice(1);
            if (sel.startsWith('.')) return el._cls.has(sel.slice(1));
            return false;
        };
        (function walk(el) {
            for (const child of el.children) {
                if (match(child)) out.push(child);
                walk(child);
            }
        })(this);
        return out;
    }
    closest(sel) {
        const parts = sel.split(',').map((s) => s.trim());
        let el = this;
        while (el) {
            for (const part of parts) {
                if (part.startsWith('.') && el._cls && el._cls.has(part.slice(1))) return el;
                if (part === el.tag) return el;
                if (part.startsWith('[data-') && el.dataset && el.dataset[part.slice(6, -1).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] !== undefined) return el;
            }
            el = el.parentNode;
        }
        return null;
    }
}

function loadSelectChannel() {
    const start = CH.indexOf('function selectChannel');
    const end = CH.indexOf('function paintUserChip');
    assert.ok(start !== -1 && end !== -1 && end > start, 'selectChannel markers moved');
    const sandbox = {
        console,
        global: { channelHasGuides: (tk) => GUIDES.has(tk) },
    };
    vm.createContext(sandbox);
    vm.runInContext(CH.slice(start, end), sandbox, { filename: 'selectChannel.js' });
    assert.equal(typeof sandbox.selectChannel, 'function', 'selectChannel not exposed by the block');
    return sandbox;
}

test('guide button: selecting a row in grid mode moves the button to that row', () => {
    const { selectChannel } = loadSelectChannel();
    const panel = new El('card-stocks sc2-panel sc2-grid-mode');
    const guideBtn = new El('signals-link', { id: 'sc2-guide-btn', dataset: { ticker: 'SPY' } });
    panel.appendChild(guideBtn);
    const googl = new El('stock-row', { dataset: { ticker: 'GOOGL' } });
    const meta = new El('stock-row', { dataset: { ticker: 'META' } });
    panel.appendChild(googl);
    panel.appendChild(meta);

    selectChannel(googl, panel);
    assert.equal(guideBtn.dataset.ticker, 'GOOGL', 'button did not follow the tapped row');
    assert.equal(guideBtn.style.display, 'none', 'button did not hide for a channel with no guides');
    assert.ok(googl.classList.contains('expanded'), 'row did not open');

    selectChannel(meta, panel);
    assert.equal(guideBtn.dataset.ticker, 'META', 'button did not follow the second tapped row');
    assert.equal(guideBtn.style.display, '', 'button stayed hidden for a channel with guides');
    assert.ok(meta.classList.contains('expanded'), 'second row did not open');
});

function loadRowHandler(withSelect) {
    const start = DASH.indexOf('/* Expand/collapse a channel row');
    assert.ok(start !== -1, 'row handler comment moved');
    const end = DASH.indexOf('\n        });', start);
    assert.ok(end !== -1, 'row handler end marker moved');
    const block = DASH.slice(start, end + '\n        });'.length);
    const calls = [];
    const listeners = {};
    const sandbox = {
        console,
        document: { addEventListener: (type, fn) => { listeners[type] = fn; } },
        window: {},
    };
    if (withSelect) sandbox.window.sc2SelectChannel = (tk) => { calls.push(tk); };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox, { filename: 'row-handler.js' });
    assert.equal(typeof listeners.click, 'function', 'row click handler was not registered');
    return { handler: listeners.click, calls };
}

test('guide button: the mobile row tap routes through sc2SelectChannel', () => {
    const { handler, calls } = loadRowHandler(true);
    const row = new El('stock-row', { dataset: { ticker: 'GOOGL' } });
    const main = new El('stock-row-main');
    const target = new El('', { tag: 'span' });
    row.appendChild(main);
    main.appendChild(target);
    handler({ target });
    assert.deepEqual(calls, ['GOOGL'], 'tap did not route through sc2SelectChannel with the row ticker');
    assert.ok(!row.classList.contains('expanded'), 'handler toggled the row itself instead of delegating');
});

test('guide button: without the channels script the tap still toggles the row', () => {
    const { handler } = loadRowHandler(false);
    const row = new El('stock-row', { dataset: { ticker: 'GOOGL' } });
    const main = new El('stock-row-main');
    const target = new El('', { tag: 'span' });
    row.appendChild(main);
    main.appendChild(target);
    handler({ target });
    assert.ok(row.classList.contains('expanded'), 'fallback toggle did not open the row');
});

test('guide button: wiring', () => {
    assert.match(HTML, /id="sc2-guide-btn" data-ticker="SPY"/, 'guide button missing from the header');
    assert.match(DASH, /if \(typeof window\.sc2SelectChannel === 'function'\) window\.sc2SelectChannel\(row\.dataset\.ticker\);/, 'row handler does not route through sc2SelectChannel');
    assert.match(CH, /guideBtn\.dataset\.ticker = row\.dataset\.ticker;[\s\S]*?if \(panel\.classList\.contains\('sc2-grid-mode'\)\) \{/, 'selectChannel does not update the guide button before the grid-mode return');
});

test('guide button: the header button hides on desktop, stays on mobile', () => {
    const css = fs.readFileSync(path.join(root, 'assets/css/signal-channels.css'), 'utf8');
    assert.match(css, /@media \(min-width: 769px\) \{\s*\.sc2-header-actions #sc2-guide-btn \{ display: none; \}\s*\}/, 'no desktop hide rule for the header guide button');
    assert.match(css, /\.sc2-header-actions \.signals-link \{[\s\S]*?display: inline-flex;/, 'header guide button lost its visible base style');
    const hides = [...css.matchAll(/#sc2-guide-btn \{ display: none; \}/g)];
    assert.equal(hides.length, 1, 'expected exactly one hide rule for the header guide button, inside the desktop media query');
});

/* View Guide button under a channel's Recent Signals. Only the six
 * guide channels carry one, inside a .sc-detail-actions wrapper (the
 * existing gold detail-action button style). The click handler is
 * delegated, so it works wherever the detail lives: in the row on
 * mobile, or reparented into the slot on desktop. */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = fs.readFileSync(path.join(root, 'assets/js/pages/dashboard.js'), 'utf8');
const HTML = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
const CSS = fs.readFileSync(path.join(root, 'assets/css/pages/dashboard.css'), 'utf8');

const GUIDES = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];

function rowChunks() {
    const parts = HTML.split(/(?=<div class="stock-row" data-ticker=")/);
    const out = {};
    for (const part of parts) {
        const m = part.match(/^<div class="stock-row" data-ticker="([A-Z]+)">/);
        if (m) out[m[1]] = part;
    }
    return out;
}

test('detail guide button: only the six guide channels carry one, under Recent Signals', () => {
    const rows = rowChunks();
    assert.equal(Object.keys(rows).length, 20, 'expected 20 channel rows');
    for (const tk of GUIDES) {
        const chunk = rows[tk];
        assert.ok(chunk, 'missing row for ' + tk);
        const btn = chunk.match(/<div class="sc-detail-actions"><button type="button" class="signals-link sc-guide-btn" data-ticker="([A-Z]+)">/);
        assert.ok(btn, tk + ' has no detail guide button');
        assert.equal(btn[1], tk, 'button ticker does not match its row');
        assert.ok(chunk.indexOf('sc-guide-btn') > chunk.indexOf('sc-recent-list'), tk + ' button is not under the recent signals');
        assert.match(chunk, /<span>View Guide<\/span>/, tk + ' button does not read View Guide');
    }
    for (const tk of Object.keys(rows)) {
        if (!GUIDES.includes(tk)) assert.ok(!rows[tk].includes('sc-guide-btn'), tk + ' has a guide button but no guides');
    }
    assert.equal((HTML.match(/sc-guide-btn/g) || []).length, 6, 'expected exactly 6 detail guide buttons');
});

test('detail guide button: the button reuses the existing detail-action style', () => {
    assert.match(CSS, /\.sc-detail-actions\s*\{/, '.sc-detail-actions container style missing');
    assert.match(CSS, /\.sc-detail-actions \.signals-link\s*\{/, '.sc-detail-actions .signals-link button style missing');
});

/* --- Minimal DOM stub for the handler --- */
class El {
    constructor(cls, opts) {
        this.children = [];
        this.parentNode = null;
        this._cls = new Set((cls || '').split(/\s+/).filter(Boolean));
        this.tag = (opts && opts.tag) || 'div';
        this.dataset = (opts && opts.dataset) || {};
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    closest(sel) {
        const parts = sel.split(',').map((s) => s.trim());
        let el = this;
        while (el) {
            for (const part of parts) {
                if (part.startsWith('.') && el._cls && el._cls.has(part.slice(1))) return el;
                if (part === el.tag) return el;
            }
            el = el.parentNode;
        }
        return null;
    }
}

function loadGuideHandler() {
    const start = DASH.indexOf('/* View Guide button inside a channel\'s detail');
    assert.ok(start !== -1, 'guide button handler comment moved');
    const end = DASH.indexOf('\n        });', start);
    assert.ok(end !== -1, 'guide button handler end marker moved');
    const block = DASH.slice(start, end + '\n        });'.length);
    const calls = [];
    const listeners = {};
    const sandbox = {
        console,
        document: { addEventListener: (type, fn) => { listeners[type] = fn; } },
        window: { openGuideModal: (tk) => { calls.push(tk); } },
    };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox, { filename: 'guide-handler.js' });
    assert.equal(typeof listeners.click, 'function', 'guide button click handler was not registered');
    return { handler: listeners.click, calls };
}

test('detail guide button: clicking it opens that channel\'s guides', () => {
    const { handler, calls } = loadGuideHandler();
    const btn = new El('signals-link sc-guide-btn', { tag: 'button', dataset: { ticker: 'META' } });
    const label = new El('', { tag: 'span' });
    btn.appendChild(label);
    handler({ target: label });
    assert.deepEqual(calls, ['META'], 'click did not open the button\'s channel guides');
    handler({ target: new El('', { tag: 'span' }) });
    assert.deepEqual(calls, ['META'], 'a click outside the button opened a modal');
});

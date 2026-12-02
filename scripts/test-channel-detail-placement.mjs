/* Desktop channel detail placement: on wide desktop the selected
 * channel's detail lives in .sc2-detail-slot, and the slot moves into
 * the track directly below the selected card's row, spanning the full
 * width, instead of sitting at the bottom of the panel. Below 1201px
 * the track is a horizontal carousel, so the slot stays home below the
 * strip; on mobile the detail lives in the row. */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS = fs.readFileSync(path.join(root, 'assets/js/signal-channels.js'), 'utf8');
const CSS = fs.readFileSync(path.join(root, 'assets/css/signal-channels.css'), 'utf8');

/* --- Minimal DOM stub: just enough for the placement helpers --- */
class El {
    constructor(cls) {
        this.children = [];
        this.parentNode = null;
        this._cls = new Set((cls || '').split(/\s+/).filter(Boolean));
        this._top = 0;
        this._height = 80;
        this.dataset = {};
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
    get previousElementSibling() {
        if (!this.parentNode) return null;
        const i = this.parentNode.children.indexOf(this);
        return i > 0 ? this.parentNode.children[i - 1] : null;
    }
    get nextSibling() {
        if (!this.parentNode) return null;
        const i = this.parentNode.children.indexOf(this);
        return i >= 0 && i + 1 < this.parentNode.children.length ? this.parentNode.children[i + 1] : null;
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
    insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        const i = ref ? this.children.indexOf(ref) : -1;
        if (i === -1) this.children.push(child);
        else this.children.splice(i, 0, child);
        return child;
    }
    querySelector(sel) {
        const all = this.querySelectorAll(sel);
        return all[0] || null;
    }
    querySelectorAll(sel) {
        const cls = sel.startsWith('.') ? sel.slice(1) : null;
        const out = [];
        (function walk(el) {
            for (const child of el.children) {
                if (cls && child._cls.has(cls)) out.push(child);
                walk(child);
            }
        })(this);
        return out;
    }
    getBoundingClientRect() {
        return { top: this._top, height: this._height, bottom: this._top + this._height };
    }
}

function loadHelpers(wide) {
    const start = JS.indexOf('function detailSlotInTrack');
    const end = JS.indexOf('function selectChannel');
    assert.ok(start !== -1 && end !== -1 && end > start, 'placement helper markers moved');
    const block = JS.slice(start, end);
    const sandbox = { console, global: { matchMedia: () => ({ matches: wide, addEventListener() {}, addListener() {} }) } };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox, { filename: 'channel-detail-placement.js' });
    assert.equal(typeof sandbox.placeDetailSlot, 'function', 'placeDetailSlot not exposed by the block');
    return sandbox;
}

/* 12 cards, 2 rows of 6, plus a hidden card (zero height) at the end. */
function buildPanel() {
    const panel = new El('card-stocks sc2-panel');
    const track = new El('sc2-carousel-track');
    const shell = new El('sc2-carousel-shell');
    const viewport = new El('sc2-carousel-viewport');
    viewport.appendChild(track);
    shell.appendChild(viewport);
    panel.appendChild(shell);
    const dots = new El('sc2-dots');
    panel.appendChild(dots);
    const slot = new El('sc2-detail-slot');
    panel.appendChild(slot);
    const cards = [];
    for (let i = 0; i < 12; i++) {
        const card = new El('stock-row');
        card.dataset.ticker = 'T' + i;
        card._top = i < 6 ? 100 : 200;
        track.appendChild(card);
        cards.push(card);
    }
    const hidden = new El('stock-row');
    hidden._top = 0;
    hidden._height = 0;
    track.appendChild(hidden);
    return { panel, track, slot, cards, hidden };
}

test('desktop detail: slot moves into the track below the selected row', () => {
    const { panel, track, slot, cards } = buildPanel();
    const { placeDetailSlot } = loadHelpers(true);
    placeDetailSlot(panel, cards[7]);
    assert.equal(slot.parentNode, track, 'slot is not a child of the track');
    assert.equal(slot.previousElementSibling, cards[11], 'slot is not after the last card of row 2');
    assert.ok(slot._sc2Home, 'slot home was not recorded');
    placeDetailSlot(panel, cards[2]);
    assert.equal(slot.previousElementSibling, cards[5], 'slot did not follow the selection to row 1');
    assert.equal(slot._sc2Home.parent, panel, 'slot home parent changed after the second move');
});

test('desktop detail: hidden rows never count, narrow widths and mobile keep the slot home', () => {
    const { panel, track, slot, cards, hidden } = buildPanel();
    const { placeDetailSlot, restoreDetailSlotHome } = loadHelpers(true);
    placeDetailSlot(panel, cards[7]);
    assert.notEqual(slot.previousElementSibling, hidden, 'zero-height card counted as the row end');
    assert.equal(slot.previousElementSibling, cards[11]);
    /* Narrow: the track is a carousel, the slot belongs below the strip. */
    const narrow = loadHelpers(false);
    narrow.placeDetailSlot(panel, cards[7]);
    assert.equal(slot.parentNode, panel, 'slot was not restored home below 1201px');
    assert.equal(slot.nextSibling, null, 'slot is not back at the bottom of the panel');
    /* Mobile: the detail lives in the row, the slot never moves. */
    const { placeDetailSlot: placeMobile } = loadHelpers(true);
    panel.classList.add('sc2-grid-mode');
    placeMobile(panel, cards[7]);
    assert.equal(slot.parentNode, panel, 'slot moved while in grid mode');
    panel.classList.remove('sc2-grid-mode');
    /* restoreDetailSlotHome is a no-op once the home is forgotten. */
    restoreDetailSlotHome(panel);
    assert.equal(slot.parentNode, panel);
});

test('desktop detail: wiring and CSS', () => {
    assert.match(JS, /slot\.appendChild\(detail\);\s*\n\s*\}\s*\n\s*placeDetailSlot\(panel, row\);/, 'selectChannel does not place the slot after reparenting the detail');
    assert.match(JS, /matchMedia\('\(min-width: 1201px\)'\)/, 'no wide-desktop breakpoint for the slot placement');
    assert.match(JS, /if \(wideMq\.addEventListener\) wideMq\.addEventListener\('change', applyDetailPlacement\);/, 'no re-placement when crossing the 1201px line');
    assert.match(JS, /restoreDetailSlotHome\(panel\);/, 'mobile flip does not restore the slot home');
    assert.match(CSS, /\.sc2-carousel-track > \.sc2-detail-slot \{[^}]*grid-column: 1 \/ -1;[^}]*margin-top: 0;/, 'slot in the track does not span the full width');
    assert.match(CSS, /\.sc2-carousel-track > \.sc2-detail-slot \.stock-row-detail \{[^}]*border-top: 1px solid rgba\(255, 255, 255, 0\.06\);/, 'slot detail carries no top seam tying it to the row above');
});

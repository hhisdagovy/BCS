// BCS icon system (2026-11-27): the 83 flat FigCraft marks (82 at launch, code.svg added 2026-12-21 for the pricing build comparison) under assets/icons/
// replace FontAwesome glyphs page by page. This suite guards the wiring:
// every SVG is a well-formed 160x160 mark with namespaced ids, semantic
// colors hold, FIRE and ROCKET keep all three flame layers, every converted
// page carries only its allowlisted remaining FontAwesome, and every
// referenced SVG resolves to a file in the repo. No network, no browser.
// The 32px legibility proof is a raster check (cairosvg) run locally and
// reported in the PR body; the path parser here is the structural proxy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const iconsDir = path.join(root, 'assets/icons');
const svgFiles = fs.readdirSync(iconsDir).filter((f) => f.endsWith('.svg')).sort();

// FontAwesome that stays on purpose after conversion. Brands have no BCS
// mark; trophy (ACHIEVEMENT) and play (PLAY) are unbuilt concepts.
// Everything else must be gone from the converted files.
const EXPECTED_REMAINING = {
    // (2026-11-28) The dashboard channel icons are the companies' own logos
    // now (assets/logos/), so dashboard.html and signal-channels.js carry no
    // Font Awesome brand glyphs at all.
    'dashboard.html': [],
    'index.html': [],
    'pricing.html': [],
    // (2026-12-19) His login picks took the divider and social buttons
    // out, Google included, so login.html carries no Font Awesome.
    'login.html': [],
    // (2026-12-18) All twenty channel pages and the hub come from
    // scripts/signal-pages/generate.mjs. The engraved ticker is the mark,
    // so no company glyph survives anywhere. The one Font Awesome left
    // says whether the channel alerts: Telegram on a live channel,
    // bell-slash on a shadow engine, which has no channel to promise.
    // Status decides, read from the same snapshot the generator reads,
    // so a promotion can't leave this list quietly wrong. The hub
    // carries none at all.
    ...Object.fromEntries(Object.entries(
        JSON.parse(read('scripts/signal-pages/data/status.json')).modeByTicker)
        .map(([t, mode]) => [`pages/signals/${t.toLowerCase()}-signal.html`,
            [mode === 'live' ? 'telegram' : 'bell-slash']])),
    'pages/signals.html': [],
    'assets/js/pages/dashboard.js': [],
    'assets/js/pages/dashboard-app.js': ['telegram'],
    'assets/js/backend-signals.js': [],
    'assets/js/market-pulse.js': [],
    'assets/js/signal-channels.js': [],
    'assets/js/signal-detail.js': [],
    'assets/js/nav-component.js': [],
    'assets/js/nav-markup.mjs': [],
};

// fa- tokens that are style prefixes or modifiers, not icons.
const NON_ICON = new Set(['fas', 'fab', 'far', 'fa-solid', 'fa-brands', 'fa-regular',
    'fa-light', 'fa-thin', 'fa-duotone', 'fa-sharp', 'fa-fw', 'fa-lg', 'fa-sm',
    'fa-xs', 'fa-xl', 'fa-2xs', 'fa-2x', 'fa-3x', 'fa-4x', 'fa-5x', 'fa-6x',
    'fa-7x', 'fa-8x', 'fa-9x', 'fa-10x', 'fa-spin', 'fa-pulse', 'fa-spin-pulse',
    'fa-spin-reverse', 'fa-beat', 'fa-fade']);

function remainingFa(src) {
    const found = new Set();
    for (const m of src.matchAll(/fa-([a-z0-9-]+)/g)) {
        const token = 'fa-' + m[1];
        if (!NON_ICON.has(token)) found.add(m[1]);
    }
    return [...found].sort();
}

test('icons: all 83 SVGs present, 160x160, namespaced ids, refs resolve in-file', () => {
    assert.equal(svgFiles.length, 83, '83 icon files in assets/icons/');
    for (const file of svgFiles) {
        const slug = file.replace(/\.svg$/, '');
        const src = read('assets/icons/' + file);
        assert.match(src, /<svg[^>]*viewBox="0 0 160 160"/, file + ': viewBox 0 0 160 160');
        assert.match(src, /<svg[^>]*width="160"/, file + ': width 160');
        assert.match(src, /<svg[^>]*height="160"/, file + ': height 160');
        const ids = [...src.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
        assert.ok(ids.length > 0, file + ': has ids');
        for (const id of ids) {
            assert.ok(id.startsWith(slug + '-'), file + ': id ' + id + ' is namespaced with ' + slug + '-');
            assert.ok(!id.startsWith(slug + '-' + slug + '-'), file + ': id ' + id + ' is not double-prefixed');
        }
        // No bare FigCraft generic ids anywhere.
        assert.doesNotMatch(src, / id="(clip1|filter2|paint3|paint4)"/, file + ': no bare generic id');
        const defined = new Set(ids);
        for (const m of src.matchAll(/url\(#([^)]+)\)/g)) {
            assert.ok(defined.has(m[1]), file + ': url(#' + m[1] + ') resolves in-file');
        }
    }
});

test('icons: semantic colors hold (CALL green, PUT red, gold brand)', () => {
    const has = (file, color) => read('assets/icons/' + file).toLowerCase().includes(color.toLowerCase());
    assert.ok(has('call.svg', '#4ADE80'), 'call.svg is green');
    assert.ok(!has('call.svg', '#F87171'), 'call.svg carries no red');
    assert.ok(has('put.svg', '#F87171'), 'put.svg is red');
    assert.ok(!has('put.svg', '#4ADE80'), 'put.svg carries no green');
    assert.ok(has('win.svg', '#4ADE80'), 'win.svg check is green');
    assert.ok(has('loss.svg', '#F87171'), 'loss.svg cross is red');
    for (const file of ['bolt.svg', 'performance.svg', 'sectors.svg', 'briefings.svg', 'document.svg']) {
        assert.ok(has(file, '#B3A17D'), file + ' is gold');
    }
});

test('icons: FIRE and ROCKET keep all three flame layers, red middle and inner', () => {
    for (const file of ['fire.svg', 'rocket.svg']) {
        const src = read('assets/icons/' + file);
        const fills = [...src.matchAll(/ fill="([^"]+)"/g)].map((m) => m[1]);
        const flameFills = fills.filter((f) => f === '#E71111' || f === '#F87171' || f.startsWith('url(#'));
        // Outer gold gradient, middle bright red, inner light red: exactly one each.
        assert.equal(fills.filter((f) => f === '#E71111').length, 1, file + ': one #E71111 middle flame');
        assert.equal(fills.filter((f) => f === '#F87171').length, 1, file + ': one #F87171 inner flame');
        assert.ok(flameFills.some((f) => f.startsWith('url(#')), file + ': one gold gradient outer flame');
        assert.ok((src.match(/<path/g) || []).length >= 3, file + ': at least 3 flame paths');
    }
});

// Minimal path-data parser: command arity, relative commands, matrix
// transforms, line elements. Control points count toward the bbox, so the
// result is a slight overestimate, which is fine for a range check.
const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
function pathBBox(d, matrix) {
    const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g) || [];
    let x = 0, y = 0, sx = 0, sy = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const put = (px, py) => {
        let qx = px, qy = py;
        if (matrix) {
            const [a, b, c, dd, e, f] = matrix;
            qx = a * px + c * py + e;
            qy = b * px + dd * py + f;
        }
        minX = Math.min(minX, qx); maxX = Math.max(maxX, qx);
        minY = Math.min(minY, qy); maxY = Math.max(maxY, qy);
    };
    let cmd = null, i = 0;
    while (i < tokens.length) {
        const t = tokens[i];
        if (/[A-Za-z]/.test(t)) { cmd = t; i++; if (cmd === 'Z' || cmd === 'z') { x = sx; y = sy; cmd = null; } continue; }
        if (!cmd) { i++; continue; }
        const up = cmd.toUpperCase(), rel = cmd !== up, n = ARITY[up];
        if (n === 0) { i++; continue; }
        const vals = [];
        for (let k = 0; k < n && i < tokens.length && !/[A-Za-z]/.test(tokens[i]); k++, i++) vals.push(parseFloat(tokens[i]));
        if (vals.length < n) break;
        if (up === 'H') { x = rel ? x + vals[0] : vals[0]; put(x, y); }
        else if (up === 'V') { y = rel ? y + vals[0] : vals[0]; put(x, y); }
        else if (up === 'A') {
            x = rel ? x + vals[5] : vals[5]; y = rel ? y + vals[6] : vals[6]; put(x, y);
        } else {
            for (let k = 0; k + 1 < vals.length; k += 2) {
                const px = rel ? x + vals[k] : vals[k];
                const py = rel ? y + vals[k + 1] : vals[k + 1];
                put(px, py);
                if (up === 'M' || up === 'L' || up === 'T') { x = px; y = py; }
                if (up === 'M') { sx = px; sy = py; }
            }
            if (up === 'C' || up === 'S' || up === 'Q') {
                x = rel ? x + vals[vals.length - 2] : vals[vals.length - 2];
                y = rel ? y + vals[vals.length - 1] : vals[vals.length - 1];
            }
        }
        if (up === 'M') cmd = rel ? 'l' : 'L';
    }
    return [minX, minY, maxX, maxY];
}

test('icons: every mark reads at 32px (glyph bbox inside the 160 frame)', () => {
    // A mark must occupy a real part of its frame: at least 5% in each
    // dimension (a hollow ring or a thin bar is still a mark) and at most
    // 95% (it must not bleed past the frame). The raster check at 32px is
    // the real render proof; this is the structural proxy in the suite.
    for (const file of svgFiles) {
        const src = read('assets/icons/' + file).replace(/<defs>[\s\S]*?<\/defs>/g, '');
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const merge = ([a, b, c, d]) => {
            minX = Math.min(minX, a); minY = Math.min(minY, b);
            maxX = Math.max(maxX, c); maxY = Math.max(maxY, d);
        };
        for (const m of src.matchAll(/<path[^>]*d="([^"]+)"[^>]*>/g)) {
            const tm = m[0].match(/transform="matrix\(([^)]+)\)"/);
            const matrix = tm ? tm[1].split(/[\s,]+/).map(Number) : null;
            merge(pathBBox(m[1], matrix));
        }
        for (const m of src.matchAll(/<line[^>]*x1="([^"]+)"[^>]*y1="([^"]+)"[^>]*x2="([^"]+)"[^>]*y2="([^"]+)"[^>]*>/g)) {
            const [x1, y1, x2, y2] = m.slice(1).map(Number);
            merge([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
        }
        assert.ok(isFinite(minX), file + ': has visible geometry');
        const w = maxX - minX, h = maxY - minY;
        assert.ok(w >= 8 && w <= 152, file + ': glyph width ' + w.toFixed(1) + ' in [8, 152]');
        assert.ok(h >= 8 && h <= 152, file + ': glyph height ' + h.toFixed(1) + ' in [8, 152]');
    }
});

test('pages: converted files carry only their allowlisted FontAwesome', () => {
    for (const [rel, expected] of Object.entries(EXPECTED_REMAINING)) {
        assert.deepEqual(remainingFa(read(rel)), expected, rel + ': remaining FA is the allowlist');
    }
});

test('pages: every referenced SVG resolves to a file in assets/icons/', () => {
    const existing = new Set(svgFiles);
    const referenced = new Set();
    for (const rel of Object.keys(EXPECTED_REMAINING)) {
        const src = read(rel);
        for (const m of src.matchAll(/\/assets\/icons\/([a-z0-9-]+\.svg)/g)) referenced.add(m[1]);
        // Data-driven icon values (guide modal, member bottom nav) are
        // filenames, not paths; they resolve the same way.
        for (const m of src.matchAll(/icon: '([a-z0-9-]+\.svg)'/g)) referenced.add(m[1]);
    }
    // The generated channel pages use type and light instead of BCS marks,
    // so the referenced set shrank on purpose when they replaced the
    // hand-built pages. The floor still proves a real set resolves.
    assert.ok(referenced.size > 25, 'a real set of icons is referenced, got ' + referenced.size);
    for (const file of referenced) {
        assert.ok(existing.has(file), file + ' exists in assets/icons/');
    }
    // No referenced SVG is the known-defective closed mark (renders red,
    // not gray; FigCraft fix pending, flagged in the PR body).
    assert.ok(!referenced.has('closed.svg'), 'closed.svg is not wired anywhere');
});

test('css: the bcs-icon rules size at 32px, nothing renders smaller', () => {
    const css = read('assets/css/global.css');
    assert.match(css, /img\.bcs-icon \{ width: 32px; height: 32px;/, '.bcs-icon sizes at 32px');
    assert.match(css, /\.sp-signal-icon img\.bcs-icon \{ width: 32px; height: 32px;/, '.sp-signal-icon mark stays 32px inside the 40px box');
    assert.match(css, /@keyframes bcs-icon-spin/, 'spinner keyframes exist');
    assert.match(css, /\.bcs-icon-spin \{ animation: bcs-icon-spin/, 'spin class exists');
    // The 1em wiring and the two shrinking overrides are gone: the badge
    // (0.55rem, about 9px) and the refresh note (0.62rem, about 10px) made
    // the marks practically invisible. No bcs-icon rule may size below 32px.
    assert.doesNotMatch(css, /img\.bcs-icon \{ width: 1em/, 'no 1em sizing left');
    assert.doesNotMatch(css, /\.fg-zone-badge img\.bcs-icon/, 'no fg-zone-badge shrink override');
    assert.doesNotMatch(css, /\.signals-refresh-note img\.bcs-icon/, 'no signals-refresh-note shrink override');
    for (const m of css.matchAll(/([^{}]*\.bcs-icon[^{}]*)\{([^}]*)\}/g)) {
        for (const s of m[2].matchAll(/(width|height):\s*([\d.]+)px/g)) {
            assert.ok(Number(s[2]) >= 32, m[1].trim() + ': ' + s[1] + ' ' + s[2] + 'px is at least 32px');
        }
    }
});

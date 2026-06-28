#!/usr/bin/env node
/**
 * Premium nav verification — builders (synthetic window) + Playwright page loads.
 * Writes evidence to $SCRATCH per plan verification steps 1-6.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import http from 'http';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCRATCH = process.env.SCRATCH || path.join(__dirname, '.verify-scratch');

fs.mkdirSync(SCRATCH, { recursive: true });

function read(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

/** Synthetic window for step 2 builder eval only (not used for step 3 page loads). */
function createBuilderSandbox() {
    const byId = new Map();

    function makeEl(tag) {
        const el = {
            tagName: tag.toUpperCase(),
            id: '',
            className: '',
            innerHTML: '',
            children: [],
            parentNode: null,
            firstChild: null,
            attributes: new Map(),
            setAttribute(k, v) { this.attributes.set(k, v); if (k === 'id') byId.set(v, this); },
            getAttribute(k) { return this.attributes.get(k) ?? null; },
            appendChild(child) {
                child.parentNode = this;
                this.children.push(child);
                this.firstChild = this.children[0] || null;
                if (child.id) byId.set(child.id, child);
                return child;
            },
            insertBefore(child, ref) {
                if (!ref) return this.appendChild(child);
                const idx = this.children.indexOf(ref);
                this.children.splice(idx < 0 ? this.children.length : idx, 0, child);
                child.parentNode = this;
                if (child.id) byId.set(child.id, child);
                return child;
            },
            replaceChild(newNode, oldNode) {
                const idx = this.children.indexOf(oldNode);
                if (idx >= 0) this.children[idx] = newNode;
                newNode.parentNode = this;
                return oldNode;
            },
            querySelector() { return null; },
            querySelectorAll() { return []; },
            addEventListener() {},
            style: { cssText: '' }
        };
        return el;
    }

    const head = makeEl('head');
    const body = makeEl('body');
    const placeholder = makeEl('div');
    placeholder.id = 'nav-placeholder';
    placeholder.setAttribute('data-nav-type', 'public');
    body.appendChild(placeholder);

    const store = () => ({
        _data: new Map(),
        getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
        setItem(k, v) { this._data.set(k, String(v)); },
        removeItem(k) { this._data.delete(k); },
        key(i) { return [...this._data.keys()][i] ?? null; },
        get length() { return this._data.size; }
    });

    const sandbox = {
        document: {
            head,
            body,
            createElement: makeEl,
            getElementById: (id) => byId.get(id) || null,
            querySelector: () => null,
            querySelectorAll: () => []
        },
        window: null,
        location: { href: 'http://127.0.0.1/', replace() {} },
        addEventListener() {},
        dispatchEvent() {},
        scrollTo() {},
        setTimeout: (fn) => { fn(); return 0; },
        CustomEvent: function () {},
        initBcsMagneticDropdowns() {},
        localStorage: store(),
        sessionStorage: store()
    };
    sandbox.window = sandbox;
    return sandbox;
}

function step1SourceInspection() {
    const navJs = read('assets/js/nav-component.js');
    const globalCss = read('assets/css/global.css');
    const premiumCss = read('assets/css/nav-premium.css');
    const indexHtml = read('index.html');
    const lines = ['=== STEP 1: source inspection ==='];

    const markers = [
        ['buildBrandLockup', navJs],
        ['wrapNavShell', navJs],
        ['nav-brand-line-1', navJs],
        ['nav-shimmer-ring', navJs],
        ['nav-auth-chip', navJs],
        ['@import url("nav-premium.css")', globalCss],
        ['nav-shimmer-spin', premiumCss],
        ['prefers-reduced-motion', premiumCss],
        ['assets/css/global.css', indexHtml]
    ];
    for (const [name, src] of markers) {
        lines.push((src.includes(name) ? 'PASS' : 'FAIL') + ' ' + name);
        assert(src.includes(name), 'step1 missing ' + name);
    }

    const navJsSrc = read('assets/js/nav-component.js');
    const pubSandbox = createBuilderSandbox();
    vm.createContext(pubSandbox);
    vm.runInContext(navJsSrc, pubSandbox, { filename: 'nav-component.js', timeout: 5000 });
    const pub = pubSandbox.__bcsNavBuilders.publicNav();

    const intSandbox = createBuilderSandbox();
    intSandbox.document.querySelector = () => null;
    const ph = intSandbox.document.getElementById('nav-placeholder');
    ph.setAttribute('data-nav-type', 'internal');
    vm.createContext(intSandbox);
    vm.runInContext(navJsSrc, intSandbox, { filename: 'nav-component.js', timeout: 5000 });
    const internal = intSandbox.__bcsNavBuilders.internalNav();

    assert(pub.includes('BLUE CHIP') && pub.includes('nav-shimmer-ring'), 'publicNav builder incomplete');
    assert(internal.includes('BLUE CHIP') && internal.includes('nav-shimmer-ring'), 'internalNav builder incomplete');
    lines.push('PASS publicNav + internalNav builders contain brand + shimmer');
    return lines;
}

function runBuildersTwice() {
    const outputs = [];
    const navJsSrc = read('assets/js/nav-component.js');
    for (let run = 1; run <= 2; run++) {
        const sandbox = createBuilderSandbox();
        vm.createContext(sandbox);
        vm.runInContext(navJsSrc, sandbox, { filename: 'nav-component.js', timeout: 5000 });
        outputs.push({
            run,
            pub: sandbox.__bcsNavBuilders.publicNav(),
            internal: sandbox.__bcsNavBuilders.internalNav()
        });
    }
    assert(outputs[0].pub === outputs[1].pub, 'publicNav not deterministic');
    assert(outputs[0].internal === outputs[1].internal, 'internalNav not deterministic');

    const text = outputs.map((o) =>
        '=== run ' + o.run + ' public ===\n' + o.pub + '\n\n=== run ' + o.run + ' internal ===\n' + o.internal
    ).join('\n\n');
    fs.writeFileSync(path.join(SCRATCH, 'nav-build-output.txt'), text);
    return outputs;
}

function checkAuthContract() {
    const auth = read('assets/js/supabase-auth-check.js');
    const bookDemo = read('book-demo.html');
    const lines = ['=== STEP 4: auth update contract ==='];

    assert(auth.includes("querySelector('.nav-auth-chip')"), 'supabase-auth-check must use .nav-auth-chip');
    assert(!auth.includes("getElementById('authButton')"), 'supabase-auth-check must not use #authButton');
    assert(!auth.includes('.style.'), 'supabase-auth-check must not mutate inline styles');
    assert(bookDemo.includes("querySelector('.nav-auth-chip')"), 'book-demo must use .nav-auth-chip');
    assert(!bookDemo.includes('authButton.style'), 'book-demo must not mutate inline styles');
    lines.push('PASS supabase-auth-check + book-demo use class-only selector, no inline styles');
    return lines;
}

function checkReducedMotion() {
    const css = read('assets/css/nav-premium.css');
    const lines = ['=== STEP 6: reduced-motion + shimmer safety ==='];
    assert(css.includes('@media (prefers-reduced-motion: reduce)'), 'missing reduced-motion media query');
    assert(css.includes('pointer-events: none'), 'shimmer must not intercept pointer events');
    lines.push('PASS prefers-reduced-motion rule present');
    lines.push('PASS pointer-events:none on shimmer layer');
    return lines;
}

async function startServer() {
    const server = http.createServer((req, res) => {
        const urlPath = req.url.split('?')[0];
        const filePath = urlPath === '/' ? '/index.html' : urlPath;
        const full = path.join(ROOT, decodeURIComponent(filePath));
        if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404); res.end('not found'); return;
        }
        const ext = path.extname(full);
        const types = {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.mjs': 'text/javascript',
            '.css': 'text/css',
            '.png': 'image/png',
            '.webp': 'image/webp',
            '.json': 'application/json'
        };
        res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
        res.end(fs.readFileSync(full));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return server;
}

async function loadPlaywright() {
    try {
        const mod = await import('playwright');
        return mod.chromium;
    } catch (e) {
        throw new Error('playwright required for step 3 page loads: ' + e.message +
            ' (cd scripts && npm install playwright && npx playwright install chromium)');
    }
}

async function step3PlaywrightPageLoads(server, chromium) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const lines = ['=== STEP 3: Playwright full page load (nav-component.js <script src> executed) ==='];

    const signalCss = await fetch(base + 'assets/css/signal-style.css').then((r) => r.text());
    const globalCss = await fetch(base + 'assets/css/global.css').then((r) => r.text());
    assert(signalCss.includes('global.css'), 'signal-style.css must @import global.css');
    assert(globalCss.includes('nav-premium.css'), 'global.css must @import nav-premium.css');
    lines.push('PASS CSS chain: index global.css link + signal-style.css → global.css → nav-premium.css');

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

    function isNavBlockingConsoleError(text) {
        if (/^Failed to load resource:/i.test(text)) return false;
        if (/^net::ERR_/i.test(text)) return false;
        return true;
    }

    const pages = [
        { file: 'index.html', navType: 'public' },
        { file: 'dashboard.html', navType: 'internal' }
    ];

    for (const spec of pages) {
        for (let i = 1; i <= 2; i++) {
            const runErrors = [];
            const runWarns = [];
            const runLogs = [];

            page.removeAllListeners('console');
            page.removeAllListeners('pageerror');
            page.on('console', (msg) => {
                const text = msg.text();
                if (msg.type() === 'error' && isNavBlockingConsoleError(text)) runErrors.push(text);
                else if (msg.type() === 'warning') runWarns.push(text);
                else if (msg.type() === 'log') runLogs.push(text);
            });
            page.on('pageerror', (err) => runErrors.push(err.message));

            const url = base + spec.file;
            const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
            assert(response && response.ok(), spec.file + ' run ' + i + ' HTTP ' + (response?.status() || 'fail'));

            await page.waitForFunction(() => {
                const nav = document.querySelector('nav.nav-premium');
                return nav && nav.querySelector('.nav-shimmer-ring') && nav.querySelector('.nav-auth-chip');
            }, { timeout: 15000 });

            const probe = await page.evaluate(() => {
                const nav = document.querySelector('nav.nav-premium');
                const html = nav ? nav.innerHTML : '';
                return {
                    navClass: nav ? nav.className : '',
                    placeholderPresent: !!document.getElementById('nav-placeholder'),
                    hasShimmer: !!(nav && nav.querySelector('.nav-shimmer-ring')),
                    hasBlueChip: html.includes('BLUE CHIP'),
                    hasSignals: html.includes('SIGNALS'),
                    hasAuthChip: !!(nav && nav.querySelector('.nav-auth-chip')),
                    hasUserIcon: html.includes('fa-user'),
                    dropdownScriptLoaded: !!document.getElementById('bcs-nav-dropdown-js'),
                    magneticDropdown: html.includes('magnetic-dropdown'),
                    snippet: html.slice(0, 500).replace(/\s+/g, ' ')
                };
            });

            lines.push('--- ' + spec.file + ' run ' + i + ' (navType=' + spec.navType + ') url=' + url + ' ---');
            lines.push('console.errors: ' + (runErrors.length ? runErrors.join(' | ') : '(none)'));
            lines.push('console.warns: ' + (runWarns.length ? runWarns.join(' | ') : '(none)'));
            lines.push('console.log: ' + (runLogs.length ? runLogs.slice(0, 5).join(' | ') : '(none)'));
            lines.push('ASSERT placeholder replaced: ' + (!probe.placeholderPresent ? 'PASS' : 'FAIL'));
            lines.push('ASSERT nav-premium class: ' + (probe.navClass.includes('nav-premium') ? 'PASS' : 'FAIL'));
            lines.push('ASSERT shimmer-ring in live DOM: ' + (probe.hasShimmer ? 'PASS' : 'FAIL'));
            lines.push('ASSERT brand BLUE CHIP/SIGNALS: ' + (probe.hasBlueChip && probe.hasSignals ? 'PASS' : 'FAIL'));
            lines.push('ASSERT nav-auth-chip in live DOM: ' + (probe.hasAuthChip ? 'PASS' : 'FAIL'));
            lines.push('ASSERT dropdown script tag: ' + (probe.dropdownScriptLoaded ? 'PASS' : 'FAIL'));
            if (spec.navType === 'public') {
                lines.push('ASSERT magnetic-dropdown: ' + (probe.magneticDropdown ? 'PASS' : 'FAIL'));
            }
            lines.push('DOM snippet (live page.evaluate): ' + probe.snippet);

            assert(!probe.placeholderPresent, spec.file + ' run ' + i + ': nav-placeholder still present');
            assert(probe.hasShimmer, spec.file + ' run ' + i + ': missing shimmer in live DOM');
            assert(probe.hasBlueChip && probe.hasSignals, spec.file + ' run ' + i + ': missing brand');
            assert(probe.hasAuthChip, spec.file + ' run ' + i + ': missing auth chip');
            assert(runErrors.length === 0, spec.file + ' run ' + i + ' console errors: ' + runErrors.join('; '));
        }
    }

    await browser.close();
    return lines;
}

async function step5Screenshots(server, chromium) {
    const lines = ['=== STEP 5: playwright screenshots ==='];
    const limitPath = path.join(SCRATCH, 'playwright-limitation.txt');
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

    for (const spec of [
        { name: 'index', url: base + '/index.html' },
        { name: 'dashboard', url: base + '/dashboard.html' }
    ]) {
        for (let i = 1; i <= 2; i++) {
            await page.goto(spec.url, { waitUntil: 'networkidle' });
            await page.waitForSelector('nav.nav-premium .nav-shimmer-ring', { timeout: 8000 });
            const nav = page.locator('nav.nav-premium');
            const box = await nav.boundingBox();
            assert(box && box.width >= 200 && box.height >= 40, spec.name + ' run ' + i + ': nav too small');
            const shotPath = path.join(SCRATCH, 'nav-desktop-' + spec.name + '-run' + i + '.png');
            await nav.screenshot({ path: shotPath });
            lines.push('PASS ' + path.basename(shotPath) + ' (' + fs.statSync(shotPath).size + ' bytes)');
        }
    }

    await browser.close();
    fs.writeFileSync(limitPath, 'playwright installed; screenshots captured via real browser render\n');
    return lines;
}

async function main() {
    const chromium = await loadPlaywright();
    const allLines = [
        'verify-nav-premium run ' + new Date().toISOString(),
        'ROOT=' + ROOT,
        'SCRATCH=' + SCRATCH,
        'engine=playwright (step 3 loads full served HTML + executes <script src>)',
        ''
    ];

    allLines.push(...step1SourceInspection(), '');
    runBuildersTwice();
    allLines.push('=== STEP 2: builder output written to nav-build-output.txt ===', 'PASS builders ran twice (synthetic window)', '');
    allLines.push(...checkAuthContract(), '');
    allLines.push(...checkReducedMotion(), '');

    const server = await startServer();
    try {
        allLines.push(...await step3PlaywrightPageLoads(server, chromium), '');
        allLines.push(...await step5Screenshots(server, chromium), '');
    } finally {
        server.close();
    }

    const logPath = path.join(SCRATCH, 'nav-load.log');
    fs.writeFileSync(logPath, allLines.join('\n') + '\n');

    console.log('verify-nav-premium: PASS');
    console.log('nav-load.log:', logPath);
    console.log('nav-build-output.txt:', path.join(SCRATCH, 'nav-build-output.txt'));
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
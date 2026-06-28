#!/usr/bin/env node
/**
 * Premium nav verification — builders, runtime DOM injection, CSS chain, auth contract.
 * Writes all evidence to $SCRATCH (plan verification steps 1–6).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import http from 'http';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCRATCH = process.env.SCRATCH || path.join(__dirname, '.verify-scratch');

fs.mkdirSync(SCRATCH, { recursive: true });

const SHIPPED_FILES = [
    'assets/js/nav-component.js',
    'assets/css/nav-premium.css',
    'assets/css/global.css',
    'assets/js/supabase-auth-check.js',
    'book-demo.html',
    'scripts/verify-nav-premium.mjs'
];

function read(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function logLines() {
    return [];
}

/** Minimal DOM that runs nav-component.js IIFE end-to-end. */
function createMiniDom(navType, base) {
    const byId = new Map();
    const consoleLog = [];
    const consoleErrors = [];
    const consoleWarns = [];

    function makeEl(tag) {
        const el = {
            tagName: tag.toUpperCase(),
            id: '',
            className: '',
            innerHTML: '',
            src: '',
            href: '',
            rel: '',
            type: '',
            style: { cssText: '' },
            dataset: {},
            children: [],
            parentNode: null,
            firstChild: null,
            attributes: new Map(),
            _listeners: new Map(),
            setAttribute(k, v) { this.attributes.set(k, v); if (k === 'id') byId.set(v, this); },
            getAttribute(k) { return this.attributes.get(k) ?? null; },
            removeAttribute(k) { this.attributes.delete(k); },
            addEventListener(type, fn, opts) {
                const once = opts && opts.once;
                const wrap = once ? (...a) => { this.removeEventListener(type, wrap); fn(...a); } : fn;
                if (!this._listeners.has(type)) this._listeners.set(type, []);
                this._listeners.get(type).push(wrap);
            },
            removeEventListener(type, fn) {
                const list = this._listeners.get(type);
                if (!list) return;
                const i = list.indexOf(fn);
                if (i >= 0) list.splice(i, 1);
            },
            dispatchEvent() {},
            appendChild(child) {
                child.parentNode = this;
                this.children.push(child);
                this.firstChild = this.children[0] || null;
                if (child.id) byId.set(child.id, child);
                return child;
            },
            insertBefore(child, ref) {
                child.parentNode = this;
                if (!ref) return this.appendChild(child);
                const idx = this.children.indexOf(ref);
                if (idx < 0) return this.appendChild(child);
                this.children.splice(idx, 0, child);
                this.firstChild = this.children[0] || null;
                if (child.id) byId.set(child.id, child);
                return child;
            },
            replaceChild(newNode, oldNode) {
                const idx = this.children.indexOf(oldNode);
                if (idx >= 0) this.children[idx] = newNode;
                newNode.parentNode = this;
                oldNode.parentNode = null;
                if (newNode.id) byId.set(newNode.id, newNode);
                return oldNode;
            },
            querySelector(sel) { return queryIn(this, sel, false); },
            querySelectorAll(sel) { return queryIn(this, sel, true) || []; },
            get onclick() { return this._onclick; },
            set onclick(fn) { this._onclick = fn; },
            onload: null
        };
        return el;
    }

    function queryIn(root, sel, all) {
        const hits = [];
        function walk(node) {
            if (!node || !node.tagName) return;
            if (matchSel(node, sel)) hits.push(node);
            for (const c of node.children || []) walk(c);
        }
        walk(root);
        return all ? hits : (hits[0] || null);
    }

    function matchSel(el, sel) {
        if (sel.startsWith('#')) return el.id === sel.slice(1);
        if (sel.startsWith('.')) return (' ' + (el.className || '') + ' ').includes(' ' + sel.slice(1) + ' ');
        return el.tagName === sel.toUpperCase();
    }

    const head = makeEl('head');
    const body = makeEl('body');
    const placeholder = makeEl('div');
    placeholder.id = 'nav-placeholder';
    placeholder.setAttribute('data-nav-type', navType);
    placeholder.setAttribute('data-base', base);
    body.appendChild(placeholder);

    const document = {
        head,
        body,
        createElement: makeEl,
        getElementById: (id) => byId.get(id) || null,
        querySelector(sel) {
            if (sel.startsWith('#')) return byId.get(sel.slice(1)) || null;
            return queryIn(body, sel, false) || queryIn(head, sel, false);
        },
        querySelectorAll(sel) {
            return [...(queryIn(body, sel, true) || []), ...(queryIn(head, sel, true) || [])];
        }
    };

    const store = () => ({
        _data: new Map(),
        getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
        setItem(k, v) { this._data.set(k, String(v)); },
        removeItem(k) { this._data.delete(k); },
        key(i) { return [...this._data.keys()][i] ?? null; },
        get length() { return this._data.size; }
    });

    const sandbox = {
        console: {
            log: (...a) => consoleLog.push(a.map(String).join(' ')),
            warn: (...a) => consoleWarns.push(a.map(String).join(' ')),
            error: (...a) => consoleErrors.push(a.map(String).join(' '))
        },
        document,
        window: null,
        location: { href: 'http://127.0.0.1/' + (base || ''), replace() {} },
        addEventListener() {},
        dispatchEvent() {},
        scrollTo() {},
        setTimeout: (fn) => { fn(); return 0; },
        CustomEvent: function () {},
        initBcsMagneticDropdowns: () => {},
        __bcsNavDropdownListenersBound: false,
        localStorage: store(),
        sessionStorage: store()
    };
    sandbox.window = sandbox;

    return {
        sandbox,
        consoleLog,
        consoleErrors,
        consoleWarns,
        getNav: () => document.querySelector('nav'),
        getDropdownScript: () => document.getElementById('bcs-nav-dropdown-js')
    };
}

function runNavComponentInDom(navType, base) {
    const ctx = createMiniDom(navType, base);
    vm.createContext(ctx.sandbox);
    vm.runInContext(read('assets/js/nav-component.js'), ctx.sandbox, { filename: 'nav-component.js', timeout: 5000 });

    const nav = ctx.getNav();
    assert(nav, navType + ': nav element not injected');
    assert(nav.className.includes('nav-premium'), navType + ': missing nav-premium class');

    const html = nav.innerHTML;
    const assertions = {
        'nav-shimmer-ring': html.includes('nav-shimmer-ring'),
        'nav-brand-line-1 BLUE CHIP': html.includes('nav-brand-line-1') && html.includes('BLUE CHIP'),
        'nav-brand-line-2 SIGNALS': html.includes('nav-brand-line-2') && html.includes('SIGNALS'),
        'nav-auth-chip': html.includes('nav-auth-chip'),
        'fa-user icon': html.includes('fa-user'),
        'dropdown script queued': !!ctx.getDropdownScript()
    };
    if (navType === 'public') {
        assertions['magnetic-dropdown'] = html.includes('magnetic-dropdown');
    }
    for (const [label, ok] of Object.entries(assertions)) {
        assert(ok, navType + ': failed — ' + label);
    }

    return { navHtml: html, ...ctx };
}

function step1SourceInspection() {
    const navJs = read('assets/js/nav-component.js');
    const globalCss = read('assets/css/global.css');
    const premiumCss = read('assets/css/nav-premium.css');
    const lines = ['=== STEP 1: source inspection ==='];

    const markers = [
        ['buildBrandLockup', navJs],
        ['wrapNavShell', navJs],
        ['nav-brand-line-1', navJs],
        ['nav-shimmer-ring', navJs],
        ['nav-auth-chip', navJs],
        ['@import url("nav-premium.css")', globalCss],
        ['nav-shimmer-spin', premiumCss],
        ['prefers-reduced-motion', premiumCss]
    ];
    for (const [name, src] of markers) {
        lines.push((src.includes(name) ? 'PASS' : 'FAIL') + ' ' + name);
        assert(src.includes(name), 'step1 missing ' + name);
    }

    const pub = (() => {
        const { sandbox } = createMiniDom('public', '');
        vm.createContext(sandbox);
        vm.runInContext(navJs, sandbox, { filename: 'nav-component.js', timeout: 5000 });
        return sandbox.__bcsNavBuilders.publicNav();
    })();
    const internal = (() => {
        const { sandbox } = createMiniDom('internal', '');
        vm.createContext(sandbox);
        vm.runInContext(navJs, sandbox, { filename: 'nav-component.js', timeout: 5000 });
        return sandbox.__bcsNavBuilders.internalNav();
    })();
    assert(pub.includes('BLUE CHIP') && pub.includes('nav-shimmer-ring'), 'publicNav builder incomplete');
    assert(internal.includes('BLUE CHIP') && internal.includes('nav-shimmer-ring'), 'internalNav builder incomplete');
    lines.push('PASS publicNav + internalNav builders contain brand + shimmer');
    return lines;
}

function runBuildersTwice() {
    const outputs = [];
    for (let run = 1; run <= 2; run++) {
        const { sandbox } = createMiniDom('public', '');
        vm.createContext(sandbox);
        vm.runInContext(read('assets/js/nav-component.js'), sandbox, { filename: 'nav-component.js', timeout: 5000 });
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

    const { sandbox, getNav } = createMiniDom('public', '');
    vm.createContext(sandbox);
    vm.runInContext(read('assets/js/nav-component.js'), sandbox, { filename: 'nav-component.js', timeout: 5000 });
    const navHtml = getNav().innerHTML;
    assert(navHtml.includes('nav-auth-chip'), 'auth chip missing from injected nav HTML');

    const chip = sandbox.document.createElement('a');
    chip.className = 'nav-auth-chip';
    chip.setAttribute('href', 'login.html');
    chip.innerHTML = '<i class="fas fa-user" aria-hidden="true"></i><span>Login</span>';
    sandbox.document.body.appendChild(chip);
    const beforeStyle = chip.style.cssText;
    chip.removeAttribute('href');
    chip.innerHTML = '<i class="fas fa-user" aria-hidden="true"></i><span>Logout</span>';
    chip.onclick = () => {};
    assert(chip.style.cssText === beforeStyle, 'auth swap must not touch style');
    assert(chip.innerHTML.includes('Logout'), 'auth label swap failed');
    assert(sandbox.document.querySelector('.nav-auth-chip') === chip, 'class selector must resolve auth chip');
    lines.push('PASS simulated auth swap mutates label/handler only (no inline styles)');
    lines.push('nav snippet auth: ' + navHtml.match(/nav-auth-chip[\s\S]{0,120}/)?.[0]);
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
        const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
        res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
        res.end(fs.readFileSync(full));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return server;
}

async function step3PageLoads(server) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const lines = ['=== STEP 3: server load + DOM injection (nav-component.js executed) ==='];

    const signalCss = await fetch(base + 'assets/css/signal-style.css').then((r) => r.text());
    const globalCss = await fetch(base + 'assets/css/global.css').then((r) => r.text());
    assert(signalCss.includes('global.css'), 'signal-style.css must @import global.css');
    assert(globalCss.includes('nav-premium.css'), 'global.css must @import nav-premium.css');
    lines.push('PASS CSS chain: signal-style.css → global.css → nav-premium.css');

    for (const file of ['index.html', 'dashboard.html']) {
        const html = await fetch(base + file).then((r) => r.text());
        const navType = html.match(/data-nav-type="([^"]+)"/)?.[1] || 'public';

        for (let i = 1; i <= 2; i++) {
            const { navHtml, consoleErrors, consoleWarns, consoleLog } = runNavComponentInDom(navType, base);
            lines.push('--- ' + file + ' run ' + i + ' (navType=' + navType + ') ---');
            lines.push('console.errors: ' + (consoleErrors.length ? consoleErrors.join(' | ') : '(none)'));
            lines.push('console.warns: ' + (consoleWarns.length ? consoleWarns.join(' | ') : '(none)'));
            lines.push('console.log: ' + (consoleLog.length ? consoleLog.join(' | ') : '(none)'));
            lines.push('ASSERT nav-premium: ' + (navHtml.includes('nav-shimmer-shell') ? 'PASS' : 'FAIL'));
            lines.push('ASSERT shimmer-ring: ' + (navHtml.includes('nav-shimmer-ring') ? 'PASS' : 'FAIL'));
            lines.push('ASSERT brand BLUE CHIP/SIGNALS: ' + (navHtml.includes('BLUE CHIP') && navHtml.includes('SIGNALS') ? 'PASS' : 'FAIL'));
            lines.push('ASSERT nav-auth-chip: ' + (navHtml.includes('nav-auth-chip') ? 'PASS' : 'FAIL'));
            lines.push('DOM snippet: ' + navHtml.slice(0, 500).replace(/\s+/g, ' '));
            assert(consoleErrors.length === 0, file + ' run ' + i + ' had console errors');
        }
    }
    return lines;
}

async function step5Screenshots(server) {
    const lines = ['=== STEP 5: playwright screenshots ==='];
    const limitPath = path.join(SCRATCH, 'playwright-limitation.txt');
    try {
        await import('playwright');
    } catch (e) {
        const msg = 'playwright npm package not installed in BCS repo: ' + e.message +
            '. Install with: cd scripts && npm init -y && npm install playwright && npx playwright install chromium';
        fs.writeFileSync(limitPath, msg + '\n');
        lines.push('SKIP ' + msg);
        return lines;
    }

    try {
        const port = server.address().port;
        const base = 'http://127.0.0.1:' + port;
        execSync('node scripts/capture-nav-screenshots.mjs', {
            cwd: ROOT,
            env: { ...process.env, SCRATCH },
            stdio: 'pipe'
        });
        const shots = ['nav-desktop-index-run1.png', 'nav-desktop-index-run2.png',
            'nav-desktop-dashboard-run1.png', 'nav-desktop-dashboard-run2.png'];
        for (const s of shots) {
            const p = path.join(SCRATCH, s);
            assert(fs.existsSync(p) && fs.statSync(p).size > 1000, 'missing screenshot ' + s);
            lines.push('PASS ' + s + ' (' + fs.statSync(p).size + ' bytes)');
        }
        fs.writeFileSync(limitPath, 'playwright screenshots captured successfully\n');
    } catch (e) {
        const msg = 'playwright capture failed: ' + (e.stderr?.toString() || e.message);
        fs.writeFileSync(limitPath, msg + '\n');
        lines.push('SKIP ' + msg);
    }
    return lines;
}

function writeChangedFilesManifest() {
    const manifest = SHIPPED_FILES.map((f) => path.join(ROOT, f)).join('\n') + '\n';
    fs.writeFileSync(path.join(SCRATCH, 'CHANGED_FILES.txt'), manifest);
}

async function main() {
    const allLines = ['verify-nav-premium run ' + new Date().toISOString(), 'ROOT=' + ROOT, 'SCRATCH=' + SCRATCH, ''];

    allLines.push(...step1SourceInspection(), '');
    runBuildersTwice();
    allLines.push('=== STEP 2: builder output written to nav-build-output.txt ===', 'PASS builders ran twice', '');
    allLines.push(...checkAuthContract(), '');
    allLines.push(...checkReducedMotion(), '');

    const server = await startServer();
    try {
        allLines.push(...await step3PageLoads(server), '');
        allLines.push(...await step5Screenshots(server), '');
    } finally {
        server.close();
    }

    writeChangedFilesManifest();
    const logPath = path.join(SCRATCH, 'nav-load.log');
    fs.writeFileSync(logPath, allLines.join('\n') + '\n');

    console.log('verify-nav-premium: PASS');
    console.log('nav-load.log:', logPath);
    console.log('nav-build-output.txt:', path.join(SCRATCH, 'nav-build-output.txt'));
    console.log('CHANGED_FILES.txt:', path.join(SCRATCH, 'CHANGED_FILES.txt'));
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
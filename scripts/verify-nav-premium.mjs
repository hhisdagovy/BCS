#!/usr/bin/env node
/**
 * Runtime verification for premium nav: builders + real DOM injection per page.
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

/** Minimal DOM sufficient for nav-component.js IIFE. */
function createMiniDom(navType, base) {
    const byId = new Map();
    const consoleErrors = [];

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
            removeChild(child) {
                const idx = this.children.indexOf(child);
                if (idx >= 0) this.children.splice(idx, 1);
                child.parentNode = null;
                this.firstChild = this.children[0] || null;
                return child;
            },
            querySelector(sel) {
                return queryIn(this, sel, false);
            },
            querySelectorAll(sel) {
                return queryIn(this, sel, true) || [];
            },
            get onclick() { return this._onclick; },
            set onclick(fn) { this._onclick = fn; },
            click() { if (this._onclick) this._onclick({ preventDefault() {} }); },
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
        if (sel.startsWith('link[href="')) {
            const want = sel.match(/href="([^"]+)"/)?.[1];
            return el.tagName === 'LINK' && el.href === want;
        }
        return el.tagName === sel.toUpperCase();
    }

    const html = makeEl('html');
    const head = makeEl('head');
    const body = makeEl('body');
    html.appendChild(head);
    html.appendChild(body);

    const placeholder = makeEl('div');
    placeholder.id = 'nav-placeholder';
    placeholder.setAttribute('data-nav-type', navType);
    placeholder.setAttribute('data-base', base);
    body.appendChild(placeholder);

    const document = {
        documentElement: html,
        head,
        body,
        createElement: makeEl,
        getElementById: (id) => byId.get(id) || null,
        querySelector(sel) {
            if (sel.startsWith('#')) return byId.get(sel.slice(1)) || null;
            return queryIn(body, sel, false) || queryIn(head, sel, false);
        },
        querySelectorAll(sel) {
            const fromBody = queryIn(body, sel, true) || [];
            const fromHead = queryIn(head, sel, true) || [];
            return [...fromBody, ...fromHead];
        }
    };

    const storage = {
        _data: new Map(),
        getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
        setItem(k, v) { this._data.set(k, String(v)); },
        removeItem(k) { this._data.delete(k); },
        key(i) { return [...this._data.keys()][i] ?? null; },
        get length() { return this._data.size; }
    };

    const sandbox = {
        console: {
            log: () => {},
            warn: () => {},
            error: (...a) => consoleErrors.push(a.map(String).join(' '))
        },
        document,
        window: null,
        location: { href: 'http://127.0.0.1/' + (base || ''), replace() {} },
        addEventListener() {},
        dispatchEvent() {},
        scrollTo() {},
        setTimeout: (fn) => { fn(); return 0; },
        clearTimeout() {},
        CustomEvent: function () {},
        initBcsMagneticDropdowns() {},
        __bcsNavDropdownListenersBound: false,
        localStorage: storage,
        sessionStorage: { ...storage, _data: new Map() }
    };
    sandbox.sessionStorage._data = new Map();
    sandbox.window = sandbox;

    return { sandbox, consoleErrors, getNav: () => document.querySelector('nav') };
}

function runNavComponentInDom(navType, base) {
    const { sandbox, consoleErrors, getNav } = createMiniDom(navType, base);
    const source = read('assets/js/nav-component.js');
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: 'nav-component.js', timeout: 5000 });

    const nav = getNav();
    assert(nav, navType + ': nav element not injected');
    assert(nav.className.includes('nav-premium'), navType + ': nav missing nav-premium class');

    const html = nav.innerHTML;
    const checks = [
        ['nav-shimmer-ring', 'shimmer ring'],
        ['nav-brand-line-1', 'BLUE CHIP line'],
        ['nav-brand-line-2', 'SIGNALS line'],
        ['nav-auth-chip', 'auth chip'],
        ['fa-user', 'user icon']
    ];
    for (const [needle, label] of checks) {
        assert(html.includes(needle), navType + ': missing ' + label);
    }

    return { navHtml: html, consoleErrors, builders: sandbox.__bcsNavBuilders };
}

function runBuildersTwice() {
    const outputs = [];
    for (let run = 1; run <= 2; run++) {
        const { sandbox } = createMiniDom('public', '');
        vm.createContext(sandbox);
        vm.runInContext(read('assets/js/nav-component.js'), sandbox, { filename: 'nav-component.js', timeout: 5000 });

        assert(sandbox.__bcsNavBuilders, 'run ' + run + ': __bcsNavBuilders missing');
        const pub = sandbox.__bcsNavBuilders.publicNav();
        const internal = sandbox.__bcsNavBuilders.internalNav();
        outputs.push({ run, pub, internal });
    }

    for (const { run, pub, internal } of outputs) {
        assert(pub.includes('nav-shimmer-ring'), 'run ' + run + ': public missing shimmer ring');
        assert(pub.includes('nav-brand-line-1">BLUE CHIP'), 'run ' + run + ': public missing BLUE CHIP');
        assert(pub.includes('nav-brand-line-2">SIGNALS'), 'run ' + run + ': public missing SIGNALS');
        assert(pub.includes('nav-auth-chip'), 'run ' + run + ': public missing auth chip');
        assert(internal.includes('nav-shimmer-ring'), 'run ' + run + ': internal missing shimmer ring');
        assert(internal.includes('nav-auth-chip'), 'run ' + run + ': internal missing auth chip');
    }

    assert(outputs[0].pub === outputs[1].pub, 'publicNav not deterministic across runs');
    assert(outputs[0].internal === outputs[1].internal, 'internalNav not deterministic across runs');

    const outPath = path.join(SCRATCH, 'nav-build-output.txt');
    fs.writeFileSync(outPath, outputs.map((o) => '=== run ' + o.run + ' public ===\n' + o.pub).join('\n\n'));
    return outPath;
}

function checkSourceAssets() {
    const navJs = read('assets/js/nav-component.js');
    const css = read('assets/css/global.css') + read('assets/css/nav-premium.css');
    const signalStyle = read('assets/css/signal-style.css');
    const auth = read('assets/js/supabase-auth-check.js');
    const bookDemo = read('book-demo.html');

    assert(navJs.includes('wrapNavShell'), 'nav-component missing wrapNavShell');
    assert(navJs.includes('buildBrandLockup'), 'nav-component missing buildBrandLockup');
    assert(navJs.includes('nav-auth-chip'), 'nav-component missing nav-auth-chip class');
    assert(css.includes('nav-shimmer-spin'), 'CSS missing shimmer animation');
    assert(css.includes('prefers-reduced-motion'), 'CSS missing reduced-motion fallback');
    assert(css.includes('pointer-events: none'), 'CSS missing pointer-events none on shimmer');
    assert(signalStyle.includes("global.css"), 'signal-style.css must import global.css');
    assert(auth.includes('.nav-auth-chip'), 'supabase-auth-check must target .nav-auth-chip');
    assert(!auth.includes('authButton.style.cursor'), 'supabase-auth-check still mutates inline styles');
    assert(!bookDemo.includes('authButton.style.cursor'), 'book-demo still mutates inline cursor');
}

function extractNavType(html) {
    const m = html.match(/id="nav-placeholder"[^>]*data-nav-type="([^"]+)"/);
    return m ? m[1] : 'public';
}

async function loadPagesRuntime() {
    const log = [];
    const domSnippets = [];

    const server = http.createServer((req, res) => {
        const urlPath = req.url.split('?')[0];
        const filePath = urlPath === '/' ? '/index.html' : urlPath;
        const full = path.join(ROOT, decodeURIComponent(filePath));
        if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            res.writeHead(404); res.end('not found'); return;
        }
        res.writeHead(200); res.end(fs.readFileSync(full));
    });

    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';

    try {
        const pages = [
            { file: 'index.html', expectCss: /signal-style\.css|global\.css/ },
            { file: 'dashboard.html', expectCss: /global\.css/ }
        ];

        for (const { file, expectCss } of pages) {
            const html = await fetch(base + file).then((r) => r.text());
            assert(html.includes('nav-placeholder'), file + ' missing nav-placeholder');
            assert(html.includes('nav-component.js'), file + ' missing nav-component.js');
            assert(expectCss.test(html), file + ' missing expected stylesheet link');

            const navType = extractNavType(html);

            for (let i = 1; i <= 2; i++) {
                const { navHtml, consoleErrors } = runNavComponentInDom(navType, base);
                assert(consoleErrors.length === 0, file + ' run ' + i + ' console errors: ' + consoleErrors.join('; '));

                domSnippets.push('=== ' + file + ' run ' + i + ' (type=' + navType + ') ===\n' +
                    'nav-premium: yes\n' +
                    'shimmer: ' + (navHtml.includes('nav-shimmer-ring') ? 'yes' : 'no') + '\n' +
                    'brand: ' + (navHtml.includes('BLUE CHIP') && navHtml.includes('SIGNALS') ? 'yes' : 'no') + '\n' +
                    'auth-chip: ' + (navHtml.includes('nav-auth-chip') ? 'yes' : 'no') + '\n' +
                    'snippet: ' + navHtml.slice(0, 400).replace(/\s+/g, ' ') + '…\n');

                log.push('OK ' + file + ' run ' + i + ' DOM inject (type=' + navType + ', errors=0)');
            }
        }
    } finally {
        server.close();
    }

    const logPath = path.join(SCRATCH, 'nav-load.log');
    const domPath = path.join(SCRATCH, 'nav-dom-runtime.txt');
    fs.writeFileSync(logPath, log.join('\n') + '\n');
    fs.writeFileSync(domPath, domSnippets.join('\n'));
    return { logPath, domPath };
}

async function main() {
    checkSourceAssets();
    const buildOut = runBuildersTwice();
    const { logPath, domPath } = await loadPagesRuntime();
    console.log('verify-nav-premium: PASS');
    console.log('build output:', buildOut);
    console.log('load log:', logPath);
    console.log('dom runtime:', domPath);
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
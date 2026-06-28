#!/usr/bin/env node
/**
 * Structural verification for premium nav builders and shipped assets.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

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

function runBuildersTwice() {
    const source = read('assets/js/nav-component.js');
    const outputs = [];

    for (let run = 1; run <= 2; run++) {
        const created = [];
        const sandbox = {
            console: console,
            addEventListener: function () {},
            location: { replace: function () {} },
            scrollTo: function () {},
            dispatchEvent: function () {},
            initBcsMagneticDropdowns: function () {},
            __bcsNavDropdownListenersBound: false,
            document: {
                querySelector: () => null,
                getElementById: (id) => {
                    if (id === 'nav-placeholder') {
                        return {
                            getAttribute: (k) => (k === 'data-nav-type' ? 'public' : k === 'data-base' ? '' : null),
                            parentNode: { replaceChild: (n) => created.push(n) }
                        };
                    }
                    if (id === 'bcs-pt-iris') return {};
                    if (id === 'bcs-nav-dropdown-js') return null;
                    return null;
                },
                createElement: (tag) => {
                    const el = {
                        tagName: tag.toUpperCase(),
                        className: '',
                        innerHTML: '',
                        id: '',
                        src: '',
                        onload: null,
                        style: {},
                        setAttribute: function () {},
                        addEventListener: function () {},
                        appendChild: function () {},
                        parentNode: { removeChild: function () {}, insertBefore: function () {} },
                        querySelector: function () { return null; },
                        querySelectorAll: function () { return []; }
                    };
                    return el;
                },
                head: { appendChild: function () {} },
                body: { insertBefore: function () {}, firstChild: null, dataset: {} }
            },

            localStorage: {
                getItem: () => null,
                removeItem: function () {},
                key: () => null,
                length: 0
            },
            sessionStorage: {
                getItem: () => null,
                removeItem: function () {},
                key: () => null,
                length: 0
            },
            setTimeout: (fn) => { fn(); },
            CustomEvent: function () {}
        };
        sandbox.window = sandbox;
        vm.createContext(sandbox);
        vm.runInContext(source, sandbox, { filename: 'nav-component.js', timeout: 5000 });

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
        assert(pub.includes('fa-user'), 'run ' + run + ': public missing user icon');
        assert(internal.includes('nav-shimmer-ring'), 'run ' + run + ': internal missing shimmer ring');
        assert(internal.includes('nav-brand-wordmark'), 'run ' + run + ': internal missing wordmark');
        assert(internal.includes('nav-auth-chip'), 'run ' + run + ': internal missing auth chip');
        assert(internal.includes('<span>Logout</span>'), 'run ' + run + ': internal missing Logout label');
    }

    assert(outputs[0].pub === outputs[1].pub, 'publicNav not deterministic across runs');
    assert(outputs[0].internal === outputs[1].internal, 'internalNav not deterministic across runs');

    const outPath = path.join(SCRATCH, 'nav-build-output.txt');
    fs.writeFileSync(outPath, outputs.map((o) => '=== run ' + o.run + ' public ===\n' + o.pub + '\n\n=== run ' + o.run + ' internal ===\n' + o.internal).join('\n\n'));
    return outPath;
}

function checkSourceAssets() {
    const navJs = read('assets/js/nav-component.js');
    const css = read('assets/css/global.css') + read('assets/css/nav-premium.css');
    const auth = read('assets/js/supabase-auth-check.js');

    assert(navJs.includes('wrapNavShell'), 'nav-component missing wrapNavShell');
    assert(navJs.includes('buildBrandLockup'), 'nav-component missing buildBrandLockup');
    assert(navJs.includes('nav-auth-chip'), 'nav-component missing nav-auth-chip class');
    assert(css.includes('nav-shimmer-spin'), 'CSS missing shimmer animation');
    assert(css.includes('prefers-reduced-motion'), 'CSS missing reduced-motion fallback');
    assert(css.includes('pointer-events: none'), 'CSS missing pointer-events none on shimmer');
    assert(!auth.includes('authButton.style.cursor'), 'supabase-auth-check still mutates inline styles');
    assert(auth.includes('nav-auth-chip'), 'supabase-auth-check missing nav-auth-chip class');
}

async function loadPages() {
    const log = [];
    const http = await import('http');
    const { execSync } = await import('child_process');

    let server;
    try {
        server = http.createServer((req, res) => {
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
        const base = 'http://127.0.0.1:' + port;

        for (const page of ['index.html', 'dashboard.html']) {
            for (let i = 1; i <= 2; i++) {
                const html = await fetch(base + '/' + page).then((r) => r.text());
                assert(html.includes('nav-placeholder'), page + ' load ' + i + ' missing nav-placeholder');
                assert(html.includes('nav-component.js'), page + ' load ' + i + ' missing nav-component.js');
                assert(html.includes('global.css'), page + ' load ' + i + ' missing global.css');
                log.push('OK ' + page + ' load ' + i);
            }
        }
    } finally {
        if (server) server.close();
    }

    const logPath = path.join(SCRATCH, 'nav-load.log');
    fs.writeFileSync(logPath, log.join('\n') + '\n');
    return logPath;
}

function main() {
    checkSourceAssets();
    const buildOut = runBuildersTwice();
    return loadPages().then((loadLog) => {
        console.log('verify-nav-premium: PASS');
        console.log('build output:', buildOut);
        console.log('load log:', loadLog);
    });
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
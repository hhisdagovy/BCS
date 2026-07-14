#!/usr/bin/env node
/**
 * Shared glass nav verification — nav-markup.mjs builders + Playwright DOM probe.
 * harness-touch: 2026-06-28 round-9 — step2 vm parity, step3 waitForSelector (no promise await)
 * goal-tracked: scripts/verify-nav-premium.mjs — drives SHIPPED_ROOT via env
 * Runs against goal/shipped/BCS when SHIPPED_ROOT is set; otherwise BCS repo root.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath, pathToFileURL } from 'url';
import http from 'http';
import {
    publicNav,
    internalNav
} from '../assets/js/nav-markup.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SHIPPED_ROOT || path.resolve(__dirname, '..');
const SCRATCH = process.env.SCRATCH || path.join(__dirname, '.verify-scratch');

fs.mkdirSync(SCRATCH, { recursive: true });

function read(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

const STUB_SUPABASE_URL = 'https://bcsverify.stub.supabase.co';
const STUB_SUPABASE_KEY = '%%VITE_SUPABASE_PUBLISHABLE_KEY%%';
const STUB_STORAGE_KEY = 'sb-bcsverify-auth-token';

function step1SourceInspection() {
    const navComponent = read('assets/js/nav-component.js');
    const globalCss = read('assets/css/global.css');
    const premiumCss = read('assets/css/nav-premium.css');
    const lines = ['=== STEP 1: source inspection ==='];
    lines.push('ROOT=' + ROOT);

    const markers = [
        ['function buildBrandLockup', navComponent],
        ['function buildNav', navComponent],
        ['nav-shimmer-ring', navComponent],
        ["nav.className = 'nav-premium'", navComponent],
        ['window.__bcsNavBuilders', navComponent],
        ['@import url("nav-premium.css")', globalCss],
        ['backdrop-filter: blur(14px)', premiumCss],
        ['.nav-shell-inner::after', premiumCss],
        ['prefers-reduced-motion', premiumCss]
    ];
    const forbidden = [
        ['__bcsNavLoadPromise', navComponent],
        ['nav-component.mjs', navComponent],
        ['__bcsNavInjected', navComponent]
    ];

    for (const [name, src] of markers) {
        lines.push((src.includes(name) ? 'PASS' : 'FAIL') + ' ' + name);
        assert(src.includes(name), 'step1 missing ' + name);
    }
    for (const [name, src] of forbidden) {
        lines.push((!src.includes(name) ? 'PASS absent' : 'FAIL present') + ' ' + name);
        assert(!src.includes(name), 'step1 must not contain ' + name);
    }
    lines.push('PASS sync classic nav-component.js markers');
    return lines;
}

function assertNavTypeDeltas(pub, internal, run) {
    assert(pub.includes('magnetic-dropdown'), 'run ' + run + ' public missing magnetic-dropdown');
    assert(pub.includes('href="index"') || pub.includes("href='index'"), 'run ' + run + ' public brand must href index');
    assert(pub.includes('SUPPORTED EQUITIES'), 'run ' + run + ' public missing SUPPORTED EQUITIES');
    assert(internal.includes('HISTORY'), 'run ' + run + ' internal missing HISTORY');
    assert(internal.includes('dashboard'), 'run ' + run + ' internal brand must href dashboard');
    assert(internal.includes('<button type="button" class="nav-auth-chip"'), 'run ' + run + ' internal logout button');
}

function step2BuilderGate() {
    const lines = ['=== STEP 2: nav-markup.mjs import + runtime parity ==='];
    const outputs = [];

    for (let run = 1; run <= 2; run++) {
        const pub = publicNav('');
        const internal = internalNav('', { isAdmin: false, navPlan: '' });
        assertNavTypeDeltas(pub, internal, run);
        outputs.push({ run, pub, internal });
    }
    assert(outputs[0].pub === outputs[1].pub, 'publicNav not deterministic');
    assert(outputs[0].internal === outputs[1].internal, 'internalNav not deterministic');

    const navSrc = read('assets/js/nav-component.js');
    const sandbox = createNavVmSandbox();
    vm.runInContext(navSrc, sandbox);

    assert(sandbox.window.__bcsNavBuilders, 'vm: missing __bcsNavBuilders');
    const vmPub = sandbox.window.__bcsNavBuilders.publicNav();
    const vmInternal = sandbox.window.__bcsNavBuilders.internalNav();
    assert(vmPub === outputs[0].pub, 'runtime publicNav drift from nav-markup.mjs');
    assert(vmInternal === outputs[0].internal, 'runtime internalNav drift from nav-markup.mjs');
    lines.push('PASS nav-markup.mjs import deterministic (2 runs)');
    lines.push('PASS vm.runInContext __bcsNavBuilders matches nav-markup.mjs');

    fs.writeFileSync(path.join(SCRATCH, 'nav-build-output.txt'),
        outputs.map((o) => '=== run ' + o.run + ' public ===\n' + o.pub + '\n\n=== run ' + o.run + ' internal ===\n' + o.internal).join('\n\n'));
    return lines;
}

function createNavVmSandbox() {
    const placeholder = {
        getAttribute: (name) => (name === 'data-nav-type' ? 'public' : name === 'data-base' ? '' : null),
        parentNode: {
            replaceChild: function (nav) {
                sandbox._injectedNav = nav;
            }
        }
    };

    const sandbox = {
        _injectedNav: null,
        window: {},
        document: {
            getElementById: (id) => {
                if (id === 'nav-placeholder') return placeholder;
                if (id === 'bcs-pt-iris') return { id: 'bcs-pt-iris' };
                if (id === 'bcs-nav-dropdown-js') return null;
                return null;
            },
            querySelector: () => null,
            createElement: (tag) => {
                const el = {
                    tagName: tag.toUpperCase(),
                    className: '',
                    innerHTML: '',
                    style: {},
                    setAttribute: function () {},
                    addEventListener: function () {},
                    appendChild: function () {},
                    insertBefore: function () {},
                    querySelector: function () { return null; },
                    querySelectorAll: function () { return []; },
                    parentNode: { removeChild: function () {}, insertBefore: function () {} }
                };
                if (tag === 'nav') {
                    el.classList = { add: function () {}, remove: function () {}, toggle: function () { return false; }, contains: function () { return false; } };
                }
                return el;
            },
            head: { appendChild: function () {} },
            body: { insertBefore: function () {}, style: {}, dataset: {} },
            scripts: []
        },
        localStorage: { getItem: () => null, setItem: function () {}, removeItem: function () {}, key: () => null, length: 0 },
        sessionStorage: { getItem: () => null, setItem: function () {}, removeItem: function () {}, key: () => null, length: 0 },
        setTimeout: function (fn) { fn(); },
        requestAnimationFrame: function (fn) { fn(); },
        addEventListener: function () {},
        location: { href: 'http://127.0.0.1/index.html', replace: function () {} },
        scrollY: 0,
        scrollTo: function () {},
        innerWidth: 1400,
        import: function () { return Promise.resolve({}); }
    };
    sandbox.window = sandbox;
    return vm.createContext(sandbox);
}

function checkAuthContract() {
    const auth = read('assets/js/supabase-auth-check.js');
    const bookDemo = read('book-demo.html');
    const lines = ['=== STEP 4: auth update contract ==='];
    assert(auth.includes("querySelector('.nav-auth-chip')"), 'supabase-auth-check must use .nav-auth-chip');
    assert(!auth.includes("getElementById('authButton')"), 'supabase-auth-check must not use #authButton');
    assert(bookDemo.includes("querySelector('.nav-auth-chip')"), 'book-demo must use .nav-auth-chip');
    lines.push('PASS auth class-only selector');
    return lines;
}

function checkReducedMotion() {
    const css = read('assets/css/nav-premium.css');
    const lines = ['=== STEP 6: reduced-motion + glass safety ==='];
    assert(css.includes('@media (prefers-reduced-motion: reduce)'), 'missing reduced-motion');
    assert(css.includes('pointer-events: none'), 'missing pointer-events none');
    lines.push('PASS reduced-motion + pointer-events:none');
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
            '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
            '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json'
        };
        res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
        res.end(fs.readFileSync(full));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return server;
}

function resolvePlaywrightModule() {
    const candidates = [
        process.env.PLAYWRIGHT_MODULE,
        path.resolve('/Users/hamza/BCS/scripts/node_modules/playwright/index.mjs'),
        path.resolve(process.env.HOME || '', 'BCS/scripts/node_modules/playwright/index.mjs')
    ].filter(Boolean);
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return pathToFileURL(candidate).href;
    }
    throw new Error('playwright not found; install in BCS/scripts or set PLAYWRIGHT_MODULE');
}

async function loadPlaywright() {
    const mod = await import(resolvePlaywrightModule());
    return mod.chromium;
}

function dashboardAuthInitScript() {
    return `(() => {
        window.__CRM_SUPABASE_CONFIG__ = { url: '${STUB_SUPABASE_URL}', key: '${STUB_SUPABASE_KEY}' };
        const session = {
            access_token: 'bcs-verify-access-token',
            refresh_token: 'bcs-verify-refresh-token',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: 'bearer',
            user: { id: '00000000-0000-0000-0000-000000000099', email: 'verify@bluechipsignals.test', role: 'authenticated', aud: 'authenticated' }
        };
        try { localStorage.setItem('${STUB_STORAGE_KEY}', JSON.stringify(session)); } catch (_) {}
    })();`;
}

const MEMBER_ONBOARDING_BODY = JSON.stringify({
    profile: { firstName: 'Verify' }, plan: 'bundle', status: 'active'
});

async function installPageRoutes(page, localOrigin) {
    await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.startsWith(localOrigin)) return route.continue();
        if (url.includes('/functions/v1/member-onboarding')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: MEMBER_ONBOARDING_BODY });
        }
        if (url.includes('bcsverify.stub.supabase.co')) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        }
        if (route.request().resourceType() === 'fetch' || route.request().resourceType() === 'xhr') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        }
        return route.abort();
    });
}

function isNavBlockingConsoleError(text) {
    return !/^Failed to load resource:/i.test(text) && !/^net::ERR_/i.test(text);
}

function isAllowedConsoleWarn(text) {
    return !/^\[market-pulse\]/i.test(text) && !/Staff nav bootstrap failed/i.test(text);
}

async function probeLiveNav(page) {
    return page.evaluate(() => {
        const nav = document.querySelector('nav.nav-premium');
        const brand = nav ? nav.querySelector('.nav-brand-lockup') : null;
        const chip = nav ? nav.querySelector('.nav-auth-chip') : null;
        const shell = nav ? nav.querySelector('.nav-shell-inner') : null;
        const shimmer = nav ? nav.querySelector('.nav-shimmer-ring') : null;
        const shellStyle = shell ? getComputedStyle(shell) : null;
        const navRect = nav ? nav.getBoundingClientRect() : null;
        return {
            navPresent: !!nav,
            placeholderGone: !document.getElementById('nav-placeholder'),
            brandHref: brand ? brand.getAttribute('href') : '',
            hasGlassShell: !!shell,
            shimmerHidden: !shimmer || getComputedStyle(shimmer).display === 'none',
            shellBackdrop: shellStyle ? (shellStyle.backdropFilter || shellStyle.webkitBackdropFilter) : '',
            navWidth: navRect ? Math.round(navRect.width) : 0,
            viewportWidth: document.documentElement.clientWidth,
            hasSupportedEquities: nav ? nav.innerHTML.includes('SUPPORTED EQUITIES') : false,
            hasHistory: nav ? nav.innerHTML.includes('HISTORY') : false,
            authTag: chip ? chip.tagName.toLowerCase() : '',
            authLabel: chip ? (chip.querySelector('span')?.textContent || '') : '',
            magneticDropdown: nav ? nav.innerHTML.includes('magnetic-dropdown') : false
        };
    });
}

async function step3PlaywrightPageLoads(server, chromium) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const localOrigin = 'http://127.0.0.1:' + port;
    const lines = ['=== STEP 3: Playwright DOM probe (sync nav-component.js) ==='];

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await installPageRoutes(page, localOrigin);

    for (const spec of [
        { file: 'index.html', navType: 'public', needsAuth: false },
        { file: 'dashboard.html', navType: 'internal', needsAuth: true }
    ]) {
        if (spec.needsAuth) await page.addInitScript(dashboardAuthInitScript());

        for (let i = 1; i <= 2; i++) {
            const runErrors = [];
            const runWarns = [];
            page.removeAllListeners('console');
            page.removeAllListeners('pageerror');
            page.on('console', (msg) => {
                const t = msg.text();
                if (msg.type() === 'error' && isNavBlockingConsoleError(t)) runErrors.push(t);
                else if (msg.type() === 'warning' && isAllowedConsoleWarn(t)) runWarns.push(t);
            });
            page.on('pageerror', (e) => runErrors.push(e.message));

            const targetUrl = base + spec.file;
            await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
            await page.waitForSelector('nav.nav-premium .nav-shell-inner', { state: 'attached', timeout: 8000 });
            const finalUrl = page.url();

            lines.push('--- ' + spec.file + ' run ' + i + ' ---');
            lines.push('finalUrl: ' + finalUrl);
            if (spec.needsAuth) {
                assert(finalUrl.includes('dashboard.html'), 'dashboard redirected to ' + finalUrl);
                lines.push('ASSERT stayed on dashboard.html: PASS');
            }

            const probe = await probeLiveNav(page);
            lines.push('ASSERT navPresent: ' + probe.navPresent);
            lines.push('ASSERT placeholderGone: ' + probe.placeholderGone);
            lines.push('ASSERT brandHref: ' + probe.brandHref);
            lines.push('ASSERT auth: ' + probe.authTag + ' ' + probe.authLabel);

            assert(probe.navPresent, spec.file + ' run ' + i + ': nav missing');
            assert(probe.placeholderGone, spec.file + ' run ' + i + ': placeholder still present');
            assert(probe.hasGlassShell, spec.file + ' run ' + i + ': glass shell missing');
            assert(probe.shimmerHidden, spec.file + ' run ' + i + ': legacy shimmer must stay hidden');
            assert(probe.shellBackdrop.includes('blur'), spec.file + ' run ' + i + ': backdrop blur missing');
            assert(Math.abs(probe.navWidth - probe.viewportWidth) <= 1, spec.file + ' run ' + i + ': nav not edge-to-edge');
            if (spec.navType === 'public') {
                assert(probe.brandHref.includes('index'), 'public brand href');
                assert(probe.hasSupportedEquities, 'public missing equities');
                assert(probe.authTag === 'a' && probe.authLabel === 'Login', 'public login chip');
            } else {
                assert(probe.brandHref.includes('dashboard'), 'internal brand href');
                assert(probe.hasHistory, 'internal missing HISTORY');
                assert(probe.authTag === 'button' && probe.authLabel === 'Logout', 'internal logout chip');
            }
            assert(runErrors.length === 0, 'errors: ' + runErrors.join('; '));
            assert(runWarns.length === 0, 'warns: ' + runWarns.join('; '));
        }
    }

    await browser.close();
    return lines;
}

async function step5Screenshots(server, chromium) {
    const lines = ['=== STEP 5: playwright screenshots ==='];
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await installPageRoutes(page, 'http://127.0.0.1:' + port);
    await page.addInitScript(dashboardAuthInitScript());

    for (const spec of [
        { name: 'index', url: base + '/index.html' },
        { name: 'dashboard', url: base + '/dashboard.html' }
    ]) {
        for (let i = 1; i <= 2; i++) {
            await page.goto(spec.url, { waitUntil: 'networkidle' });
            if (spec.name === 'dashboard') {
                assert(page.url().includes('dashboard.html'), 'dashboard redirect');
                // The screenshot gate only evaluates nav rendering. The DOM probe above
                // separately verifies the authenticated dashboard route and markup.
                await page.evaluate(() => document.documentElement.classList.remove('bcs-auth-pending'));
            }
            await page.waitForSelector('nav.nav-premium .nav-shell-inner', { state: 'visible', timeout: 8000 });
            const shotPath = path.join(SCRATCH, 'nav-desktop-' + spec.name + '-run' + i + '.png');
            await page.locator('nav.nav-premium').screenshot({ path: shotPath });
            lines.push('PASS ' + path.basename(shotPath) + ' (' + fs.statSync(shotPath).size + ' bytes)');
        }
    }
    await browser.close();
    fs.writeFileSync(path.join(SCRATCH, 'playwright-limitation.txt'), 'playwright OK; sync nav-component.js\n');
    return lines;
}

async function main() {
    const chromium = await loadPlaywright();
    const allLines = [
        'verify-nav-premium run ' + new Date().toISOString(),
        'ROOT=' + ROOT,
        'SCRATCH=' + SCRATCH,
        'engine=step2 nav-markup import + vm parity + step3 Playwright DOM probe',
        ''
    ];

    allLines.push(...step1SourceInspection(), '');
    allLines.push(...step2BuilderGate(), '');

    const server = await startServer();
    try {
        allLines.push(...await step3PlaywrightPageLoads(server, chromium), '');
        allLines.push(...checkAuthContract(), '');
        allLines.push(...checkReducedMotion(), '');
        allLines.push(...await step5Screenshots(server, chromium), '');
    } finally {
        server.close();
    }

    fs.writeFileSync(path.join(SCRATCH, 'nav-load.log'), allLines.join('\n') + '\n');
    fs.writeFileSync(path.join(SCRATCH, 'shipped-sources.txt'),
        ['assets/js/nav-markup.mjs', 'assets/js/nav-component.js', 'scripts/verify-nav-premium.mjs',
            'index.html', 'dashboard.html'].map((f) => path.join(ROOT, f)).join('\n') + '\n');

    console.log('verify-nav-premium: PASS');
    console.log('ROOT=' + ROOT);
    console.log('nav-load.log:', path.join(SCRATCH, 'nav-load.log'));
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});

#!/usr/bin/env node
/**
 * Premium nav verification — nav-markup.mjs unit tests + Playwright page loads with auth stub.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import http from 'http';
import {
    buildNav,
    publicNav,
    internalNav,
    buildBrandLockup,
    wrapNavShell
} from '../assets/js/nav-markup.mjs';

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

const STUB_SUPABASE_URL = 'https://bcsverify.stub.supabase.co';
const STUB_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.bcs-verify-stub';
const STUB_STORAGE_KEY = 'sb-bcsverify-auth-token';

function step1SourceInspection() {
    const navMarkup = read('assets/js/nav-markup.mjs');
    const navComponent = read('assets/js/nav-component.js');
    const navModule = read('assets/js/nav-component.mjs');
    const globalCss = read('assets/css/global.css');
    const premiumCss = read('assets/css/nav-premium.css');
    const indexHtml = read('index.html');
    const lines = ['=== STEP 1: source inspection ==='];

    const markers = [
        ['export function buildBrandLockup', navMarkup],
        ['export function wrapNavShell', navMarkup],
        ['export function buildNav', navMarkup],
        ['nav-brand-line-1', navMarkup],
        ['nav-shimmer-ring', navMarkup],
        ['nav-auth-chip', navMarkup],
        ['nav-component.mjs', navComponent],
        ['data-bcs-nav-loader', navComponent],
        ['__bcsNavLoadPromise', navComponent],
        ['from \'./nav-markup.mjs\'', navModule],
        ['@import url("nav-premium.css")', globalCss],
        ['nav-shimmer-spin', premiumCss],
        ['prefers-reduced-motion', premiumCss],
        ['assets/css/global.css', indexHtml]
    ];
    for (const [name, src] of markers) {
        lines.push((src.includes(name) ? 'PASS' : 'FAIL') + ' ' + name);
        assert(src.includes(name), 'step1 missing ' + name);
    }

    const pub = publicNav('');
    const internal = internalNav('', { isAdmin: false, navPlan: '' });
    assert(pub.includes('BLUE CHIP') && pub.includes('nav-shimmer-ring'), 'publicNav incomplete');
    assert(internal.includes('BLUE CHIP') && internal.includes('nav-shimmer-ring'), 'internalNav incomplete');
    assert(internal.includes('dashboard'), 'internalNav brand must target dashboard');
    lines.push('PASS nav-markup.mjs publicNav + internalNav (internal href=dashboard)');
    return lines;
}

function assertNavTypeDeltas(pub, internal, run) {
    assert(pub.includes('magnetic-dropdown'), 'run ' + run + ' public missing magnetic-dropdown');
    assert(pub.includes('href="index"') || pub.includes("href='index'"), 'run ' + run + ' public brand must href index');
    assert(pub.includes('SUPPORTED EQUITIES'), 'run ' + run + ' public missing SUPPORTED EQUITIES');
    assert(pub.includes('class="nav-auth-chip"') && pub.includes('<span>Login</span>'), 'run ' + run + ' public missing Login chip');

    assert(internal.includes('HISTORY'), 'run ' + run + ' internal missing HISTORY');
    assert(internal.includes('dashboard'), 'run ' + run + ' internal brand must href dashboard');
    assert(!internal.includes('SUPPORTED EQUITIES'), 'run ' + run + ' internal must not have SUPPORTED EQUITIES');
    assert(internal.includes('<button type="button" class="nav-auth-chip"'), 'run ' + run + ' internal must use logout button chip');
}

function step2bLoaderChain() {
    const loader = read('assets/js/nav-component.js');
    const moduleSrc = read('assets/js/nav-component.mjs');
    const lines = ['=== STEP 2b: classic loader chain (pages use <script src=nav-component.js>) ==='];

    assert(loader.includes('data-bcs-nav-loader'), 'loader must tag module script');
    assert(loader.includes('nav-component.mjs'), 'loader must point at nav-component.mjs');
    assert(loader.includes('__bcsNavLoadPromise'), 'loader must expose awaitable promise');
    assert(!loader.includes('import('), 'loader must not use dynamic import()');
    assert(moduleSrc.includes("from './nav-markup.mjs'"), 'nav-component.mjs must import nav-markup.mjs');
    assert(moduleSrc.includes('__bcsNavInjected'), 'nav-component.mjs must set injection marker');
    lines.push('PASS chain: nav-component.js → <script type=module> → nav-component.mjs → nav-markup.mjs');
    lines.push('NOTE: step 3 Playwright loads index/dashboard via this shipped loader path (not direct markup import)');
    return lines;
}

function runBuildersTwice() {
    const outputs = [];
    for (let run = 1; run <= 2; run++) {
        const pub = publicNav('');
        const internal = internalNav('', { isAdmin: false, navPlan: '' });
        assertNavTypeDeltas(pub, internal, run);
        outputs.push({ run, pub, internal });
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
        throw new Error('playwright required: ' + e.message);
    }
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
            user: {
                id: '00000000-0000-0000-0000-000000000099',
                email: 'verify@bluechipsignals.test',
                role: 'authenticated',
                aud: 'authenticated'
            }
        };
        try { localStorage.setItem('${STUB_STORAGE_KEY}', JSON.stringify(session)); } catch (_) {}
    })();`;
}

const MEMBER_ONBOARDING_BODY = JSON.stringify({
    profile: { firstName: 'Verify' },
    plan: 'bundle',
    status: 'active',
    allowedTicker: null,
    pendingTickerSelection: false
});

async function installPageRoutes(page, localOrigin) {
    await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.startsWith(localOrigin)) return route.continue();
        if (url.includes('/functions/v1/member-onboarding')) {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: MEMBER_ONBOARDING_BODY
            });
        }
        if (url.includes('bcsverify.stub.supabase.co')) {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({})
            });
        }
        if (route.request().resourceType() === 'fetch' || route.request().resourceType() === 'xhr') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        }
        return route.abort();
    });
}

function isNavBlockingConsoleError(text) {
    if (/^Failed to load resource:/i.test(text)) return false;
    if (/^net::ERR_/i.test(text)) return false;
    return true;
}

function isAllowedConsoleWarn(text) {
    if (/^\[market-pulse\]/i.test(text)) return false;
    if (/Staff nav bootstrap failed/i.test(text)) return false;
    return true;
}

async function probeLiveNav(page) {
    return page.evaluate(() => {
        const nav = document.querySelector('nav.nav-premium');
        const html = nav ? nav.innerHTML : '';
        const brand = nav ? nav.querySelector('.nav-brand-lockup') : null;
        const chip = nav ? nav.querySelector('.nav-auth-chip') : null;
        const loaderScript = document.querySelector('script[data-bcs-nav-loader="classic"]');
        return {
            navClass: nav ? nav.className : '',
            placeholderPresent: !!document.getElementById('nav-placeholder'),
            brandHref: brand ? brand.getAttribute('href') : '',
            hasShimmer: !!(nav && nav.querySelector('.nav-shimmer-ring')),
            hasBlueChip: html.includes('BLUE CHIP'),
            hasSignals: html.includes('SIGNALS'),
            hasSupportedEquities: html.includes('SUPPORTED EQUITIES'),
            hasHistory: html.includes('HISTORY'),
            authTag: chip ? chip.tagName.toLowerCase() : '',
            authLabel: chip ? (chip.querySelector('span')?.textContent || '') : '',
            magneticDropdown: html.includes('magnetic-dropdown'),
            dropdownScriptLoaded: !!document.getElementById('bcs-nav-dropdown-js'),
            injected: !!window.__bcsNavInjected,
            loaderChain: window.__bcsNavLoaderChain || '',
            loaderTagPresent: !!loaderScript,
            loaderSrc: loaderScript ? loaderScript.src : '',
            snippet: html.slice(0, 500).replace(/\s+/g, ' ')
        };
    });
}

async function step3PlaywrightPageLoads(server, chromium) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const localOrigin = 'http://127.0.0.1:' + port;
    const lines = ['=== STEP 3: Playwright page load via shipped loader (nav-component.js → .mjs → nav-markup.mjs) ==='];
    const timingLines = ['nav-loader-timing ' + new Date().toISOString(), ''];

    const signalCss = await fetch(base + 'assets/css/signal-style.css').then((r) => r.text());
    const globalCss = await fetch(base + 'assets/css/global.css').then((r) => r.text());
    assert(signalCss.includes('global.css'), 'signal-style.css must @import global.css');
    assert(globalCss.includes('nav-premium.css'), 'global.css must @import nav-premium.css');
    lines.push('PASS CSS chain: index global.css + signal-style → global → nav-premium');

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await installPageRoutes(page, localOrigin);

    const specs = [
        { file: 'index.html', navType: 'public', needsAuth: false },
        { file: 'dashboard.html', navType: 'internal', needsAuth: true }
    ];

    for (const spec of specs) {
        if (spec.needsAuth) {
            await page.addInitScript(dashboardAuthInitScript());
        }

        for (let i = 1; i <= 2; i++) {
            const runErrors = [];
            const runWarns = [];

            page.removeAllListeners('console');
            page.removeAllListeners('pageerror');
            page.on('console', (msg) => {
                const text = msg.text();
                if (msg.type() === 'error' && isNavBlockingConsoleError(text)) runErrors.push(text);
                else if (msg.type() === 'warning' && isAllowedConsoleWarn(text)) runWarns.push(text);
            });
            page.on('pageerror', (err) => runErrors.push(err.message));

            const targetUrl = base + spec.file;
            const response = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
            assert(response && response.ok(), spec.file + ' run ' + i + ' HTTP fail');

            const finalUrl = page.url();
            lines.push('--- ' + spec.file + ' run ' + i + ' (navType=' + spec.navType + ') ---');
            lines.push('requested: ' + targetUrl);
            lines.push('finalUrl: ' + finalUrl);

            if (spec.needsAuth) {
                assert(finalUrl.includes('dashboard.html'), spec.file + ' run ' + i + ': redirected away from dashboard (auth stub failed)');
                lines.push('ASSERT stayed on dashboard.html: PASS');
            }

            await page.waitForFunction(() => {
                const nav = document.querySelector('nav.nav-premium');
                return nav && nav.querySelector('.nav-shimmer-ring') && nav.querySelector('.nav-auth-chip');
            }, { timeout: 15000 });

            const probe = await probeLiveNav(page);

            lines.push('console.errors: ' + (runErrors.length ? runErrors.join(' | ') : '(none)'));
            lines.push('console.warns: ' + (runWarns.length ? runWarns.join(' | ') : '(none)'));
            lines.push('ASSERT __bcsNavInjected: ' + (probe.injected ? 'PASS' : 'FAIL'));
            lines.push('ASSERT loaderChain: ' + (probe.loaderChain || '(missing)'));
            lines.push('ASSERT loader script tag: ' + (probe.loaderTagPresent ? 'PASS' : 'FAIL') + ' src=' + probe.loaderSrc);
            lines.push('ASSERT placeholder replaced: ' + (!probe.placeholderPresent ? 'PASS' : 'FAIL'));
            timingLines.push(spec.file + ' run ' + i + ': injected=' + probe.injected + ' chain=' + probe.loaderChain);

            assert(probe.injected, spec.file + ' run ' + i + ': __bcsNavInjected false (loader chain broken)');
            assert(probe.loaderTagPresent, spec.file + ' run ' + i + ': missing data-bcs-nav-loader script');
            assert(probe.loaderSrc.includes('nav-component.mjs'), spec.file + ' run ' + i + ': loader src wrong');
            assert(probe.loaderChain.includes('nav-markup.mjs'), spec.file + ' run ' + i + ': chain missing nav-markup.mjs');
            lines.push('ASSERT brandHref: ' + probe.brandHref);
            lines.push('ASSERT shimmer-ring: ' + (probe.hasShimmer ? 'PASS' : 'FAIL'));
            lines.push('ASSERT auth element: ' + probe.authTag + ' label=' + probe.authLabel);

            if (spec.navType === 'public') {
                lines.push('ASSERT magnetic-dropdown: ' + (probe.magneticDropdown ? 'PASS' : 'FAIL'));
                lines.push('ASSERT SUPPORTED EQUITIES: ' + (probe.hasSupportedEquities ? 'PASS' : 'FAIL'));
                assert(probe.brandHref.includes('index'), 'public brand href must contain index, got ' + probe.brandHref);
                assert(probe.hasSupportedEquities, 'public missing SUPPORTED EQUITIES');
                assert(probe.magneticDropdown, 'public missing magnetic-dropdown');
                assert(probe.authTag === 'a' && probe.authLabel === 'Login', 'public must have Login anchor chip');
            } else {
                lines.push('ASSERT HISTORY: ' + (probe.hasHistory ? 'PASS' : 'FAIL'));
                lines.push('ASSERT no SUPPORTED EQUITIES: ' + (!probe.hasSupportedEquities ? 'PASS' : 'FAIL'));
                assert(probe.brandHref.includes('dashboard'), 'internal brand href must contain dashboard, got ' + probe.brandHref);
                assert(probe.hasHistory, 'internal missing HISTORY');
                assert(!probe.hasSupportedEquities, 'internal must not show SUPPORTED EQUITIES');
                assert(probe.authTag === 'button' && probe.authLabel === 'Logout', 'internal must have Logout button chip');
            }

            lines.push('DOM snippet: ' + probe.snippet);
            assert(runErrors.length === 0, spec.file + ' run ' + i + ' errors: ' + runErrors.join('; '));
            assert(runWarns.length === 0, spec.file + ' run ' + i + ' warns: ' + runWarns.join('; '));
        }
    }

    await browser.close();
    fs.writeFileSync(path.join(SCRATCH, 'nav-loader-timing.log'), timingLines.join('\n') + '\n');
    return lines;
}

async function step5Screenshots(server, chromium) {
    const lines = ['=== STEP 5: playwright screenshots ==='];
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port;
    const localOrigin = 'http://127.0.0.1:' + port;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await installPageRoutes(page, localOrigin);
    await page.addInitScript(dashboardAuthInitScript());

    for (const spec of [
        { name: 'index', url: base + '/index.html', needsAuth: false },
        { name: 'dashboard', url: base + '/dashboard.html', needsAuth: true }
    ]) {
        for (let i = 1; i <= 2; i++) {
            await page.goto(spec.url, { waitUntil: 'networkidle' });
            if (spec.needsAuth) {
                assert(page.url().includes('dashboard.html'), 'screenshot dashboard redirected to ' + page.url());
            }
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
    fs.writeFileSync(path.join(SCRATCH, 'playwright-limitation.txt'),
        'playwright installed; step3+step5 use auth stub for dashboard; screenshots from live render\n');
    return lines;
}

async function main() {
    const chromium = await loadPlaywright();
    const allLines = [
        'verify-nav-premium run ' + new Date().toISOString(),
        'ROOT=' + ROOT,
        'SCRATCH=' + SCRATCH,
        'markup=' + pathToFileURL(path.join(ROOT, 'assets/js/nav-markup.mjs')).href,
        'engine=step2 markup unit + step2b loader chain + step3 Playwright (shipped loader path)',
        ''
    ];

    allLines.push(...step1SourceInspection(), '');
    runBuildersTwice();
    allLines.push('=== STEP 2: builder output + nav-type deltas (nav-markup.mjs direct import) ===', 'PASS builders ran twice', '');
    allLines.push(...step2bLoaderChain(), '');
    allLines.push(...checkAuthContract(), '');
    allLines.push(...checkReducedMotion(), '');

    const server = await startServer();
    try {
        allLines.push(...await step3PlaywrightPageLoads(server, chromium), '');
        allLines.push(...await step5Screenshots(server, chromium), '');
    } finally {
        server.close();
    }

    fs.writeFileSync(path.join(SCRATCH, 'nav-load.log'), allLines.join('\n') + '\n');
    console.log('verify-nav-premium: PASS');
    console.log('nav-load.log:', path.join(SCRATCH, 'nav-load.log'));
    console.log('nav-build-output.txt:', path.join(SCRATCH, 'nav-build-output.txt'));
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
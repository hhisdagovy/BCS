#!/usr/bin/env node
/**
 * Premium nav verification — runs against goal/shipped/BCS (ROOT = parent of scripts/).
 * Step 2c: isolated runtime loader test via loader-test.html + await __bcsNavLoadPromise.
 */
import fs from 'fs';
import path from 'path';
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
const STUB_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.bcs-verify-stub';
const STUB_STORAGE_KEY = 'sb-bcsverify-auth-token';

function step1SourceInspection() {
    const navMarkup = read('assets/js/nav-markup.mjs');
    const navComponent = read('assets/js/nav-component.js');
    const navModule = read('assets/js/nav-component.mjs');
    const globalCss = read('assets/css/global.css');
    const premiumCss = read('assets/css/nav-premium.css');
    const indexHtml = read('index.html');
    const loaderTest = read('loader-test.html');
    const lines = ['=== STEP 1: source inspection (shipped ROOT) ==='];
    lines.push('ROOT=' + ROOT);

    const markers = [
        ['export function buildBrandLockup', navMarkup],
        ['export function buildNav', navMarkup],
        ['nav-shimmer-ring', navMarkup],
        ['data-bcs-nav-loader', navComponent],
        ['__bcsNavLoadPromise', navComponent],
        ['__bcsNavLoaderClassicEnd', navComponent],
        ['from \'./nav-markup.mjs\'', navModule],
        ['@import url("nav-premium.css")', globalCss],
        ['prefers-reduced-motion', premiumCss],
        ['assets/css/global.css', indexHtml],
        ['assets/js/nav-component.js', loaderTest]
    ];
    for (const [name, src] of markers) {
        lines.push((src.includes(name) ? 'PASS' : 'FAIL') + ' ' + name);
        assert(src.includes(name), 'step1 missing ' + name);
    }
    lines.push('PASS shipped sources contain brand + shimmer + loader chain markers');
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
    fs.writeFileSync(path.join(SCRATCH, 'nav-build-output.txt'),
        outputs.map((o) => '=== run ' + o.run + ' public ===\n' + o.pub + '\n\n=== run ' + o.run + ' internal ===\n' + o.internal).join('\n\n'));
    return outputs;
}

function step2bLoaderChainStatic() {
    const loader = read('assets/js/nav-component.js');
    const moduleSrc = read('assets/js/nav-component.mjs');
    const lines = ['=== STEP 2b: loader chain static (shipped files on disk) ==='];
    assert(loader.includes('nav-component.mjs'), 'loader must reference nav-component.mjs');
    assert(loader.includes('__bcsNavLoadPromise'), 'loader must expose promise');
    assert(!loader.includes('import('), 'loader must not use dynamic import()');
    assert(moduleSrc.includes("from './nav-markup.mjs'"), 'module must import nav-markup.mjs');
    lines.push('PASS static chain markers present in shipped nav-component.js + .mjs');
    lines.push('NOTE: runtime proof is step 2c (isolated loader-test.html)');
    return lines;
}

async function step2cRuntimeLoaderIsolated(server, chromium, timingLines) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const lines = ['=== STEP 2c: isolated runtime loader (loader-test.html + await __bcsNavLoadPromise) ==='];

    const browser = await chromium.launch();

    for (let run = 1; run <= 2; run++) {
        const page = await browser.newPage();
        const pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));

        const wallStart = Date.now();
        const response = await page.goto(base + 'loader-test.html', { waitUntil: 'domcontentloaded', timeout: 15000 });
        assert(response && response.ok(), 'loader-test run ' + run + ' HTTP fail');

        const result = await page.evaluate(async () => {
            if (!window.__bcsNavLoadPromise) {
                return { error: 'missing __bcsNavLoadPromise' };
            }
            const promiseResult = await window.__bcsNavLoadPromise;
            return {
                promiseResult,
                loaderTestStart: window.__loaderTestStart || 0,
                classicEnd: window.__bcsNavLoaderClassicEnd || 0,
                navPresent: !!document.querySelector('nav.nav-premium'),
                placeholderGone: !document.getElementById('nav-placeholder'),
                loaderTag: !!document.querySelector('script[data-bcs-nav-loader="classic"]'),
                loaderSrc: document.querySelector('script[data-bcs-nav-loader]')?.src || '',
                classicScriptSrc: [...document.scripts].find((s) => s.src.includes('nav-component.js'))?.src || ''
            };
        });
        const wallMs = Date.now() - wallStart;

        lines.push('--- loader-test.html run ' + run + ' ---');
        lines.push('classic script src: ' + result.classicScriptSrc);
        lines.push('module loader src: ' + result.loaderSrc);
        lines.push('await __bcsNavLoadPromise: ' + (result.promiseResult?.injected ? 'PASS' : 'FAIL'));
        lines.push('chain: ' + (result.promiseResult?.chain || '(missing)'));
        lines.push('timing classicToInjectedMs: ' + (result.promiseResult?.classicToInjectedMs ?? 'n/a'));
        lines.push('timing moduleToInjectedMs: ' + (result.promiseResult?.moduleToInjectedMs ?? 'n/a'));
        lines.push('timing wallMs: ' + wallMs);
        lines.push('navPresent: ' + result.navPresent + ' placeholderGone: ' + result.placeholderGone);

        timingLines.push(
            'step2c run ' + run + ': classicToInjectedMs=' + result.promiseResult?.classicToInjectedMs +
            ' moduleToInjectedMs=' + result.promiseResult?.moduleToInjectedMs +
            ' wallMs=' + wallMs
        );

        assert(!result.error, 'run ' + run + ': ' + result.error);
        assert(result.promiseResult?.injected, 'run ' + run + ': promise not injected');
        assert(result.promiseResult?.chain?.includes('nav-markup.mjs'), 'run ' + run + ': chain broken');
        assert(result.navPresent, 'run ' + run + ': nav missing after promise');
        assert(result.placeholderGone, 'run ' + run + ': placeholder still present');
        assert(result.loaderSrc.includes('nav-component.mjs'), 'run ' + run + ': module src wrong');
        assert(result.classicScriptSrc.includes('nav-component.js'), 'run ' + run + ': classic src wrong');
        assert(pageErrors.length === 0, 'run ' + run + ' page errors: ' + pageErrors.join('; '));
        assert(typeof result.promiseResult.classicToInjectedMs === 'number', 'run ' + run + ': missing timing');

        await page.close();
    }

    await browser.close();
    lines.push('PASS step2c: classic <script src=nav-component.js> executed; promise awaited twice');
    return lines;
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
    const lines = ['=== STEP 6: reduced-motion + shimmer safety ==='];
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
    return page.evaluate(async () => {
        let promiseTiming = null;
        if (window.__bcsNavLoadPromise) {
            try { promiseTiming = await window.__bcsNavLoadPromise; } catch (e) { promiseTiming = { error: String(e) }; }
        }
        const nav = document.querySelector('nav.nav-premium');
        const brand = nav ? nav.querySelector('.nav-brand-lockup') : null;
        const chip = nav ? nav.querySelector('.nav-auth-chip') : null;
        return {
            brandHref: brand ? brand.getAttribute('href') : '',
            hasShimmer: !!(nav && nav.querySelector('.nav-shimmer-ring')),
            hasSupportedEquities: nav ? nav.innerHTML.includes('SUPPORTED EQUITIES') : false,
            hasHistory: nav ? nav.innerHTML.includes('HISTORY') : false,
            authTag: chip ? chip.tagName.toLowerCase() : '',
            authLabel: chip ? (chip.querySelector('span')?.textContent || '') : '',
            magneticDropdown: nav ? nav.innerHTML.includes('magnetic-dropdown') : false,
            promiseTiming,
            injected: !!window.__bcsNavInjected,
            loaderChain: window.__bcsNavLoaderChain || ''
        };
    });
}

async function step3PlaywrightPageLoads(server, chromium, timingLines) {
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port + '/';
    const localOrigin = 'http://127.0.0.1:' + port;
    const lines = ['=== STEP 3: full pages via shipped loader (index + dashboard) ==='];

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
            const finalUrl = page.url();

            lines.push('--- ' + spec.file + ' run ' + i + ' ---');
            lines.push('finalUrl: ' + finalUrl);
            if (spec.needsAuth) {
                assert(finalUrl.includes('dashboard.html'), 'dashboard redirected to ' + finalUrl);
                lines.push('ASSERT stayed on dashboard.html: PASS');
            }

            const probe = await probeLiveNav(page);
            lines.push('await __bcsNavLoadPromise: ' + (probe.promiseTiming?.injected ? 'PASS' : 'FAIL'));
            lines.push('timing classicToInjectedMs: ' + (probe.promiseTiming?.classicToInjectedMs ?? 'n/a'));
            lines.push('ASSERT brandHref: ' + probe.brandHref);
            lines.push('ASSERT auth: ' + probe.authTag + ' ' + probe.authLabel);

            timingLines.push('step3 ' + spec.file + ' run ' + i + ': classicToInjectedMs=' + probe.promiseTiming?.classicToInjectedMs);

            assert(probe.promiseTiming?.injected, spec.file + ' run ' + i + ': promise not injected');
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
            if (spec.name === 'dashboard') assert(page.url().includes('dashboard.html'), 'dashboard redirect');
            await page.waitForSelector('nav.nav-premium .nav-shimmer-ring', { timeout: 8000 });
            const shotPath = path.join(SCRATCH, 'nav-desktop-' + spec.name + '-run' + i + '.png');
            await page.locator('nav.nav-premium').screenshot({ path: shotPath });
            lines.push('PASS ' + path.basename(shotPath) + ' (' + fs.statSync(shotPath).size + ' bytes)');
        }
    }
    await browser.close();
    fs.writeFileSync(path.join(SCRATCH, 'playwright-limitation.txt'), 'playwright OK; screenshots from shipped ROOT\n');
    return lines;
}

async function main() {
    const chromium = await loadPlaywright();
    const timingLines = ['nav-loader-timing ' + new Date().toISOString(), 'SHIPPED_ROOT=' + ROOT, ''];
    const allLines = [
        'verify-nav-premium run ' + new Date().toISOString(),
        'SHIPPED_ROOT=' + ROOT,
        'SCRATCH=' + SCRATCH,
        'markup=' + pathToFileURL(path.join(ROOT, 'assets/js/nav-markup.mjs')).href,
        'verify_script=' + pathToFileURL(import.meta.url).href,
        ''
    ];

    allLines.push(...step1SourceInspection(), '');
    runBuildersTwice();
    allLines.push('=== STEP 2: builder output (nav-markup.mjs import) ===', 'PASS', '');
    allLines.push(...step2bLoaderChainStatic(), '');

    const server = await startServer();
    try {
        allLines.push(...await step2cRuntimeLoaderIsolated(server, chromium, timingLines), '');
        allLines.push(...await step3PlaywrightPageLoads(server, chromium, timingLines), '');
        allLines.push(...checkAuthContract(), '');
        allLines.push(...checkReducedMotion(), '');
        allLines.push(...await step5Screenshots(server, chromium), '');
    } finally {
        server.close();
    }

    fs.writeFileSync(path.join(SCRATCH, 'nav-loader-timing.log'), timingLines.join('\n') + '\n');
    fs.writeFileSync(path.join(SCRATCH, 'nav-load.log'), allLines.join('\n') + '\n');
    fs.writeFileSync(path.join(SCRATCH, 'shipped-sources.txt'),
        ['assets/js/nav-markup.mjs', 'assets/js/nav-component.mjs', 'assets/js/nav-component.js',
            'scripts/verify-nav-premium.mjs', 'loader-test.html', 'index.html', 'dashboard.html'].map((f) => path.join(ROOT, f)).join('\n') + '\n');

    console.log('verify-nav-premium: PASS');
    console.log('SHIPPED_ROOT=' + ROOT);
    console.log('nav-load.log:', path.join(SCRATCH, 'nav-load.log'));
    console.log('nav-loader-timing.log:', path.join(SCRATCH, 'nav-loader-timing.log'));
}

main().catch((err) => {
    console.error('verify-nav-premium: FAIL', err.message);
    process.exit(1);
});
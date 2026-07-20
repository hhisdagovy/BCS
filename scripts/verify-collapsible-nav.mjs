#!/usr/bin/env node
/**
 * Collapsible logged-in desktop nav — drives real nav-component.js + CSS.
 * Writes evidence under SCRATCH (or scripts/.verify-scratch).
 */
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawn } from 'child_process';
import { createRequire } from 'module';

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

function step1Source() {
    const lines = ['=== STEP 1: source wiring ==='];
    const navJs = read('assets/js/nav-component.js');
    const css = read('assets/css/nav-premium.css');
    const markers = [
        ['initCollapsibleMemberNav', navJs],
        ['nav-collapsible', navJs],
        ['is-nav-expanded', navJs],
        ['__bcsSetNavExpanded', navJs],
        ['nav.nav-premium.nav-collapsible', css],
        ['--nav-collapsed-width', css],
        ['.is-nav-expanded', css]
    ];
    for (const [name, src] of markers) {
        assert(src.includes(name), 'missing ' + name);
        lines.push('PASS ' + name);
    }
    fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-source.txt'), lines.join('\n') + '\n');
    return lines;
}

function findHeadlessShell() {
    const home = process.env.HOME || '';
    const base = path.join(home, 'Library/Caches/ms-playwright');
    if (!fs.existsSync(base)) return null;
    const entries = fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort();
    for (let i = entries.length - 1; i >= 0; i--) {
        const candidate = path.join(base, entries[i], 'chrome-mac', 'headless_shell');
        if (fs.existsSync(candidate)) return candidate;
    }
    return null;
}

function startStaticServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
            if (urlPath === '/') urlPath = '/index.html';
            const filePath = path.join(ROOT, urlPath.replace(/^\//, ''));
            if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404);
                res.end('not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const types = {
                '.html': 'text/html; charset=utf-8',
                '.js': 'text/javascript; charset=utf-8',
                '.mjs': 'text/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.json': 'application/json',
                '.png': 'image/png',
                '.webp': 'image/webp',
                '.ico': 'image/x-icon',
                '.svg': 'image/svg+xml'
            };
            res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
        });
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, port, base: 'http://127.0.0.1:' + port });
        });
        server.on('error', reject);
    });
}

async function step2Headless(baseUrl) {
    const lines = ['=== STEP 2: headless expand/collapse ==='];
    const previewPath = '/scripts/fixtures/collapsible-nav-preview.html';
    const pageUrl = baseUrl + previewPath;

    let chromium;
    try {
        const require = createRequire(import.meta.url);
        // Prefer playwright if present in repo or global resolution chain
        chromium = require('playwright').chromium;
    } catch (_) {
        chromium = null;
    }

    const shell = findHeadlessShell();
    if (!chromium && !shell) {
        lines.push('SKIP headless: no playwright / headless_shell');
        fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-headless.txt'), lines.join('\n') + '\n');
        return { lines, skipped: true, pageUrl };
    }

    // Use playwright with executablePath when available
    let browser;
    try {
        if (chromium) {
            const opts = { headless: true };
            if (shell) opts.executablePath = shell;
            browser = await chromium.launch(opts);
        } else {
            // Minimal CDP runner without playwright package is brittle; mark skip with shell note
            lines.push('SKIP playwright package missing; shell at ' + shell);
            fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-headless.txt'), lines.join('\n') + '\n');
            return { lines, skipped: true, pageUrl, shell };
        }

        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        const consoleErrors = [];
        page.on('pageerror', (e) => consoleErrors.push(String(e)));
        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        await page.goto(pageUrl, { waitUntil: 'networkidle', timeout: 30000 });
        await page.waitForSelector('nav.nav-premium.nav-collapsible', { timeout: 10000 });

        const collapsed = await page.evaluate(() => {
            const nav = document.querySelector('nav.nav-premium.nav-collapsible');
            const brand = nav.querySelector('.nav-brand-lockup');
            const links = nav.querySelector('.nav-links');
            const menu = nav.querySelector('.nav-member-menu');
            const csLinks = getComputedStyle(links);
            const csNav = getComputedStyle(nav);
            return {
                hasClass: nav.classList.contains('nav-collapsible'),
                expanded: nav.classList.contains('is-nav-expanded'),
                aria: brand.getAttribute('aria-expanded'),
                brandVisible: getComputedStyle(brand).visibility !== 'hidden' && brand.getBoundingClientRect().width > 40,
                wordmark: !!nav.querySelector('.nav-brand-wordmark'),
                crest: !!nav.querySelector('.nav-brand-crest'),
                linksVisibility: csLinks.visibility,
                linksOpacity: csLinks.opacity,
                linksPointer: csLinks.pointerEvents,
                menuVisibility: getComputedStyle(menu).visibility,
                navWidth: Math.round(nav.getBoundingClientRect().width),
                navCenterX: Math.round(nav.getBoundingClientRect().left + nav.getBoundingClientRect().width / 2),
                viewportCenterX: Math.round(window.innerWidth / 2),
                historyHref: (nav.querySelector('.nav-links a[href*="signal-history"]') || {}).href || null
            };
        });

        assert(collapsed.hasClass, 'missing nav-collapsible');
        assert(!collapsed.expanded, 'must start collapsed');
        assert(collapsed.aria === 'false', 'aria-expanded false when collapsed');
        assert(collapsed.brandVisible, 'brand must be visible');
        assert(collapsed.wordmark && collapsed.crest, 'crest + wordmark required');
        assert(collapsed.linksVisibility === 'hidden' || Number(collapsed.linksOpacity) === 0, 'links hidden when collapsed');
        assert(Math.abs(collapsed.navCenterX - collapsed.viewportCenterX) < 24, 'nav not top-centered');
        assert(collapsed.navWidth < 400, 'collapsed width should be pill-sized, got ' + collapsed.navWidth);
        assert(collapsed.historyHref && /signal-history/.test(collapsed.historyHref), 'HISTORY href present');

        await page.screenshot({ path: path.join(SCRATCH, 'nav-collapsed.png'), fullPage: false });
        fs.writeFileSync(path.join(SCRATCH, 'nav-collapsed.json'), JSON.stringify(collapsed, null, 2));
        lines.push('PASS collapsed resting state (w=' + collapsed.navWidth + ')');

        await page.click('.nav-brand-lockup', { noWaitAfter: true });
        await page.waitForFunction(() => {
            const nav = document.querySelector('nav.nav-premium.nav-collapsible');
            return !!(nav && nav.classList.contains('is-nav-expanded'));
        }, { timeout: 5000 });
        await page.waitForTimeout(450);

        const expanded = await page.evaluate(() => {
            const nav = document.querySelector('nav.nav-premium.nav-collapsible');
            if (!nav) return { missing: true };
            const brand = nav.querySelector('.nav-brand-lockup');
            const links = nav.querySelector('.nav-links');
            const menu = nav.querySelector('.nav-member-menu');
            const csLinks = getComputedStyle(links);
            return {
                expanded: nav.classList.contains('is-nav-expanded'),
                aria: brand.getAttribute('aria-expanded'),
                linksVisibility: csLinks.visibility,
                linksOpacity: csLinks.opacity,
                linksPointer: csLinks.pointerEvents,
                menuVisibility: getComputedStyle(menu).visibility,
                navWidth: Math.round(nav.getBoundingClientRect().width),
                historyText: (nav.querySelector('.nav-links a[href*="signal-history"]') || {}).textContent || '',
                toolsPresent: !!nav.querySelector('.nav-about-trigger'),
                memberMenu: !!menu
            };
        });

        assert(expanded.expanded, 'must expand on brand click');
        assert(expanded.aria === 'true', 'aria-expanded true when open');
        assert(expanded.linksVisibility === 'visible', 'links visible when open');
        assert(Number(expanded.linksOpacity) > 0.5, 'links opacity when open');
        assert(expanded.navWidth > collapsed.navWidth + 80, 'bar must grow L↔R from pill');
        assert(/HISTORY/i.test(expanded.historyText), 'HISTORY reachable');
        assert(expanded.toolsPresent && expanded.memberMenu, 'tools + avatar present when open');

        await page.screenshot({ path: path.join(SCRATCH, 'nav-expanded.png'), fullPage: false });
        fs.writeFileSync(path.join(SCRATCH, 'nav-expanded.json'), JSON.stringify(expanded, null, 2));
        lines.push('PASS expanded after brand click (w=' + expanded.navWidth + ')');

        // Outside click collapses
        await page.mouse.click(20, 400);
        await page.waitForTimeout(400);
        const afterOutside = await page.evaluate(() => {
            const nav = document.querySelector('nav.nav-premium.nav-collapsible');
            return {
                expanded: nav.classList.contains('is-nav-expanded'),
                aria: nav.querySelector('.nav-brand-lockup').getAttribute('aria-expanded')
            };
        });
        assert(!afterOutside.expanded && afterOutside.aria === 'false', 'outside click must collapse');
        lines.push('PASS outside click collapses');

        // Escape collapses
        await page.click('.nav-brand-lockup');
        await page.waitForTimeout(300);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        const afterEsc = await page.evaluate(() => document.querySelector('nav.nav-premium.nav-collapsible').classList.contains('is-nav-expanded'));
        assert(!afterEsc, 'Escape must collapse');
        lines.push('PASS Escape collapses');

        // Tools dropdown still works when expanded
        await page.click('.nav-brand-lockup');
        await page.waitForTimeout(350);
        await page.click('.nav-about-trigger');
        await page.waitForTimeout(250);
        const toolsOpen = await page.evaluate(() => {
            const dd = document.querySelector('.nav-about-item.magnetic-dropdown');
            return dd && dd.classList.contains('is-open');
        });
        assert(toolsOpen, 'TOOLS dropdown should open when bar expanded');
        lines.push('PASS TOOLS dropdown when expanded');

        const hardErrors = consoleErrors.filter((e) => !/favicon|FontAwesome|fonts\.googleapis|Failed to load resource|404/i.test(e));
        assert(hardErrors.length === 0, 'console errors: ' + hardErrors.join(' | '));
        lines.push('PASS no hard console errors');
        lines.push('URL ' + pageUrl);

        fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-headless.txt'), lines.join('\n') + '\n');
        await browser.close();
        return { lines, skipped: false, pageUrl, collapsed, expanded };
    } catch (err) {
        if (browser) await browser.close().catch(() => {});
        throw err;
    }
}

async function main() {
    const all = [];
    all.push(...step1Source());

    const { server, base } = await startStaticServer();
    try {
        const result = await step2Headless(base);
        all.push(...result.lines);
        fs.writeFileSync(
            path.join(SCRATCH, 'collapsible-nav-summary.txt'),
            all.join('\n') + '\n\npreview: ' + result.pageUrl + '\n'
        );
        console.log(all.join('\n'));
        console.log('preview: ' + result.pageUrl);
        if (result.skipped) {
            console.log('NOTE: headless interaction skipped — source gate passed; open preview URL for visual check');
            process.exitCode = 0;
        }
    } finally {
        server.close();
    }
}

main().catch((err) => {
    console.error(err);
    fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-error.txt'), String(err && err.stack || err));
    process.exit(1);
});

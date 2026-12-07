#!/usr/bin/env node
/**
 * Collapsible site-wide desktop nav — drives real nav-component.js + CSS.
 * Covers public marketing and internal member shells.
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
        ['initCollapsibleNav', navJs],
        ['nav-collapsible', navJs],
        ['is-nav-expanded', navJs],
        ['__bcsSetNavExpanded', navJs],
        ['syncBrandDisclosure', navJs],
        ['.nav-brand-lockup::after', css],
        ["classList.contains('nav-premium')", navJs],
        ['nav.nav-premium.nav-collapsible', css],
        ['--nav-collapsed-width', css],
        ['.is-nav-expanded', css]
    ];
    for (const [name, src] of markers) {
        assert(src.includes(name), 'missing ' + name);
        lines.push('PASS ' + name);
    }
    assert(!navJs.includes('initCollapsibleMemberNav'), 'old member-only init name must be gone');
    assert(
        !/querySelector\('\.nav-member-menu'\)\) return/.test(navJs),
        'must not early-return only when member menu is missing'
    );
    lines.push('PASS site-wide gate (not member-only)');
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
        chromium = require(process.env.PLAYWRIGHT_MODULE || 'playwright').chromium;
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
            if (process.env.CHROME_PATH || shell) opts.executablePath = process.env.CHROME_PATH || shell;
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

        async function readNavState() {
            return page.evaluate(() => {
                const nav = document.querySelector('nav.nav-premium.nav-collapsible');
                const links = nav.querySelector('.nav-links');
                const csLinks = getComputedStyle(links);
                return {
                    expanded: nav.classList.contains('is-nav-expanded'),
                    aria: nav.querySelector('.nav-brand-lockup').getAttribute('aria-expanded'),
                    chevron: getComputedStyle(nav.querySelector('.nav-brand-lockup'), '::after').content !== 'none',
                    linksVisibility: csLinks.visibility,
                    linksOpacity: csLinks.opacity,
                    navWidth: Math.round(nav.getBoundingClientRect().width),
                    scrollY: Math.round(window.scrollY)
                };
            });
        }

        async function scrollTo(y) {
            await page.evaluate((target) => window.scrollTo(0, target), y);
            await page.waitForTimeout(320);
        }

        async function runShell(label, shellUrl) {
            await page.goto(shellUrl, { waitUntil: 'networkidle', timeout: 30000 });
            await page.waitForSelector('nav.nav-premium.nav-collapsible', { timeout: 10000 });
            await page.waitForTimeout(200);

            const onLoad = await readNavState();
            assert(onLoad.scrollY === 0, label + ' fixture must load at scroll top');
            assert(!onLoad.expanded && onLoad.aria === 'false', label + ' must start collapsed');
            assert(onLoad.chevron, label + ' collapsed brand must hint that it opens');
            assert(onLoad.linksVisibility === 'hidden', label + ' links hidden until opened');
            const opener = page.getByRole('button', { name: 'Open navigation' });
            await opener.focus();
            await page.keyboard.press('Space');
            await page.waitForFunction(() => document.querySelector('nav.nav-premium').dataset.navExpanded === 'true');
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.querySelector('nav.nav-premium').dataset.navExpanded === 'false');
            assert(await opener.evaluate((el) => el === document.activeElement), label + ' Escape returns focus to opener');
            lines.push('PASS ' + label + ' collapsed on load with chevron and keyboard disclosure');

            await scrollTo(600);
            const collapsed = await page.evaluate(() => {
                const nav = document.querySelector('nav.nav-premium.nav-collapsible');
                const brand = nav.querySelector('.nav-brand-lockup');
                const links = nav.querySelector('.nav-links');
                const csLinks = getComputedStyle(links);
                return {
                    hasClass: nav.classList.contains('nav-collapsible'),
                    expanded: nav.classList.contains('is-nav-expanded'),
                    aria: brand.getAttribute('aria-expanded'),
                    brandVisible: getComputedStyle(brand).visibility !== 'hidden' && brand.getBoundingClientRect().width > 40,
                    wordmark: !!nav.querySelector('.nav-brand-wordmark'),
                    crest: !!nav.querySelector('.nav-brand-crest'),
                    linksVisibility: csLinks.visibility,
                    linksOpacity: csLinks.opacity,
                    navWidth: Math.round(nav.getBoundingClientRect().width),
                    navCenterX: Math.round(nav.getBoundingClientRect().left + nav.getBoundingClientRect().width / 2),
                    viewportCenterX: Math.round(window.innerWidth / 2),
                    hasStocks: !!nav.querySelector('.nav-stocks-trigger'),
                    hasTradeDesk: !!nav.querySelector('.nav-links a[href*="trade-desk"]'),
                    hasLogin: !!nav.querySelector('.nav-auth-chip'),
                    hasMemberMenu: !!nav.querySelector('.nav-member-menu')
                };
            });

            assert(collapsed.hasClass, label + ' missing nav-collapsible');
            assert(!collapsed.expanded, label + ' must collapse once scrolled off the top');
            assert(collapsed.aria === 'false', label + ' aria-expanded false when collapsed');
            assert(collapsed.brandVisible, label + ' brand must be visible');
            assert(collapsed.wordmark && collapsed.crest, label + ' crest + wordmark required');
            assert(collapsed.linksVisibility === 'hidden' || Number(collapsed.linksOpacity) === 0, label + ' links hidden when collapsed');
            assert(Math.abs(collapsed.navCenterX - collapsed.viewportCenterX) < 24, label + ' nav not top-centered');
            assert(collapsed.navWidth < 400, label + ' collapsed width should be pill-sized, got ' + collapsed.navWidth);
            if (label === 'public') {
                assert(collapsed.hasStocks, 'public shell must include SUPPORTED EQUITIES');
                assert(collapsed.hasLogin, 'public shell must include Login chip');
                assert(!collapsed.hasMemberMenu, 'public shell must not show member menu');
            } else {
                assert(collapsed.hasTradeDesk, 'internal shell must include Trade Desk');
                assert(collapsed.hasMemberMenu, 'internal shell must include member menu');
            }

            await page.screenshot({ path: path.join(SCRATCH, 'nav-collapsed-' + label + '.png'), fullPage: false });
            lines.push('PASS ' + label + ' collapsed (w=' + collapsed.navWidth + ')');

            await page.click('.nav-brand-lockup', { noWaitAfter: true });
            await page.waitForFunction(() => {
                const nav = document.querySelector('nav.nav-premium.nav-collapsible');
                return !!(nav && nav.classList.contains('is-nav-expanded'));
            }, { timeout: 5000 });
            await page.waitForTimeout(200);

            const expanded = await page.evaluate((label) => {
                const nav = document.querySelector('nav.nav-premium.nav-collapsible');
                const brand = nav.querySelector('.nav-brand-lockup');
                const links = nav.querySelector('.nav-links');
                const csLinks = getComputedStyle(links);
                return {
                    expanded: nav.classList.contains('is-nav-expanded'),
                    aria: brand.getAttribute('aria-expanded'),
                    chevron: getComputedStyle(brand, '::after').content !== 'none',
                    linksVisibility: csLinks.visibility,
                    linksOpacity: csLinks.opacity,
                    navWidth: Math.round(nav.getBoundingClientRect().width),
                    menuTrigger: !!nav.querySelector(label === 'public' ? '.nav-about-trigger' : '.nav-member-avatar')
                };
            }, label);

            assert(expanded.expanded, label + ' must expand on brand click');
            assert(!expanded.chevron, label + ' chevron hidden when open');
            assert(expanded.linksVisibility === 'visible', label + ' links visible when open');
            assert(Number(expanded.linksOpacity) > 0.5, label + ' links opacity when open');
            assert(expanded.navWidth > collapsed.navWidth + 80, label + ' bar must grow L↔R from pill');
            assert(expanded.menuTrigger, label + ' secondary menu trigger present when open');

            await page.screenshot({ path: path.join(SCRATCH, 'nav-expanded-' + label + '.png'), fullPage: false });
            lines.push('PASS ' + label + ' expanded (w=' + expanded.navWidth + ')');

            await page.mouse.click(20, 400);
            await page.waitForTimeout(250);
            const afterOutside = await page.evaluate(() => {
                const nav = document.querySelector('nav.nav-premium.nav-collapsible');
                return {
                    expanded: nav.classList.contains('is-nav-expanded'),
                    aria: nav.querySelector('.nav-brand-lockup').getAttribute('aria-expanded')
                };
            });
            assert(!afterOutside.expanded && afterOutside.aria === 'false', label + ' outside click must collapse');
            lines.push('PASS ' + label + ' outside click collapses');

            await page.click('.nav-brand-lockup', { noWaitAfter: true });
            await page.waitForTimeout(200);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(200);
            const afterEsc = await page.evaluate(() => document.querySelector('nav.nav-premium.nav-collapsible').classList.contains('is-nav-expanded'));
            assert(!afterEsc, label + ' Escape must collapse');
            lines.push('PASS ' + label + ' Escape collapses');

            await page.click('.nav-brand-lockup', { noWaitAfter: true });
            await page.waitForTimeout(250);
            if (label === 'public') {
                await page.click('.nav-about-trigger');
                await page.waitForSelector('.nav-about-item.magnetic-dropdown.is-open');
            } else {
                await page.click('summary.nav-member-avatar');
                await page.waitForSelector('.nav-member-menu[open]');
            }
            lines.push('PASS ' + label + ' dropdown when expanded');

            /* A manual open away from the top survives further scrolling */
            await scrollTo(900);
            const afterHeldScroll = await readNavState();
            assert(afterHeldScroll.expanded, label + ' manual open must survive scrolling');
            lines.push('PASS ' + label + ' manual open survives scroll');

            await page.keyboard.press('Escape');
            await scrollTo(0);
            const backAtTop = await readNavState();
            assert(!backAtTop.expanded, label + ' scroll-to-top must not reopen the tray');
            assert(backAtTop.aria === 'false', label + ' remains a disclosure after scrolling');
            lines.push('PASS ' + label + ' remains compact after scrolling back to top');

            return { collapsed, expanded };
        }

        const publicResult = await runShell('public', pageUrl + '?nav=public');
        const internalResult = await runShell('internal', pageUrl + '?nav=internal');

        const hardErrors = consoleErrors.filter((e) => !/favicon|FontAwesome|fonts\.googleapis|Failed to load resource|404/i.test(e));
        assert(hardErrors.length === 0, 'console errors: ' + hardErrors.join(' | '));
        lines.push('PASS no hard console errors');
        lines.push('URL ' + pageUrl);

        fs.writeFileSync(path.join(SCRATCH, 'collapsible-nav-headless.txt'), lines.join('\n') + '\n');
        await browser.close();
        return { lines, skipped: false, pageUrl, collapsed: publicResult.collapsed, expanded: publicResult.expanded, internal: internalResult };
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

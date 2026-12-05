import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

// Actual dashboard markup and styles, isolated from member authentication and
// third-party widgets. Every weather response here is a deterministic fixture.
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(new URL('..', import.meta.url).pathname);
const html = readFileSync(resolve(root, 'dashboard.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/body>/i, '<script src="/assets/js/backend-signals-dots.js"></script><script src="/assets/js/backend-signals-pnl.js"></script><script src="/assets/js/backend-signals.js"></script><script src="/assets/js/pages/dashboard.js"></script><script type="module" src="/assets/js/signal-channels.js"></script></body>');
const server = createServer((req, res) => {
    if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
    const path = resolve(root, '.' + req.url.split('?')[0]);
    if (!path.startsWith(root + '/')) { res.writeHead(403).end(); return; }
    try {
        const content = readFileSync(path);
        res.setHeader('Content-Type', ({ '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript' })[extname(path)] || 'application/octet-stream');
        res.end(content);
    } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
let assertions = 0;
function check(value, expected) { assert.deepEqual(value, expected); assertions++; }
const item = (ticker, rank, total_r, status, kind = 'win', count = 2) => ({ ticker, rank, total_r, status, closed_count: 3, missing_r: 0, streak: { kind, count } });
let report = {
    as_of: '2026-10-04T18:00:00Z', window_start: '2026-09-08', window_end: '2026-10-02',
    engines: [item('NVDA', 1, 5, 'hot'), item('AAPL', 2, 2, 'hot'), item('SPY', 3, 0, 'flat', 'flat', 1),
        item('META', 4, -1, 'cold', 'loss', 3), { ...item('AMZN', null, null, 'incomplete'), missing_r: 1 }]
};
let failure = false;
let requests = 0;
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://api.bluechipsignals.online/api/signals/engine-weather', async route => {
        requests++;
        await route.fulfill({ status: failure ? 503 : 200, contentType: 'application/json', body: JSON.stringify(report) });
    });
    await page.route('https://**/*', route => route.abort());
    // Register the fixture last so it takes precedence over third-party blocking.
    await page.unroute('https://api.bluechipsignals.online/api/signals/engine-weather');
    await page.route('https://api.bluechipsignals.online/api/signals/engine-weather', async route => {
        requests++;
        await route.fulfill({ status: failure ? 503 : 200, contentType: 'application/json', body: JSON.stringify(report) });
    });
    await page.clock.install();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const panel = page.locator('.sc2-panel');
    await panel.locator('[data-ticker="NVDA"] .sc2-card-face [data-weather-r]').filter({ hasText: '+5.00R' }).waitFor();
    check(await panel.locator('.sc2-carousel-track > .stock-row').evaluateAll(rows => rows.map(row => row.dataset.ticker)), ['NVDA', 'AAPL', 'SPY', 'META', 'AMZN', 'TSLA', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL']);
    check(await panel.locator('[data-ticker="NVDA"] .sc2-card-face [data-weather-r]').innerText(), '+5.00R');
    check(await panel.locator('[data-ticker="SPY"] .sc2-card-face [data-weather-r]').innerText(), '0.00R');
    check(await panel.locator('[data-ticker="META"] .sc2-card-face [data-weather-streak]').innerText(), '3 losses in a row');
    check(await panel.locator('[data-ticker="AMZN"] .sc2-card-face [data-weather-rank]').innerText(), 'Unranked');
    check(await panel.locator('[data-ticker="AMZN"] .sc2-card-face [data-weather-r]').innerText(), 'N/A');
    check(await panel.locator('[data-ticker="AMZN"] .sc2-card-face [data-weather-state]').innerText(), 'Incomplete');
    check(await panel.locator('[data-ticker="TSLA"] .sc2-card-face [data-weather-state]').innerText(), 'Not ranked');
    check(await panel.locator('[data-ticker="NVDA"] .sc2-card-face [data-weather-sample]').innerText(), '3 closed trades / small sample');
    const meta = panel.locator('[data-ticker="META"] .sc2-card-face');
    await page.evaluate(() => {
        window.fixtureTrades = [{ id: 'meta-fixture', stock: 'META', price: 100,
            timestamp: '2026-10-06T14:00:00Z', status: 'Stopped', exit_price: 99,
            exit_reason: 'Initial stop hit', contract: { type: 'CALL', strike: 100,
                premium: 2.25, expiration: '2026-10-09' },
            context_json: { story_member: 'Illustrative AI entry explanation.' } }];
        window.BCSSignals.rerenderHero = () => window.renderHeroSignals(window.fixtureTrades);
        window.renderHeroSignals(window.fixtureTrades);
    });
    await meta.focus(); await page.keyboard.press('Enter');
    check(await panel.locator('.sc2-selected').getAttribute('data-ticker'), 'META');
    await panel.locator('.sc2-detail-slot .sc-trade-head').click();
    const tradeBefore = await panel.locator('.sc2-detail-slot .sc-trade.expanded').innerText();
    check(tradeBefore.includes('Illustrative AI entry explanation.'), true);
    check(tradeBefore.includes('AI-generated context'), true);
    await meta.focus();
    report.engines = [item('META', 1, 7, 'hot'), item('NVDA', 2, 5, 'hot'), item('AAPL', 3, 2, 'hot'), item('SPY', 4, 0, 'flat'), report.engines[4]];
    await page.clock.runFor(30001);
    await panel.locator('[data-ticker="META"] .sc2-card-face [data-weather-r]').filter({ hasText: '+7.00R' }).waitFor();
    check(await panel.locator('.sc2-carousel-track > .stock-row').first().getAttribute('data-ticker'), 'META');
    check(await panel.locator('.sc2-selected').getAttribute('data-ticker'), 'META');
    check(await page.evaluate(() => document.activeElement.closest('.stock-row')?.dataset.ticker), 'META');
    check(await panel.locator('.sc2-detail-slot .sc-trade.expanded').innerText(), tradeBefore);
    check(await panel.locator('.sc2-detail-slot .sc-trade-head').getAttribute('aria-expanded'), 'true');
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.waitForFunction(() => document.querySelector('.card-stocks').classList.contains('sc2-grid-mode'));
    check(await panel.locator('[data-ticker="META"] .stock-row-main [data-weather-r]').innerText(), '+7.00R');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction(() => !document.querySelector('.card-stocks').classList.contains('sc2-grid-mode'));
    failure = true;
    await page.clock.runFor(30001);
    await panel.locator('[data-ticker="META"] .sc2-card-face [data-weather-r]').filter({ hasText: '+7.00R' }).waitFor();
    check(await panel.locator('[data-ticker="META"] .sc2-card-face [data-weather-r]').innerText(), '+7.00R');
    failure = false;
    await page.clock.runFor(30001);
    await panel.locator('[data-ticker="META"] .sc2-card-face [data-weather-r]').filter({ hasText: '+7.00R' }).waitFor();
    check(requests >= 4, true);
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await panel.scrollIntoViewIfNeeded();
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        check(await panel.locator('.sc2-carousel-track > .stock-row').count(), 20);
        if (width === 390) {
            /* Mobile is the rows view, so the card face is hidden; the row
             * is the visible surface to measure. */
            const rowBox = await panel.locator('.stock-row-main').first().boundingBox();
            check(rowBox.width >= 140, true);
        } else {
            const bounds = await panel.locator('.sc2-card-face').first().boundingBox();
            check(bounds.width >= 140, true);
        }
        await panel.screenshot({ path: '/tmp/engine-weather-' + width + '.png' });
    }
    check(errors, []);
    const firstFailure = await browser.newPage();
    await firstFailure.route('https://**/*', route => route.fulfill({ status: 503, body: '{}' }));
    await firstFailure.goto('http://127.0.0.1:' + server.address().port);
    await firstFailure.locator('[data-ticker="SPY"] .sc2-card-face [data-weather-r]').filter({ hasText: 'N/A' }).waitFor();
    check(await firstFailure.locator('[data-ticker="SPY"] .sc2-card-face [data-weather-r]').innerText(), 'N/A');
    console.log(assertions + ' Engine Weather browser assertions passed (deterministic fixtures).');
} finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
}

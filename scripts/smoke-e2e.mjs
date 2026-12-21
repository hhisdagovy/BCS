#!/usr/bin/env node
/**
 * Playwright smoke suite — the four money-path page flows, no real payment.
 *
 *   1. / loads, nav injects, crest pill expands, Company dropdown opens
 *   2. /pricing.html checkout, with Stripe.js and the session endpoint
 *      stubbed at the network layer: terms gate the session, the browser
 *      sends a plan id and never a price, no card fields of our own exist,
 *      PayPal opens the right real link per plan (blocked, no payment),
 *      and the return landing renders the session's real status
 *   3. /dashboard.html unauthenticated redirects to login (auth-gate chain)
 *   4. /login.html renders the credentials form
 *
 * Serves the site via scripts/serve-local.mjs (which injects config from .env)
 * on a free port. Exits non-zero on the first failure.
 *
 * Run: node scripts/smoke-e2e.mjs
 * CI expects: .env with VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY.
 */
import { spawn } from 'child_process';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const freePort = () => new Promise((res) => {
    const s = net.createServer();
    s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});

async function waitFor(url, tries = 60) {
    for (let i = 0; i < tries; i++) {
        try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`server did not come up at ${url}`);
}

const results = [];
function pass(name) { results.push(name); console.log(`PASS  ${name}`); }

const port = await freePort();
const server = spawn('node', [path.join(__dirname, 'serve-local.mjs'), '--port', String(port)], {
    cwd: ROOT, stdio: 'ignore',
});
const BASE = `http://127.0.0.1:${port}`;

let browser;
try {
    await waitFor(`${BASE}/index.html`);
    browser = await chromium.launch();
    const context = await browser.newContext();
    // No real payment. Stripe.js, the session endpoint, and PayPal are
    // stubbed or blocked at the network layer, and every request the sheet
    // makes is captured so the contract itself is what's under test.
    const sessionPosts = [];
    const paypalAttempts = [];
    let statusReply = { status: 'complete', payment_status: 'paid', plan: 'bundle' };
    await context.route(/https:\/\/(buy|api)\.stripe\.com\/.*/, (r) => r.abort());
    await context.route('https://js.stripe.com/**', (r) => r.fulfill({
        contentType: 'text/javascript',
        body: `window.Stripe = function (key) { return {
            initEmbeddedCheckout: async function (opts) {
                window.__stripeStub = { key: key, clientSecret: opts.clientSecret };
                return {
                    mount: function (sel) {
                        document.querySelector(sel).innerHTML = '<iframe title="Stripe Embedded Checkout (stub)" style="width:100%;height:480px;border:0"></iframe>';
                    },
                    destroy: function () {}
                };
            }
        }; };`,
    }));
    await context.route('**/assets/js/checkout-config.js', (r) => r.fulfill({
        contentType: 'text/javascript',
        body: "export const SUPABASE_URL = 'https://checkout.test';",
    }));
    await context.route('https://checkout.test/functions/v1/create-checkout-session**', async (r) => {
        if (r.request().method() === 'POST') {
            sessionPosts.push(JSON.parse(r.request().postData() || '{}'));
            return r.fulfill({ contentType: 'application/json',
                body: JSON.stringify({ clientSecret: 'cs_stub_secret', publishableKey: 'pk-stub' }) });
        }
        return r.fulfill({ contentType: 'application/json', body: JSON.stringify(statusReply) });
    });
    await context.route(/https:\/\/www\.paypal\.com\/.*/, (r) => { paypalAttempts.push(r.request().url()); r.abort(); });

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') console.log('  console:', m.text().slice(0, 200)); });

    // ── 1. home + nav dropdown (#410 pattern) ──
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    // nav-component.js swaps the placeholder for <nav class="nav-premium"> at load
    await page.waitForSelector('nav.nav-premium a', { timeout: 15000 });
    pass('home: nav component injected');

    // Site-wide desktop nav rests as a crest pill; expand before link clicks.
    const brand = page.locator('nav.nav-premium .nav-brand-lockup').first();
    await brand.waitFor({ state: 'visible', timeout: 10000 });
    const navCollapsed = await page.locator('nav.nav-premium.nav-collapsible:not(.is-nav-expanded)').count();
    if (navCollapsed > 0) {
        await brand.click({ noWaitAfter: true });
        await page.waitForSelector('nav.nav-premium.is-nav-expanded', { timeout: 5000 });
        await page.waitForTimeout(200); // width anim
    }
    pass('home: collapsible nav expanded for interaction');

    const company = page.locator('nav.nav-premium .nav-about-trigger, nav.nav-premium a.nav-about-trigger').filter({ hasText: /company/i }).first();
    await company.waitFor({ state: 'visible', timeout: 10000 });
    await company.click();
    await page.waitForTimeout(600); // deck animation
    const dropdownVisible = await page.locator('nav.nav-premium .nav-about-dropdown a, nav.nav-premium .magnetic-dropdown.is-open a').first().isVisible();
    if (!dropdownVisible) throw new Error('Company dropdown did not open');
    pass('home: Company dropdown opens');

    // Carry the landing page quotes through the actual checkout summary.
    const quotes = await page.locator('.home-plans a').evaluateAll(cards => cards.map(card => ({
        href: card.getAttribute('href'),
        name: card.querySelector('h3').textContent,
        scope: card.querySelector('.home-scope').textContent,
        artwork: card.querySelector('.pr-photo').getAttribute('src'),
        price: card.querySelector('.home-price').textContent,
    })));
    if (quotes.length !== 3) throw new Error('Expected three homepage membership prices');

    // ── 2. pricing + the checkout sheet ──
    await page.goto(`${BASE}/pricing.html`, { waitUntil: 'domcontentloaded' });
    if (await page.locator('a[href^="https://buy.stripe.com/"]').count()) {
        throw new Error('a Payment Link anchor survived on pricing');
    }
    // Build comparison. Switch use without resetting the period or either slider choice.
    const calculator = page.locator('#build-it-yourself');
    const choose = name => calculator.getByRole('button', { name, exact: true }).click();
    async function checkEstimate(first, later, recurring = false) {
        const values = await calculator.evaluate(section => {
            const dollars = el => el.textContent === 'Excluded' ? 0 : Number(el.textContent.replace(/[$,]/g, ''));
            const value = selector => dollars(section.querySelector(selector));
            return [
                value('#rc-total'), value('#rc-later'),
                ...[...section.querySelectorAll('#rc-stops:not([hidden]) [aria-pressed=true] span')].map(dollars),
                [...section.querySelectorAll('.rc-row b')].reduce((sum, el) => sum + dollars(el), 0)
            ];
        });
        const [shown, other] = recurring ? [later, first] : [first, later];
        const signals = await calculator.locator('#rc-feed').isVisible();
        const expected = signals ? [shown, other, shown] : [shown, other, shown, shown];
        if (values.join() !== expected.join()) {
            throw new Error(`Expected build costs ${shown} and ${other}, got ${values}`);
        }
    }
    await checkEstimate(61291, 8987);
    await choose('Each year after');
    await checkEstimate(61291, 8987, true);
    await choose('Commercial');
    await checkEstimate(206135, 140755, true);
    await choose('Signals only');
    if (await calculator.locator('#rc-range').isVisible()) throw new Error('Signals should hide subscriber counts');
    await checkEstimate(186635, 121255, true);
    await choose('First year');
    await checkEstimate(186635, 121255);
    await calculator.locator('#rc-category').uncheck();
    await checkEstimate(162635, 97255);
    await choose('Fair market value');
    await checkEstimate(138647, 73267);
    await calculator.locator('#rc-category').check();
    await checkEstimate(162647, 97267);
    await choose('Live quotes');
    await checkEstimate(206135, 140755);
    await choose('Each year after');
    await calculator.locator('#rc-range').press('End');
    await choose('First year');
    await checkEstimate(242135, 176755);
    await choose('Personal');
    await checkEstimate(61291, 8987);
    pass('pricing: personal and commercial build costs reconcile across periods');

    const PAYPAL = {
        single: 'https://www.paypal.com/ncp/payment/M8EFBDUFM3L8N',
        bundle: 'https://www.paypal.com/ncp/payment/WQBC88N644RCU',
    };
    for (const id of ['single', 'bundle', 'oculus']) {
        await page.locator(`#${id} .pr-plan-cta`).click();
        await page.waitForSelector('#co-overlay.co-open');
        await page.waitForTimeout(600); // sheet entrance
        const quote = quotes.find(item => item.href === '/pricing#' + id);
        const amount = await page.textContent('#co-amount');
        if (!quote || quote.name !== await page.textContent('#co-plan') ||
            quote.scope !== await page.textContent(`#${id} .pr-descriptor`) ||
            quote.price !== amount + 'lifetime' || !/^lifetime/i.test(await page.textContent('#co-per'))) {
            throw new Error(`Homepage quote differs from pricing or checkout for ${id}`);
        }
        const column = ['single', 'bundle', 'oculus'].indexOf(id);
        const rate = await page.locator('.pr-compare tr').filter({ hasText: 'Future annual rate' }).locator('td').nth(column).innerText();
        const dollars = value => Number(value.replace(/[$,]/g, ''));
        const saved = dollars(rate) - dollars(amount);
        const saving = 'Save $' + saved.toLocaleString('en-US') + ' · ' + Math.round(100 * saved / dollars(rate)) + '%';
        const comparison = 'vs. one year at the future ' + rate + ' rate';
        if (await page.textContent('#co-saving-strong') !== saving ||
            await page.textContent('#co-saving-rest') !== comparison ||
            await page.textContent(`#${id}-saving`) !== saving + ' ' + comparison) {
            throw new Error('Annual savings mismatch for ' + id);
        }
        if (quote.artwork !== await page.getAttribute(`#${id} .pr-photo`, 'src')) {
            throw new Error(`Mismatched homepage and pricing artwork for ${id}`);
        }
        pass(`home: ${id} link, artwork, coverage and price match pricing and checkout`);
        // The terms checkbox is the only input we own. Card fields are Stripe's.
        const inputs = await page.locator('#co-sheet input').count();
        if (inputs !== 1) throw new Error(`expected only the terms checkbox, found ${inputs} inputs`);
        if (!(await page.locator('#co-paypal').isDisabled())) throw new Error('PayPal live before terms');
        // Oculus has no PayPal link, so the whole block stays out of its
        // sheet. A dead button under a card form reads as broken.
        const paypalHidden = await page.locator('#co-paypal-block').evaluate((el) => el.hidden);
        if (paypalHidden !== (id === 'oculus')) throw new Error(`PayPal block hidden=${paypalHidden} for ${id}`);
        if (sessionPosts.some((b) => b.plan === id)) throw new Error('a session started before terms');

        await page.locator('#co-agree').check();
        await page.waitForSelector('#co-stripe iframe', { timeout: 10000 });
        const sent = sessionPosts[sessionPosts.length - 1];
        if (JSON.stringify(Object.keys(sent).sort()) !== '["plan","terms_accepted"]' || sent.plan !== id || sent.terms_accepted !== true) {
            throw new Error(`browser sent more than a plan id and terms: ${JSON.stringify(sent)}`);
        }
        const stub = await page.evaluate(() => window.__stripeStub);
        if (!stub || stub.clientSecret !== 'cs_stub_secret') throw new Error('Stripe.js never got the client secret');
        pass(`pricing: ${id} terms gate the session, plan id only, Stripe mounts`);

        if (id !== 'oculus') {
        const [popup] = await Promise.all([
            context.waitForEvent('page', { timeout: 10000 }),
            page.locator('#co-paypal').click(),
        ]);
        await popup.waitForTimeout(400);
        await popup.close();
        if (paypalAttempts[paypalAttempts.length - 1] !== PAYPAL[id]) {
            throw new Error(`PayPal for ${id} went to ${paypalAttempts[paypalAttempts.length - 1]}`);
        }
        pass(`pricing: ${id} PayPal opens its real link (blocked, no payment)`);
        } else {
            if ((await page.locator('#co-amount').textContent()) !== '$7,995') throw new Error('Oculus sheet amount drifted from the card');
            pass('pricing: oculus is card checkout only, no PayPal block, $7,995');
        }
        await page.keyboard.press('Escape');
        await page.waitForSelector('#co-overlay[hidden]', { state: 'attached' });
        await page.waitForTimeout(500);
    }

    // The return landing reads the session's real status. Paid is success;
    // a completed but unpaid session is a bank payment still settling.
    await page.goto(`${BASE}/pricing.html?checkout=return&session_id=cs_stub_paid`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('co-status-title').textContent.includes("You're in"));
    if (page.url().includes('session_id')) throw new Error('return params stayed in the URL');
    pass('pricing: paid return shows success and cleans the URL');
    statusReply = { status: 'complete', payment_status: 'unpaid', plan: 'single' };
    await page.goto(`${BASE}/pricing.html?checkout=return&session_id=cs_stub_bank`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('co-status-title').textContent.includes('settling'));
    pass('pricing: unpaid return is settling, never success');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // ── 3. dashboard auth gate ──
    await page.goto(`${BASE}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/login\.html/, { timeout: 20000 });
    pass('dashboard: unauthenticated visit redirects to login');

    // ── 4. login form ──
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    await page.waitForSelector('input[type="password"]');
    const loginBtn = await page.locator('button', { hasText: /log in/i }).first().isVisible();
    if (!loginBtn) throw new Error('login submit button not visible');
    pass('login: credentials form renders');

    const fatal = pageErrors.filter((e) => !/stripe/i.test(e)); // aborted stripe loads may throw
    if (fatal.length) throw new Error(`page errors: ${fatal.join(' | ')}`);
    pass('no unexpected page errors');

    console.log(`\nSMOKE OK — ${results.length} checks passed`);
} catch (err) {
    console.error(`\nSMOKE FAILED after ${results.length} passing checks: ${err.message}`);
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    server.kill();
}

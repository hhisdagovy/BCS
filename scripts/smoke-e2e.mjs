#!/usr/bin/env node
/**
 * Playwright smoke suite — the four money-path page flows, no real payment.
 *
 *   1. / loads, nav injects, crest pill expands, Company dropdown opens
 *   2. /pricing.html shows both Stripe Payment Link CTAs; clicking one opens
 *      a popup toward buy.stripe.com (network to Stripe blocked — no payment)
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
    // No real payment: block everything bound for Stripe, counting attempts.
    let stripeAttempts = 0;
    await context.route(/https:\/\/(buy|js|api)\.stripe\.com\/.*/, (r) => { stripeAttempts += 1; r.abort(); });

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));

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

    // ── 2. pricing + checkout redirect wiring ──
    await page.goto(`${BASE}/pricing.html`, { waitUntil: 'domcontentloaded' });
    const ctas = page.locator('a.pr-plan-cta[href^="https://buy.stripe.com/"]');
    const ctaCount = await ctas.count();
    if (ctaCount < 2) throw new Error(`expected >=2 Stripe Payment Link CTAs, found ${ctaCount}`);
    for (let i = 0; i < ctaCount; i++) {
        const target = await ctas.nth(i).getAttribute('target');
        if (target !== '_blank') throw new Error(`checkout CTA ${i} missing target=_blank`);
    }
    pass(`pricing: ${ctaCount} Stripe checkout CTAs wired`);

    const [popup] = await Promise.all([
        context.waitForEvent('page', { timeout: 10000 }),
        ctas.first().click(),
    ]);
    await popup.waitForTimeout(500);
    await popup.close();
    // The abort turns the popup into chrome-error://; the proof of the redirect
    // is the blocked request that was attempted against buy.stripe.com.
    if (stripeAttempts < 1) throw new Error('no request was attempted toward buy.stripe.com');
    pass('pricing: checkout click attempts Stripe redirect (blocked, no payment)');

    // ── 3. dashboard auth gate ──
    await page.goto(`${BASE}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/login\.html/, { timeout: 20000 });
    pass('dashboard: unauthenticated visit redirects to login');

    // ── 4. login form (two-step: email first, password after Continue) ──
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    if (await page.locator('#stepPassword').isVisible()) throw new Error('password step shown before email');
    await page.locator('#continueEmailBtn').click();
    // Empty email must not advance: native validation blocks the step.
    if (await page.locator('#stepPassword').isVisible()) throw new Error('password step shown with empty email');
    await page.locator('input[type="email"]').fill('smoke@example.com');
    await page.locator('#continueEmailBtn').click();
    await page.waitForSelector('#stepPassword input[type="password"]', { state: 'visible', timeout: 10000 });
    const loginBtn = await page.locator('button', { hasText: /log in/i }).first().isVisible();
    if (!loginBtn) throw new Error('login submit button not visible');
    pass('login: two-step credentials form renders');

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

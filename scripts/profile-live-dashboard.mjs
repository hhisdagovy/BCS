// Run only with the dedicated single-channel test account. The live site is
// unchanged. Playwright swaps the two candidate resources in this tab only.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const root = 'https://bcs.ad';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 2 });
  const safe = url => new URL(url).pathname.split('/').pop().slice(0,50);
  page.on('response', res => {
    if (res.status() >= 400) console.log('HTTP', res.status(), safe(res.url()));
  });
  page.on('requestfailed', req => console.log('Failed', safe(req.url()), req.failure()?.errorText));
  page.on('pageerror', e => console.log('Page error', e.name));
  await page.goto(root + '/login', { waitUntil: 'domcontentloaded' });
  if (new URL(page.url()).origin !== root) throw Error('Unexpected login origin');
  await page.fill('input[type=email]', process.env.E2E_TEST_EMAIL);
  await page.fill('input[type=password]', process.env.E2E_TEST_PASSWORD);
  await page.locator('#loginForm').evaluate(form => form.requestSubmit());
  await page.waitForURL(url => url.origin === root && url.pathname.startsWith('/dashboard'));
  await page.waitForFunction(() => !document.documentElement.classList.contains('bcs-auth-pending'), null, {timeout: 12000})
    .catch(() => console.log('Initial navigation pending', safe(page.url())));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
  await cdp.send('Network.emulateNetworkConditions', {offline:false, latency:120,
    downloadThroughput:200000, uploadThroughput:93750});
  await cdp.send('Emulation.setCPUThrottlingRate', {rate:4});
  await page.addInitScript(() => document.addEventListener('bcs:dashboard-ready', () => {
    requestAnimationFrame(() => requestAnimationFrame(() => window.readyAt = Math.round(performance.now())));
  }));
  let candidate = false;
  for (const [pattern, file] of [['/dashboard','dashboard.html'], ['/assets/js/pages/dashboard-app.js?*','assets/js/pages/dashboard-app.js']]) {
    const body = readFileSync(file, 'utf8');
    await page.route(root + pattern, async route => {
      const response = await route.fetch();
      if (!response.ok()) throw Error('Live resource unavailable');
      await route.fulfill({response, body: candidate ? body : await response.text()});
    });
  }
  for (candidate of [false,true,true,false,false,true]) {
    await page.goto(root + '/dashboard', {waitUntil:'commit'});
    await page.waitForFunction(() => window.readyAt, null, {timeout: 15000});
    console.log('Dashboard ready ms', candidate ? 'candidate' : 'live', await page.evaluate(() => window.readyAt));
  }
} finally {
  await browser.close();
}

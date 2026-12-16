// Measure the actual published page. No intercepted responses or synthetic sessions.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const site = 'https://bcs.ad';

export async function profileDashboard(page, runs = 5) {
  if (new URL(page.url()).origin !== site) throw Error('Expected the production test tab');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 120, downloadThroughput: 200000, uploadThroughput: 93750
  });
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
  await page.addInitScript(() => {
    document.addEventListener('bcs:dashboard-ready', () => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        window.dashboardReadyMs = Math.round(performance.now());
      }));
    }, {once: true});
  });

  const samples = [];
  for (let i = 0; i < runs; i++) {
    const response = await page.goto(site + '/dashboard', {waitUntil: 'domcontentloaded'});
    if (!response.ok() || !/^\/dashboard(\.html)?$/.test(new URL(page.url()).pathname)) {
      throw Error('Dashboard navigation failed or redirected');
    }
    const version = createHash('sha256').update(await response.body()).digest('hex');
    if (samples.length && version !== samples[0].version) throw Error('Deployment changed mid-run');
    try {
      await page.waitForFunction(() => window.dashboardReadyMs &&
        !document.documentElement.classList.contains('bcs-auth-pending'), null, {timeout: 15000});
    } catch {
      const status = await page.evaluate(() => ({
        path: location.pathname,
        pending: document.documentElement.classList.contains('bcs-auth-pending'),
        membershipRequested: performance.getEntriesByType('resource').some(e => e.name.includes('/member-onboarding'))
      }));
      throw Error('Readiness missing ' + JSON.stringify(status));
    }
    const timing = await page.evaluate(() => {
      const requests = performance.getEntriesByType('resource');
      const membership = requests.find(e => e.name.includes('/member-onboarding'));
      const app = requests.find(e => e.name.includes('/dashboard-app.js'));
      return {
        ready: window.dashboardReadyMs,
        appEnd: Math.round(app?.responseEnd),
        membershipStart: Math.round(membership?.startTime),
        membershipEnd: Math.round(membership?.responseEnd)
      };
    });
    samples.push({version, ...timing});
    console.log(JSON.stringify(samples.at(-1)));
  }
  console.log('Median ready ms', samples.map(s => s.ready).sort((a,b) => a-b)[Math.floor(runs/2)]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {E2E_TEST_EMAIL: email, E2E_TEST_PASSWORD: password} = process.env;
  if (!email || !password) throw Error('Dedicated E2E credentials required');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width:390, height:844}, isMobile:true, deviceScaleFactor:2});
    await page.goto(site + '/login', {waitUntil:'domcontentloaded'});
    if (new URL(page.url()).origin !== site) throw Error('Unexpected login origin');
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await page.locator('#loginForm').evaluate(form => form.requestSubmit());
    await page.waitForURL(url => url.origin === site && url.pathname.startsWith('/dashboard'));
    await page.waitForFunction(() => !document.documentElement.classList.contains('bcs-auth-pending') &&
      document.querySelector('#welcomeName')?.textContent.trim());
    await profileDashboard(page);
  } finally {
    await browser.close();
  }
}

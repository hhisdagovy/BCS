// BCS alerts app: independent mock-only test harness.
//
// Run:  node ~/workspace/bcs-alerts-app/tests/run.mjs
//
// The harness serves the app directory on 127.0.0.1 and drives headless
// Chromium through the window.__BCS_TEST__ seam documented in
// ../IMPLEMENTATION.md. Every fixture row below is invented for this
// file and labeled synthetic in its id and title. The harness also
// routes every browser request and aborts anything that is not the
// local server (or the fake app.example.test host it maps to the local
// server for the non-localhost check), so a run cannot touch
// production, Supabase, Calendly, or anyone else.
//
// Exit code 0 means every check passed. Screenshots land in tests/shots/.

import { chromium } from '/home/hatch/workspace/bcs-iceberg/test/node_modules/playwright-core/index.mjs';
import http from 'node:http';
import { readFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = normalize(join(HERE, '..'));
const SHOTS = join(HERE, 'shots');
mkdirSync(SHOTS, { recursive: true });
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome';

/* ---------- tiny static server, loopback only ---------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') path = '/index.html';
  if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const file = normalize(join(APP, path));
  if (!file.startsWith(APP) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return;
  }
  const body = readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream',
    'cache-control': 'no-store', 'last-modified': statSync(file).mtime.toUTCString() });
  res.end(req.method === 'HEAD' ? undefined : body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}`;
// Fake non-localhost hostname, mapped to the loopback server inside
// Chromium only (see --host-resolver-rules below). It is not a real
// host and no DNS lookup for it can leave the browser.
const REMOTE_BASE = `http://app.example.test:${PORT}`;

/* ---------- check bookkeeping ---------- */
const results = [];
let current = null;
function scenario(name) { current = { name, checks: [] }; results.push(current); }
function check(label, ok, evidence = '') {
  current.checks.push({ label, ok: !!ok, evidence: String(evidence).slice(0, 400) });
  if (!ok) console.log(`  FAIL  ${current.name} :: ${label}${evidence ? ' :: ' + evidence : ''}`);
}
const has = (hay, needle) => String(hay).includes(needle);
const lacks = (hay, needle) => !String(hay).includes(needle);

/* ---------- synthetic fixtures ----------
   Invented rows only. Prices are round teaching numbers, ids say
   synthetic, and the locked rows carry shouty markers (9999, 8888.88,
   LOCKEDSECRET) so a leak cannot hide. */
const row = (o) => ({
  id: o.id, stock: o.stock, price: null, status: 'Open',
  signal_title: 'Synthetic test engine', contract_type: 'Call', strike: null,
  premium: null, expiration: null, timestamp: null,
  tp1_at: null, tp2_at: null,
  tp1_price: null, tp2_price: null,
  tp1_premium: null, tp2_premium: null, tp3_premium: null,
  play_entry: null, play_tp1: null, play_tp2: null, play_tp3: null, play_stop: null,
  active_stop_price: null, exit_reason: null, exit_price: null, exit_premium: null,
  closed_at: null, entry_premium_real: null, exit_premium_real: null, realized_pnl: null,
  entry_premium_source: null, entry_premium_origin: null, tp1_premium_source: null,
  tp2_premium_source: null, tp3_premium_source: null, exit_premium_source: null,
  ...o });

// The ledger's recorded shape: live midpoint legs, observed entry origin.
const REC = { entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live',
  tp1_premium_source: 'midpoint', tp2_premium_source: 'midpoint',
  tp3_premium_source: 'midpoint', exit_premium_source: 'midpoint' };
const SPY_OPEN = row({ ...REC, id: '11111111-1111-4111-8111-111111111111', stock: 'SPY', status: 'Open',
  price: 600.10, contract_type: 'Call', strike: 605, premium: 2.10,
  expiration: '2026-12-24', timestamp: '2026-12-18T14:45:00Z',
  tp1_at: '2026-12-18T16:00:00Z', tp1_price: 603.40, tp1_premium: 3.00,
  play_entry: 600.10, play_tp1: 603.00, play_tp2: 606.00, play_tp3: 609.00,
  play_stop: 598.00, active_stop_price: 601.50 });
const AAPL_CLOSED = row({ ...REC, id: '33333333-3333-4333-8333-333333333333', stock: 'AAPL', status: 'Closed',
  price: 250.00, contract_type: 'Call', strike: 255, premium: 2.00,
  expiration: '2026-12-18', timestamp: '2026-12-17T15:00:00Z',
  tp1_at: '2026-12-17T17:00:00Z', tp1_price: 253.00, tp1_premium: 2.80,
  play_tp1: 253.00, play_tp2: 256.00, play_tp3: 259.00, play_stop: 248.00,
  exit_reason: 'Trailing stop', exit_price: 254.20, exit_premium: 3.50,
  closed_at: '2026-12-17T19:30:00Z' });
const MSFT_CLOSED_LOSS = row({ ...REC, id: '44444444-4444-4444-8444-444444444444', stock: 'MSFT', status: 'Closed',
  price: 500.00, contract_type: 'Put', strike: 495, premium: 3.00,
  expiration: '2026-12-18', timestamp: '2026-12-16T15:00:00Z',
  play_tp1: 494.00, play_tp2: 490.00, play_tp3: 486.00, play_stop: 503.00,
  exit_reason: 'Initial stop', exit_price: 503.10, exit_premium: 1.20,
  closed_at: '2026-12-16T18:00:00Z' });
const SPY_CLOSED = row({ ...REC, id: '22222222-2222-4222-8222-222222222222', stock: 'SPY', status: 'Closed',
  price: 598.00, contract_type: 'Call', strike: 602, premium: 1.80,
  expiration: '2026-12-17', timestamp: '2026-12-17T14:45:00Z',
  tp1_at: '2026-12-17T16:00:00Z', tp1_price: 600.50, tp1_premium: 2.60,
  play_tp1: 600.50, play_tp2: 603.00, play_tp3: 606.00, play_stop: 596.00,
  exit_reason: 'Trailing stop', exit_price: 601.00, exit_premium: 2.90,
  closed_at: '2026-12-17T20:00:00Z' });
// Locked-engine bait: if any of these markers reach the screen or
// storage for a member who does not hold the engine, the test fails.
const TSLA_LOCKED = row({ id: '55555555-5555-4555-8555-555555555555', stock: 'TSLA', status: 'Closed',
  signal_title: 'LOCKEDSECRET title', price: 8888.88, contract_type: 'Call', strike: 9999,
  premium: 77.77, expiration: '2026-12-18', timestamp: '2026-12-18T15:15:00Z',
  exit_reason: 'LOCKEDSECRETREASON', exit_price: 8889.99, exit_premium: 99.99,
  closed_at: '2026-12-18T19:00:00Z' });
const AMD_LOCKED_OPEN = row({ id: '66666666-6666-4666-8666-666666666666', stock: 'AMD', status: 'Open',
  signal_title: 'LOCKEDSECRET amd', price: 7777.77, contract_type: 'Put', strike: 7777,
  premium: 66.66, expiration: '2026-12-24', timestamp: '2026-12-18T17:00:00Z' });
const LOCKED_MARKERS = ['LOCKEDSECRET', '9999', '8888.88', '8889.99', '77.77', '99.99',
  '7777', '66.66', '55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666'];

const BRIEF = { slug: 'synthetic-brief', edition: 'Morning', issue_no: 1,
  title: 'Synthetic morning brief for testing',
  dek: 'An invented edition, so the harness can prove the renderer without touching a real one.',
  body: '**Theme**\n\nA synthetic paragraph with **bold words** inside it, written only for this test.\n\n'
    + '**Levels**\n\n- First synthetic bullet\n- Second synthetic bullet\n\n'
    + '**The plan**\n\nClosing synthetic paragraph. Nothing here describes a real market day.',
  read_minutes: 4, published_at: '2026-12-18T12:00:00Z' };

const session = (id, email, setup = true) => ({ access_token: 'synthetic-token',
  refresh_token: 'synthetic-refresh', expires_at: 9999999999,
  user: { id, email, user_metadata: { setup_completed: setup } } });
const LIVE = ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];

/* ---------- browser plumbing ---------- */
const browser = await chromium.launch({ executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage',
    '--no-proxy-server', '--host-resolver-rules=MAP app.example.test 127.0.0.1'] });

async function newPage({ fixture = null, failuresJs = '{}', preJs = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  page.errors = []; page.consoleErrors = []; page.external = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.consoleErrors.push(m.text()); });
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1' || u.hostname === 'app.example.test') return route.continue();
    page.external.push(route.request().url());
    return route.abort();
  });
  if (fixture || preJs) {
    let init = 'window.__FAIL__ = {};\n' + preJs + '\n';
    if (fixture) init += `window.__BCS_TEST__ = ${JSON.stringify(fixture)};\n`
      + `window.__BCS_TEST__.failures = ${failuresJs};\n`;
    await page.addInitScript(init);
  }
  page.ctx = ctx;
  return page;
}
const FLIP = `{ signals: () => window.__FAIL__.signals || null,
  brief: () => window.__FAIL__.brief || null,
  signIn: () => window.__FAIL__.signIn || null }`;

const text = (page, sel = 'body') => page.evaluate(s => document.querySelector(s)?.innerText || '', sel);
const html = (page) => page.evaluate(() => document.documentElement.innerHTML);
const waitText = (page, sel, needle) => page.waitForFunction(
  ([s, n]) => (document.querySelector(s)?.innerText || '').includes(n), [sel, needle], { timeout: 8000 });
async function storageDump(page) {
  return page.evaluate(async () => {
    const dump = (st) => { const o = {}; for (let i = 0; i < st.length; i++) { const k = st.key(i); o[k] = st.getItem(k); } return o; };
    let cachesOut = {};
    try {
      for (const name of await caches.keys()) {
        const c = await caches.open(name); cachesOut[name] = [];
        for (const req of await c.keys()) {
          const resp = await c.match(req);
          cachesOut[name].push({ url: req.url, body: resp ? (await resp.clone().text()).slice(0, 20000) : '' });
        }
      }
    } catch (e) { cachesOut = { error: String(e) }; }
    return { local: dump(localStorage), session: dump(sessionStorage), caches: cachesOut };
  });
}
async function finish(page, label) {
  check(`${label}: no page errors`, page.errors.length === 0, page.errors.join(' | '));
  check(`${label}: no external requests attempted`, page.external.length === 0, page.external.join(' | '));
  if (page.consoleErrors.length) console.log(`  note  ${current.name} console errors: ${page.consoleErrors.join(' | ')}`);
  await page.ctx.close();
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, name + '.png') });
const overflow = (page) => page.evaluate(() => ({
  doc: document.documentElement.scrollWidth, win: innerWidth,
  offenders: [...document.querySelectorAll('*')].filter(e => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > innerWidth + 1) && getComputedStyle(e).visibility !== 'hidden'
      && !e.closest('#detail:not(.live)') && !e.closest('#sheet:not(.live)');
  }).slice(0, 5).map(e => `${e.tagName}.${e.className} right=${Math.round(e.getBoundingClientRect().right)}`) }));

/* ================================================================
   1. Signed out: login root, remember-me, autocomplete, and three
      different failure messages.
   ================================================================ */
scenario('1 signed-out login');
{
  const page = await newPage({ fixture: { session: null, signInSession: session('synthetic-u1', 'member@example.com'),
    entitlement: null, tickers: [], signals: [], brief: null }, failuresJs: FLIP });
  await page.goto(BASE + '/');
  await waitText(page, '#auth', 'Sign in');
  const dom = await page.evaluate(() => ({
    signedIn: document.body.classList.contains('signed-in'),
    authVisible: getComputedStyle(document.getElementById('auth')).display !== 'none',
    tabbar: getComputedStyle(document.getElementById('tabbar')).display,
    room: getComputedStyle(document.getElementById('room-alerts')).display,
    roomsEmpty: ['alerts', 'brief', 'engines', 'history'].every(r => document.getElementById(r + '-scroll').innerHTML === ''),
    remember: document.getElementById('login-remember')?.checked,
    email: (() => { const e = document.getElementById('login-email');
      return { type: e.type, autocomplete: e.getAttribute('autocomplete'), name: e.name, inputmode: e.getAttribute('inputmode') }; })(),
    password: (() => { const e = document.getElementById('login-password');
      return { type: e.type, autocomplete: e.getAttribute('autocomplete'), name: e.name }; })(),
    form: !!document.querySelector('form#login-form'),
    forgot: !!document.getElementById('login-forgot') }));
  check('login is the root (rooms and tab bar hidden, rooms unfilled)',
    !dom.signedIn && dom.authVisible && dom.tabbar === 'none' && dom.room === 'none' && dom.roomsEmpty, JSON.stringify(dom));
  check('remember-me defaults on', dom.remember === true);
  check('email field semantics', dom.email.type === 'email' && dom.email.autocomplete === 'username'
    && dom.email.name === 'email' && dom.email.inputmode === 'email', JSON.stringify(dom.email));
  check('password field semantics', dom.password.type === 'password'
    && dom.password.autocomplete === 'current-password' && dom.password.name === 'password', JSON.stringify(dom.password));
  check('real form plus forgot-password route', dom.form && dom.forgot);
  check('same-account copy present', has(await text(page, '#auth'), 'The same email and password as your dashboard'));
  await shot(page, 'login');

  const attempt = async (fail) => {
    await page.evaluate(f => { window.__FAIL__.signIn = f; }, fail);
    await page.fill('#login-email', 'member@example.com');
    await page.fill('#login-password', 'synthetic-wrong-password');
    await page.click('#login-submit');
    await page.waitForFunction(() => document.getElementById('login-error').innerText.trim().length > 0);
    return (await text(page, '#login-error')).trim();
  };
  const wrong = await attempt({ status: 400, message: 'Invalid login credentials', code: 'invalid_credentials' });
  await page.evaluate(() => document.getElementById('login-error').innerHTML = '');
  const offline = await attempt('offline');
  await page.evaluate(() => document.getElementById('login-error').innerHTML = '');
  const limited = await attempt({ status: 429, message: 'Too many requests' });
  console.log(`  wrong password: ${wrong}\n  offline: ${offline}\n  rate limited: ${limited}`);
  check('three failure messages all differ', new Set([wrong, offline, limited]).size === 3);
  check('wrong password blames the credentials', /do not match/i.test(wrong), wrong);
  check('offline does not blame the password', /could not reach/i.test(offline) && /not the problem/i.test(offline), offline);
  check('rate limited says wait', /too many/i.test(limited) && /wait/i.test(limited), limited);
  check('still on login after failures', await page.evaluate(() => !!document.getElementById('login-form')));
  await finish(page, 'login');
}

/* ================================================================
   2. Vigil with locked rows planted in the fixture.
   ================================================================ */
scenario('2 Vigil locked rows never land');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-vigil', 'vigil@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: 'SPY', allowed_tickers: ['SPY'] },
    tickers: ['SPY'],
    signals: [SPY_OPEN, SPY_CLOSED, TSLA_LOCKED, AMD_LOCKED_OPEN], brief: BRIEF } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  // Visit every room, so nothing is unrendered when we sweep the DOM.
  for (const r of ['brief', 'engines', 'history', 'alerts']) {
    await page.click(`.tab[data-room="${r}"]`); await page.waitForTimeout(120);
  }
  await page.click('.tab[data-room="engines"]'); await page.waitForTimeout(150);
  await shot(page, 'engines-locks');
  const engines = await text(page, '#engines-scroll');
  check('engines names the plan section', has(engines, 'Not in Vigil'), engines.slice(0, 200));
  const lockedRows = await page.evaluate(() => [...document.querySelectorAll('[data-locked]')]
    .map(b => ({ sym: b.dataset.locked, text: b.innerText.replace(/\n/g, ' | ') })));
  console.log('  locked rows:', JSON.stringify(lockedRows.slice(0, 3)));
  check('ten locked engines, SPY not among them',
    lockedRows.length === 10 && !lockedRows.some(r => r.sym === 'SPY'), lockedRows.map(r => r.sym).join(','));
  const tsla = lockedRows.find(r => r.sym === 'TSLA'), amd = lockedRows.find(r => r.sym === 'AMD');
  check('TSLA locked row is symbol, name, carriers only',
    tsla.text === 'TSLA | Tesla, Inc. | Signum and Oculus | carry it', tsla.text);
  check('AMD locked row is symbol, name, carrier only',
    amd.text === 'AMD | Advanced Micro Devices | Oculus | carries it', amd.text);
  check('no locked row carries a date or last-alert wording',
    lockedRows.every(r => !/last alert|Dec|2026|\d:\d\d/i.test(r.text)), JSON.stringify(lockedRows));

  await page.click('[data-locked="TSLA"]');
  await page.waitForTimeout(250);
  const sheet1 = await text(page, '#sheetbody');
  check('Canon locked line, two carriers',
    has(sheet1, "TSLA isn't in Vigil. Signum and Oculus carry it, and its alerts would appear here and in Telegram."), sheet1);
  check('Canon locked under-line',
    has(sheet1, "Locked engines show their name only. We don't blur or tease their numbers."), sheet1);
  await page.click('#scrim'); await page.waitForTimeout(450);
  await page.click('[data-locked="AMD"]'); await page.waitForTimeout(250);
  const sheet2 = await text(page, '#sheetbody');
  check('Canon locked line, one carrier',
    has(sheet2, "AMD isn't in Vigil. Oculus carries it, and its alerts would appear here and in Telegram."), sheet2);
  await page.click('#scrim'); await page.waitForTimeout(450);

  const [domText, domHtml, store] = [await text(page), await html(page), await storageDump(page)];
  const storeJson = JSON.stringify(store);
  for (const m of LOCKED_MARKERS) {
    check(`marker ${m} absent from DOM text, DOM html, and storage/caches`,
      lacks(domText, m) && lacks(domHtml, m) && lacks(storeJson, m));
  }
  check('SPY content did render', has(domText, 'SPY') && has(await text(page, '#history-scroll'), 'Closed trades'));
  check('Canon live line shows', has(await text(page, '#alerts-scroll'), 'Live alerts for your plan, with Telegram as the primary channel.'));
  check('caches hold nothing on this http origin', Object.keys(store.caches).length === 0, JSON.stringify(Object.keys(store.caches)));
  const ov = await overflow(page);
  check('no horizontal overflow at 393', ov.doc <= ov.win + 1 && ov.offenders.length === 0, JSON.stringify(ov));
  await finish(page, 'vigil');
}

/* ================================================================
   3. Oculus, open plus closed, illustrated dollars.
   ================================================================ */
scenario('3 Oculus open and closed');
{
  const page = await newPage({
    fixture: { session: session('synthetic-oculus', 'oculus@example.com'),
      entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
      tickers: LIVE, signals: [SPY_OPEN, AAPL_CLOSED, MSFT_CLOSED_LOSS], brief: BRIEF },
    // Three AAPL contracts for this account, so illustrated labeling has to show.
    preJs: `try { localStorage.setItem('bcs-app-contracts:synthetic-oculus', JSON.stringify({AAPL:3})); } catch(e) {}` });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  await page.waitForTimeout(200);
  await shot(page, 'alerts-oculus');
  const alerts = await text(page, '#alerts-scroll');
  const history = await text(page, '#history-scroll');
  const headings = await page.evaluate(() => ({
    alerts: [...document.querySelectorAll('#alerts-scroll .day')].map(e => e.innerText),
    history: [...document.querySelectorAll('#history-scroll .day')].map(e => e.innerText) }));
  console.log('  headings:', JSON.stringify(headings));
  check('open trades under their own heading in Alerts', headings.alerts.includes('Open trades'));
  check('closed trades under their own heading in History', headings.history.includes('Closed trades'));
  check('plan reads Oculus, every live engine',
    has(await text(page, '#engines-sub'), 'Oculus · Every live engine'), await text(page, '#engines-sub'));
  // AAPL: recorded 2.00 to 3.50 is +$150 a contract, times 3 is +$450.
  check('numeric delta with illustrated label at 3 contracts',
    has(history, '+$450 illustrated on 3 contracts') || has(alerts, '+$450 illustrated on 3 contracts'),
    history.replace(/\n/g, ' | ').slice(0, 400));
  check('single-contract loss carries no illustrated label',
    has(history, '−$180') && !/−\$180 illustrated/.test(history), history.replace(/\n/g, ' | ').slice(0, 400));
  check('no running total or balance anywhere',
    !/running total|account balance|net total|total p/i.test(alerts + history));
  check('Canon History header verbatim',
    has(history, "Closed alerts from the public ledger, losses included. Premiums are recorded where we have them and labelled as estimated where we don't. Recorded premiums aren't member fills, and past alerts don't promise future ones."));
  check('the loss is in History, losses included', has(history, 'MSFT'));

  await page.click('.tab[data-room="brief"]'); await page.waitForTimeout(200);
  await shot(page, 'brief');
  await page.click('.tab[data-room="history"]'); await page.waitForTimeout(200);
  await shot(page, 'history');
  await page.click('.tab[data-room="alerts"]'); await page.waitForTimeout(150);

  // Open detail must not crash and must say open, with the live stop.
  await page.evaluate(() => document.querySelector('#alerts-scroll [data-trade="11111111-1111-4111-8111-111111111111"]').click());
  await page.waitForTimeout(550);
  const detail = await text(page, '#detail');
  console.log('  open detail:', detail.replace(/\n/g, ' | ').slice(0, 500));
  check('open detail is live', await page.evaluate(() => document.getElementById('detail').classList.contains('live')));
  check('open detail says Open after TP1', has(detail, 'Open · after TP1') || has(detail, 'Open'), detail.slice(0, 200));
  check('open detail shows trailing stop 601.50', has(detail, '601.50') && has(detail, 'trailing'));
  check('open detail shows planned TP2 and TP3 levels', has(detail, 'level 606.00') && has(detail, 'level 609.00'));
  check('the old recorded-only line is gone (Canon: false, the app reaches deeper)',
    lacks(detail, 'Recorded premiums only'));
  check('a fully recorded trade needs no premium caveat',
    lacks(detail, 'options pricing model') && lacks(detail, 'Not recorded'));
  check('open detail has no Exit row', !/\nExit\n/.test(detail));
  // Regression: new Date(null) is the 1970 epoch, so a null tp2_at used
  // to mint a phantom TP2 event dated December 31st, 1969.
  check('no phantom target from null tp2_at',
    lacks(detail, 'SPY • TP2') && lacks(detail, 'Second target') && lacks(detail, 'Dec 31'), detail);
  check('no 1969 epoch day heading in the feed', lacks(alerts, 'Dec 31') && lacks(history, 'Dec 31'));
  check('lone row in a day group rounds its bottom corners', await page.evaluate(() => {
    const r = [...document.querySelectorAll('#alerts-scroll .row')].find(e => e.innerText.includes('605 Call'));
    return r && getComputedStyle(r).borderBottomLeftRadius === '12px'; }));
  const ov = await overflow(page);
  check('no horizontal overflow at 393', ov.doc <= ov.win + 1, JSON.stringify(ov));
  await finish(page, 'oculus');
}

/* ================================================================
   4. No entitlement.
   ================================================================ */
scenario('4 no entitlement');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-noplan', 'noplan@example.com'),
    entitlement: null, tickers: [],
    // Planted on purpose: the app should not even ask for signals.
    signals: [SPY_OPEN, TSLA_LOCKED, AAPL_CLOSED], brief: BRIEF } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'No alerts on this account yet');
  await page.waitForTimeout(150);
  await shot(page, 'no-entitlement');
  const alerts = await text(page, '#alerts-scroll');
  const engines = await text(page, '#engines-scroll');
  const demoLinks = await page.evaluate(() => [...document.querySelectorAll('a')]
    .filter(a => /Book a demo/.test(a.innerText)).map(a => a.href));
  check('demo route offered', demoLinks.length > 0 && demoLinks.every(h => h.includes('calendly.com/bluechipsignals')),
    JSON.stringify(demoLinks));
  check('engines all locked and named', has(engines, 'Locked engines')
    && await page.evaluate(() => document.querySelectorAll('[data-locked]').length) === 11);
  check('no Yours section', !has(engines, 'Yours'));
  const domHtml = await html(page);
  for (const m of [...LOCKED_MARKERS, '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', '605 Call', 'Premium $2.10'])
    check(`signal marker ${m} absent`, lacks(domHtml, m));
  check('Canon live line shows', has(alerts, 'Live alerts for your plan, with Telegram as the primary channel.'));
  check('history points at the public ledger honestly',
    has(await text(page, '#history-scroll'), 'public ledger'));
  await page.click('.tab[data-room="engines"]'); await page.waitForTimeout(120);
  await page.click('[data-locked="SPY"]'); await page.waitForTimeout(250);
  const sheet = await text(page, '#sheetbody');
  check('locked sheet for a no-plan account',
    has(sheet, "SPY isn't in your account. Signum and Oculus carry it") && has(sheet, 'Book a demo'), sheet);
  await finish(page, 'no-plan');
}

/* ================================================================
   5. Setup incomplete routes to the dashboard.
   ================================================================ */
scenario('5 setup incomplete');
{
  for (const [label, fixture, needle] of [
    ['active but setup not finished',
      { session: session('synthetic-setup', 'setup@example.com', false),
        entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: 'SPY', allowed_tickers: ['SPY'] },
        tickers: ['SPY'], signals: [SPY_OPEN], brief: BRIEF },
      'setup is not finished yet'],
    ['pending channel selection',
      { session: session('synthetic-setup2', 'setup2@example.com'),
        entitlement: { entitlement_status: 'pending_channel_selection', plan: 'single', allowed_ticker: null, allowed_tickers: [] },
        tickers: [], signals: [SPY_OPEN], brief: BRIEF },
      'waiting on an engine pick'],
    ['unpicked Vigil',
      { session: session('synthetic-setup3', 'setup3@example.com'),
        entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: null, allowed_tickers: [] },
        tickers: [], signals: [SPY_OPEN], brief: BRIEF },
      'waiting on an engine pick']]) {
    const page = await newPage({ fixture });
    await page.goto(BASE + '/');
    await waitText(page, '#auth', 'Finish setup first');
    const auth = await text(page, '#auth');
    const link = await page.evaluate(() => [...document.querySelectorAll('#auth a')].map(a => a.href));
    check(`${label}: reason named`, has(auth, needle), auth.replace(/\n/g, ' | ').slice(0, 250));
    check(`${label}: routes to dashboard welcome setup`,
      link.some(h => h === 'https://dashboard.bcs.ad/welcome-setup.html'), JSON.stringify(link));
    check(`${label}: rooms stay hidden and empty`, await page.evaluate(() =>
      !document.body.classList.contains('signed-in') && document.getElementById('alerts-scroll').innerHTML === ''));
    check(`${label}: check-again and sign-out offered`, has(auth, 'check again') && has(auth, 'Sign out'));
    await finish(page, label);
  }
}

/* ================================================================
   6. Empty feed and missing brief.
   ================================================================ */
scenario('6 empty feed, missing brief');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-empty', 'empty@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'bundle', allowed_ticker: null, allowed_tickers: [] },
    tickers: ['SPY', 'TSLA', 'META', 'AAPL', 'MSFT', 'AMZN'], signals: [], brief: null } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Quiet so far');
  check('empty feed is a real state, not a blank room',
    has(await text(page, '#alerts-scroll'), 'No recorded alerts on your engines'));
  check('Signum named in full', has(await text(page, '#engines-sub'), 'SPY, AAPL, TSLA, META, MSFT, and AMZN.'),
    await text(page, '#engines-sub'));
  await page.click('.tab[data-room="brief"]'); await page.waitForTimeout(150);
  check('missing brief is a real state', has(await text(page, '#brief-scroll'), 'Nothing published yet'));
  await page.click('.tab[data-room="history"]'); await page.waitForTimeout(150);
  check('empty history is a real state', has(await text(page, '#history-scroll'), 'Nothing closed yet'));
  await page.click('.tab[data-room="engines"]'); await page.waitForTimeout(150);
  check('quiet engines say no recent alert', has(await text(page, '#engines-scroll'), 'no recent alert'));
  await finish(page, 'empty');
}

/* ================================================================
   7. Fetch failure: a failed refresh keeps the last good data and
      names when it was good. Initial failure gets its own state.
   ================================================================ */
scenario('7 fetch failure');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-refresh', 'refresh@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN, AAPL_CLOSED], brief: BRIEF }, failuresJs: FLIP });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  const goodSub = await text(page, '#alerts-sub');
  const goodAlerts = await text(page, '#alerts-scroll');
  check('first load names an update time', /Updated .+ ET/.test(goodSub), goodSub);
  // Flip the fixture between refreshes, then use the real refresh button.
  await page.evaluate(() => { window.__FAIL__.signals = 'offline'; window.__FAIL__.brief = 'offline'; });
  await page.evaluate(() => document.querySelector('#room-alerts .refresh').click());
  await page.waitForFunction(() => /refresh/i.test(document.getElementById('alerts-sub').innerText), null, { timeout: 8000 });
  const badSub = await text(page, '#alerts-sub');
  const badAlerts = await text(page, '#alerts-scroll');
  console.log(`  good sub: ${goodSub}\n  failed-refresh sub: ${badSub}`);
  check('failed refresh keeps the last good feed byte for byte', badAlerts === goodAlerts);
  check('failed refresh names when the data was good',
    /Couldn.t refresh, showing .+ ET/.test(badSub), badSub);
  const goodTime = goodSub.match(/Updated (.+ ET)/)?.[1];
  check('the named time is the last good time', !!goodTime && badSub.includes(goodTime), `${goodTime} in ${badSub}`);
  check('brief keeps its last good edition too',
    has(await text(page, '#brief-scroll'), 'Synthetic morning brief'));
  // Recovery clears the warning.
  await page.evaluate(() => { window.__FAIL__.signals = null; window.__FAIL__.brief = null; });
  await page.evaluate(() => document.querySelector('#room-alerts .refresh').click());
  await page.waitForFunction(() => /Updated/.test(document.getElementById('alerts-sub').innerText), null, { timeout: 8000 });
  check('recovery restores the Updated line', /Updated .+ ET/.test(await text(page, '#alerts-sub')));
  await finish(page, 'failed refresh');

  const cold = await newPage({ fixture: {
    session: session('synthetic-cold', 'cold@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN], brief: BRIEF },
    failuresJs: `{ signals: "offline", brief: "offline" }` });
  await cold.goto(BASE + '/');
  await waitText(cold, '#alerts-scroll', 'Your alerts did not load');
  check('initial failure is not dressed up as a quiet day',
    lacks(await text(cold, '#alerts-scroll'), 'Quiet so far')
    && has(await text(cold, '#alerts-scroll'), 'Telegram still has everything'));
  check('initial brief failure has its own state', has(await text(cold, '#brief-scroll'), 'The brief did not load'));
  check('retry offered', await cold.evaluate(() => !!document.querySelector('[data-retry]')));
  await finish(cold, 'initial failure');
}

/* ================================================================
   8. Session expired mid-use clears member data first.
   ================================================================ */
scenario('8 session expired mid-use');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-expire', 'expire@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN, AAPL_CLOSED], brief: BRIEF }, failuresJs: FLIP });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  // Open a trade and sit in History, so detail and rooms all hold data.
  await page.evaluate(() => document.querySelector('#alerts-scroll [data-trade="11111111-1111-4111-8111-111111111111"]').click());
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__FAIL__.signals = 'session_expired'; });
  await page.evaluate(() => document.querySelector('#room-alerts .refresh').click());
  await waitText(page, '#auth', 'Your session ended');
  const state = await page.evaluate(() => ({
    signedIn: document.body.classList.contains('signed-in'),
    rooms: ['alerts', 'brief', 'engines', 'history'].map(r => document.getElementById(r + '-scroll').innerHTML),
    subs: ['alerts', 'brief', 'engines', 'history'].map(r => document.getElementById(r + '-sub').textContent),
    detail: document.getElementById('detail').innerHTML,
    detailLive: document.getElementById('detail').classList.contains('live'),
    sheet: document.getElementById('sheetbody').innerHTML,
    login: !!document.getElementById('login-form'),
    sessionKey: localStorage.getItem('bcs-app-session-v1') || sessionStorage.getItem('bcs-app-session-v1') }));
  console.log('  after expiry:', JSON.stringify({ ...state, rooms: state.rooms.map(r => r.length) }));
  check('sign-in shows over an empty shell', state.login && !state.signedIn);
  check('every room emptied', state.rooms.every(r => r === '') && state.subs.every(s => s === ''));
  check('open trade detail emptied and closed', state.detail === '' && !state.detailLive && state.sheet === '');
  check('stored session forgotten', !state.sessionKey);
  const domHtml = await html(page);
  check('no member markers left in the DOM',
    lacks(domHtml, '11111111-1111-4111-8111-111111111111') && lacks(domHtml, 'expire@example.com') && lacks(domHtml, 'Synthetic morning brief'));
  check('notice promises the room back', has(await text(page, '#auth'), 'land back in Alerts'));
  await finish(page, 'expiry');
}

/* ================================================================
   9. Deep link surviving a fresh sign-in.
   ================================================================ */
scenario('9 deep link through sign-in');
{
  const page = await newPage({ fixture: {
    session: null, signInSession: session('synthetic-deep', 'deep@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: 'SPY', allowed_tickers: ['SPY'] },
    tickers: ['SPY'], signals: [SPY_OPEN, SPY_CLOSED, TSLA_LOCKED], brief: BRIEF } });
  await page.goto(BASE + '/?alert=22222222-2222-4222-8222-222222222222&symbol=SPY');
  await waitText(page, '#auth', 'Sign in');
  check('deep link does not skip sign-in', await page.evaluate(() => !!document.getElementById('login-form')));
  check('alert id cleaned out of the URL', !page.url().includes('alert='), page.url());
  await page.fill('#login-email', 'deep@example.com');
  await page.fill('#login-password', 'synthetic-password');
  await page.click('#login-submit');
  await page.waitForFunction(() => document.getElementById('detail').classList.contains('live'), null, { timeout: 8000 });
  await page.waitForTimeout(550);
  const detail = await text(page, '#detail');
  console.log('  deep-link detail:', detail.replace(/\n/g, ' | ').slice(0, 300));
  check('lands on the tapped SPY trade', has(detail, 'SPY') && has(detail, '602 Call') && has(detail, 'Closed'));
  check('session stored because remember-me was on',
    await page.evaluate(() => !!localStorage.getItem('bcs-app-session-v1')));
  await finish(page, 'deep link');

  // The same tap for a locked engine's id must not unlock it.
  const locked = await newPage({ fixture: {
    session: session('synthetic-deep2', 'deep2@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: 'SPY', allowed_tickers: ['SPY'] },
    tickers: ['SPY'], signals: [SPY_OPEN, TSLA_LOCKED], brief: BRIEF } });
  await locked.goto(BASE + '/?alert=55555555-5555-4555-8555-555555555555&symbol=TSLA');
  await waitText(locked, '#alerts-scroll', 'That alert is not in your feed');
  check('locked deep link misses honestly, detail stays shut',
    await locked.evaluate(() => !document.getElementById('detail').classList.contains('live')));
  const lockedHtml = await html(locked);
  check('locked deep link leaks no markers', LOCKED_MARKERS.every(m => lacks(lockedHtml, m)));
  await finish(locked, 'locked deep link');

  // bcs_signals.id is a uuid, so a malformed alert id must miss
  // honestly without ever becoming a PostgREST request.
  const malformed = await newPage({ fixture: {
    session: session('synthetic-deep3', 'deep3@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'single', allowed_ticker: 'SPY', allowed_tickers: ['SPY'] },
    tickers: ['SPY'], signals: [SPY_OPEN, SPY_CLOSED], brief: BRIEF } });
  await malformed.goto(BASE + '/?alert=sig-1&symbol=SPY');
  await waitText(malformed, '#alerts-scroll', 'That alert is not in your feed');
  check('malformed alert id misses honestly, no error state',
    await malformed.evaluate(() => !document.getElementById('detail').classList.contains('live')
      && !document.getElementById('alerts-scroll').textContent.includes('did not load')));
  await finish(malformed, 'malformed deep link');
}

/* ================================================================
   10. Config placeholders fail visibly, and the test seam is inert
       on a non-localhost host.
   ================================================================ */
scenario('10 config placeholders and seam host gate');
{
  const bare = await newPage({});
  await bare.goto(BASE + '/');
  await waitText(bare, '#auth', 'Not configured yet');
  const auth = await text(bare, '#auth');
  console.log('  placeholder screen:', auth.replace(/\n/g, ' | '));
  check('surviving placeholders fail visibly and name the field',
    has(auth, 'Missing: supabaseUrl in config.js') && has(auth, 'not a problem with your account'));
  check('no login form that cannot work', await bare.evaluate(() => !document.getElementById('login-form')));
  check('dashboard escape hatch offered', has(auth, 'Open the dashboard instead'));
  await finish(bare, 'placeholders');

  // Same shell, same injected seam, but the hostname is not local.
  // If the seam were honored, this Vigil fixture would walk straight
  // into Alerts and the placeholder gate would be skipped.
  const remote = await newPage({ fixture: {
    config: { supabaseUrl: 'https://synthetic.invalid', supabasePublishableKey: 'synthetic' },
    session: session('synthetic-remote', 'remote@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN, TSLA_LOCKED], brief: BRIEF } });
  await remote.goto(REMOTE_BASE + '/');
  await waitText(remote, '#auth', 'Not configured yet');
  const remoteState = await remote.evaluate(() => ({
    host: location.hostname, isTest: window.BCSClient.isTest,
    configProblem: window.BCSClient.configProblem,
    signedIn: document.body.classList.contains('signed-in'),
    alerts: document.getElementById('alerts-scroll').innerHTML }));
  console.log('  non-localhost:', JSON.stringify(remoteState));
  check('hostname really is not local', remoteState.host === 'app.example.test');
  check('seam ignored completely (isTest false, placeholder gate still fires)',
    remoteState.isTest === false && remoteState.configProblem === 'supabaseUrl'
    && !remoteState.signedIn && remoteState.alerts === '');
  check('fixture data never rendered', lacks(await html(remote), '11111111-1111-4111-8111-111111111111'));
  await finish(remote, 'remote host');

  // Code reading backs the runtime check: the allowlist is exact.
  const clientSrc = readFileSync(join(APP, 'bcs-client.js'), 'utf8');
  check('host gate in code is localhost, 127.0.0.1, ::1, *.localhost, file:',
    /h === "localhost" \|\| h === "127\.0\.0\.1"/.test(clientSrc)
    && clientSrc.includes('h.endsWith(".localhost")') && clientSrc.includes('location.protocol === "file:"'));
}

/* ================================================================
   11. Sign-out clears account-scoped storage.
   ================================================================ */
scenario('11 sign-out');
{
  const page = await newPage({ fixture: {
    session: session('synthetic-signout', 'signout@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN, AAPL_CLOSED], brief: BRIEF } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  // Use the real stepper, so the contracts key exists the way a member makes it.
  await page.evaluate(() => document.querySelector('#room-alerts .gear').click());
  await page.waitForTimeout(300);
  check('Canon contracts explanation verbatim',
    has(await text(page, '#sheetbody'), "Enter a contract count and alerts illustrate the recorded premium change at that size. It isn't your fill or your result, it leaves out fees and slippage, and it isn't a recommendation about how many contracts to trade."));
  await page.evaluate(() => document.querySelector('[data-inc="SPY"]').click());
  const before = await storageDump(page);
  check('contracts stored under the account id',
    before.local['bcs-app-contracts:synthetic-signout'] === '{"SPY":2}',
    JSON.stringify(before.local));
  await page.evaluate(() => document.getElementById('settings-signout').click());
  await waitText(page, '#auth', 'Sign in');
  const after = await storageDump(page);
  console.log('  storage after sign-out:', JSON.stringify(after));
  check('contracts key removed', !('bcs-app-contracts:synthetic-signout' in after.local));
  check('session removed from both stores',
    !after.local['bcs-app-session-v1'] && !after.session['bcs-app-session-v1']);
  check('no account id or email left in storage',
    lacks(JSON.stringify(after), 'synthetic-signout') && lacks(JSON.stringify(after), 'signout@example.com'));
  check('caches empty', Object.keys(after.caches).length === 0);
  check('rooms emptied and login shown', await page.evaluate(() =>
    !!document.getElementById('login-form')
    && ['alerts', 'brief', 'engines', 'history'].every(r => document.getElementById(r + '-scroll').innerHTML === '')
    && document.getElementById('sheetbody').innerHTML === ''));
  await finish(page, 'sign-out');
}

/* ================================================================
   12. Brief from raw body, markup renders as text.
   ================================================================ */
scenario('12 brief rendering and injection');
{
  const nasty = { ...BRIEF,
    title: 'Synthetic <script>window.__XSS__=1</script> brief',
    dek: 'Dek with <img src=x onerror="window.__XSS__=2"> inside',
    body: '**Theme**\n\n'
      + 'Paragraph with <script>window.__XSS__=3</script> and <img src=x onerror="window.__XSS__=4"> and **real bold**.\n\n'
      + '**Levels**\n\n- Bullet one\n- Bullet <b>not bold html</b> two\n\n'
      + 'A [link label](https://synthetic.invalid/steal) should keep its words only.' };
  const page = await newPage({ fixture: {
    session: session('synthetic-brief', 'brief@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [SPY_OPEN], brief: nasty } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  await page.click('.tab[data-room="brief"]');
  await page.waitForTimeout(200);
  const briefText = await text(page, '#brief-scroll');
  const dom = await page.evaluate(() => ({
    xss: window.__XSS__ || null,
    scripts: document.querySelectorAll('#brief-scroll script').length,
    imgs: document.querySelectorAll('#brief-scroll img').length,
    links: document.querySelectorAll('#brief-scroll a').length,
    headers: [...document.querySelectorAll('#brief-scroll h2')].map(e => e.innerText),
    bullets: [...document.querySelectorAll('#brief-scroll li')].map(e => e.innerText),
    bold: [...document.querySelectorAll('#brief-scroll b')].map(e => e.innerText) }));
  console.log('  brief dom:', JSON.stringify(dom));
  check('nothing executed', dom.xss === null);
  check('no script, img, or link elements built from the body',
    dom.scripts === 0 && dom.imgs === 0 && dom.links === 0, JSON.stringify(dom));
  check('script in the title reads as text', has(briefText, '<script>window.__XSS__=1</script>'));
  check('script and img in the body read as text',
    has(briefText, '<script>window.__XSS__=3</script>') && has(briefText, 'onerror'));
  check('sections, bullets, and markdown bold still render',
    dom.headers.join(',').toLowerCase() === 'theme,levels' && dom.bullets.length === 2 && dom.bold.includes('real bold'),
    JSON.stringify(dom));
  check('link keeps its words, drops its target',
    has(briefText, 'link label') && lacks(await html(page), 'synthetic.invalid/steal'));
  check('edition meta renders', has(await text(page, '#brief-sub'), 'Morning') && /the bcs desk/i.test(briefText));
  await finish(page, 'brief injection');

  // An HTML-shaped body gets reduced to text first.
  const htmlBody = { ...BRIEF, title: 'Synthetic HTML brief',
    body: '<p>First synthetic paragraph.</p><script>window.__XSS__=9</script>'
      + '<ul><li>HTML bullet</li></ul><p onclick="window.__XSS__=10">Second paragraph.</p>' };
  const page2 = await newPage({ fixture: {
    session: session('synthetic-brief2', 'brief2@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, signals: [], brief: htmlBody } });
  await page2.goto(BASE + '/');
  await page2.click('.tab[data-room="brief"]');
  await waitText(page2, '#brief-scroll', 'First synthetic paragraph');
  const t2 = await text(page2, '#brief-scroll');
  check('HTML body reduced to readable text, script gone entirely',
    has(t2, 'Second paragraph') && lacks(t2, '__XSS__')
    && await page2.evaluate(() => !window.__XSS__ && !document.querySelector('#brief-scroll script')), t2);
  await finish(page2, 'html brief');
}


/* ================================================================
   13. Premium provenance, unresolved rows, and ordering. Every
       fixture here is a row shape the December 21st sample found
       in production: a modeled exit, a pre-recorded trade whose
       columns still carry numbers, hit targets with no premium,
       unresolved closed rows with null closes, and a close stamped
       before its entry.
   ================================================================ */
scenario('13 premium provenance and unresolved');
{
  const ESTIMATED = row({ ...REC, id: 'a1111111-1111-4111-8111-111111111111', stock: 'AMZN', status: 'Closed',
    price: 210.00, strike: 215, premium: 5.00, entry_premium_real: 5.00, expiration: '2026-12-18',
    timestamp: '2026-12-17T15:00:00Z', tp1_at: '2026-12-17T17:00:00Z', tp1_price: 213.00, tp1_premium: 6.50,
    exit_reason: 'TP3 Final Target', exit_price: 219.00, exit_premium: 8.25,
    exit_premium_source: 'bs_model', tp3_premium: 8.25, tp3_premium_source: 'bs_model',
    closed_at: '2026-12-17T20:00:00Z' });
  const PRE = row({ ...REC, id: 'a2222222-2222-4222-8222-222222222222', stock: 'META', status: 'Closed',
    price: 600.00, strike: 610, premium: 2.00, expiration: '2026-11-21',
    timestamp: '2026-11-20T15:00:00Z', tp1_at: '2026-11-20T17:00:00Z', tp1_price: 608.00, tp1_premium: 3.00,
    exit_reason: 'Trailing stop', exit_price: 612.00, exit_premium: 4.00,
    closed_at: '2026-11-20T20:00:00Z' });
  const MISSING_TP1 = row({ ...REC, id: 'a3333333-3333-4333-8333-333333333333', stock: 'CRM', status: 'Closed',
    price: 260.00, strike: 265, premium: 2.00, entry_premium_real: 2.00, expiration: '2026-12-18',
    timestamp: '2026-12-16T15:00:00Z', tp1_at: '2026-12-16T17:00:00Z', tp1_price: 263.00,
    tp1_premium: null, tp1_premium_source: null,
    exit_reason: 'Trailing stop', exit_price: 264.00, exit_premium: 3.00,
    closed_at: '2026-12-16T20:00:00Z' });
  const MISSING_EXIT = row({ ...REC, id: 'a4444444-4444-4444-8444-444444444444', stock: 'GOOGL', status: 'Closed',
    price: 180.00, strike: 185, premium: 1.50, entry_premium_real: 1.50, expiration: '2026-12-18',
    timestamp: '2026-12-15T15:00:00Z', exit_reason: 'Initial stop', exit_price: 178.00,
    exit_premium: null, exit_premium_source: null, closed_at: '2026-12-15T20:00:00Z' });
  const UNKNOWN_SOURCE = row({ ...REC, id: 'a5555555-5555-4555-8555-555555555555', stock: 'TSM', status: 'Closed',
    price: 200.00, strike: 205, premium: 2.00, entry_premium_real: 2.00, expiration: '2026-12-18',
    timestamp: '2026-12-14T15:00:00Z', exit_reason: 'Trailing stop', exit_price: 206.00,
    exit_premium: 9.99, exit_premium_source: null, closed_at: '2026-12-14T20:00:00Z' });
  // Rounding parity: 4.135 reads $4.13 on the track record.
  const CENTS = row({ ...REC, id: 'a6666666-6666-4666-8666-666666666666', stock: 'AMD', status: 'Closed',
    price: 150.00, strike: 155, premium: 2.00, entry_premium_real: 2.00, expiration: '2026-12-18',
    timestamp: '2026-12-18T15:00:00Z', exit_reason: 'Trailing stop', exit_price: 156.00,
    exit_premium: 4.135, closed_at: '2026-12-18T20:00:00Z' });
  // Resolved, but closed_at never stamped: the ledger repair pins it
  // to the target, so it sorts there instead of first.
  const NULL_CLOSE = row({ ...REC, id: 'a7777777-7777-4777-8777-777777777777', stock: 'SPCX', status: 'Closed',
    price: 100.00, strike: 105, premium: 2.00, entry_premium_real: 2.00, expiration: '2026-12-18',
    timestamp: '2026-12-10T15:00:00Z', tp1_at: '2026-12-10T17:00:00Z', tp1_price: 103.00, tp1_premium: 2.50,
    exit_reason: 'Trailing stop', exit_price: 104.00, exit_premium: 2.80, closed_at: null });
  const TYPO_CLOSE = row({ ...REC, id: 'a8888888-8888-4888-8888-888888888888', stock: 'TSLA', status: 'Closed',
    price: 350.00, strike: 360, premium: 3.00, entry_premium_real: 3.00, expiration: '2026-12-18',
    timestamp: '2026-12-12T15:00:00Z', tp1_at: '2026-12-12T17:30:00Z', tp1_price: 358.00, tp1_premium: 4.00,
    exit_reason: 'Trailing stop', exit_price: 359.00, exit_premium: 4.20,
    closed_at: '2025-12-12T20:00:00Z' });
  const UNRESOLVED = row({ id: 'a9999999-9999-4999-8999-999999999999', stock: 'AAPL', status: 'Closed',
    signal_title: 'UNRESOLVEDSECRET', price: 8888.88, strike: 8888, premium: 88.88,
    timestamp: '2026-12-19T15:00:00Z', exit_reason: null, closed_at: null });
  const BLANK_REASON = row({ id: 'b1111111-1111-4111-8111-111111111111', stock: 'MSFT', status: 'Closed',
    signal_title: 'UNRESOLVEDSECRET2', price: 7777.77, strike: 7777, premium: 77.77,
    timestamp: '2026-12-19T16:00:00Z', exit_reason: '   ', closed_at: '2026-12-19T20:00:00Z' });

  const page = await newPage({ fixture: {
    session: session('synthetic-prov', 'prov@example.com'),
    entitlement: { entitlement_status: 'active', plan: 'full', allowed_ticker: null, allowed_tickers: [] },
    tickers: LIVE, brief: BRIEF,
    signals: [UNRESOLVED, BLANK_REASON, ESTIMATED, PRE, MISSING_TP1, MISSING_EXIT,
      UNKNOWN_SOURCE, CENTS, NULL_CLOSE, TYPO_CLOSE, SPY_OPEN] } });
  await page.goto(BASE + '/');
  await waitText(page, '#alerts-scroll', 'Open trades');
  const history = await text(page, '#history-scroll');
  const alerts = await text(page, '#alerts-scroll');
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('#history-scroll [data-trade]')].map(b => b.dataset.trade.slice(0, 9)));
  console.log('  history order:', order.join(', '));
  console.log('  history:', history.replace(/\n/g, ' | ').slice(0, 900));

  check('subtitle admits the window, never a count',
    (await text(page, '#history-sub')) === 'From the latest 100 closed trades on your engines',
    await text(page, '#history-sub'));
  check('unresolved and blank-reason rows never render anywhere',
    !/UNRESOLVEDSECRET|8888\.88|7777\.77|a9999999|b1111111/.test(await html(page)));
  check('null close sorts by its repaired time, not first',
    order[0] === 'a6666666-' && order.indexOf('a7777777-') > order.indexOf('a8888888-')
    && order[order.length - 1] === 'a2222222-', order.join(','));
  check('open trade stays under Open trades, untouched by the closed filter',
    has(alerts, '605 Call') && has(alerts, 'Premium $2.10'));
  check('estimated exit labelled beside its figure',
    has(history, '$8.25 (Estimated premium)'), history.slice(0, 300));
  check('estimated trade carries no dollar change',
    !/\+\$325|\+\$150/.test(history.split('AMZN')[1]?.split('\n').slice(0, 4).join(' ') || 'x'));
  check('pre-recorded row labelled, recorded-looking columns included',
    has(history, 'Before recorded premiums'));
  check('missing exit says Not recorded, no dash premium',
    has(history, 'Not recorded') && !/premium –/.test(history));
  check('unknown-provenance premium suppressed as Not recorded',
    lacks(history, '$9.99'));
  check('rounding matches the track record to the cent',
    has(history, '$4.13') && lacks(history, '$4.14'), history.slice(0, 300));
  check('fully recorded trade still gets its dollar change', has(history, '+$214') || has(history, '+$213'));

  const openDetail = async (id) => {
    await page.evaluate(i => document.querySelector(`#history-scroll [data-trade="${i}"]`).click(), id);
    await page.waitForTimeout(550);
    const d = await text(page, '#detail');
    await page.evaluate(() => document.getElementById('dback').click());
    await page.waitForTimeout(500);
    return d;
  };
  await page.click('.tab[data-room="history"]'); await page.waitForTimeout(150);

  const est = await openDetail(ESTIMATED.id);
  console.log('  estimated detail:', est.replace(/\n/g, ' | ').slice(0, 600));
  check('estimated detail sentence, Canon verbatim',
    has(est, "This premium comes from an options pricing model, not a recorded quote, so we don't show a dollar change for this trade."));
  check('estimated detail labels exit and TP3, recorded entry stays clean',
    (est.match(/Estimated premium/g) || []).length >= 2 && has(est, 'premium $5.00') && !has(est, '$5.00 (Estimated'));
  check('weakest leg governs: no dollar change anywhere in the trade',
    !/[+−]\$\d/.test(est), est.replace(/\n/g, ' | ').slice(0, 400));
  check('TP3 detail reads the close, no invented column',
    has(est, '219.00') && has(est, 'TP3'));

  const pre = await openDetail(PRE.id);
  check('pre-recorded detail sentence, Canon verbatim',
    has(pre, "This alert predates our recorded premiums, which begin November 30th, 2026. Any premium shown is estimated, and we don't show a dollar change for this trade."));
  check('pre-recorded legs labelled, no dollar change',
    has(pre, 'Before recorded premiums') && !/[+−]\$\d/.test(pre), pre.replace(/\n/g, ' | ').slice(0, 400));

  const missTp = await openDetail(MISSING_TP1.id);
  check('hit TP1 with no premium says Not recorded in its row',
    /TP1\n[^\n]*Not recorded/.test(missTp) || has(missTp, 'premium Not recorded'), missTp.replace(/\n/g, ' | ').slice(0, 500));
  check('missing detail sentence, Canon verbatim',
    has(missTp, "No premium was recorded for this leg, so there's no change to show."));
  check('missing TP1 removes the trade dollar change too', !/[+−]\$\d/.test(missTp));

  const typo = await openDetail(TYPO_CLOSE.id);
  check('close stamped before entry repairs to the target day',
    lacks(typo, 'Dec 12, 2025') && has(typo, 'Dec 12'), typo.replace(/\n/g, ' | ').slice(0, 400));
  const ov = await overflow(page);
  check('no horizontal overflow at 393', ov.doc <= ov.win + 1, JSON.stringify(ov));
  await finish(page, 'provenance');
}

/* ================================================================
   Static checks on the shipped files.
   ================================================================ */
scenario('static checks');
{
  const shipped = ['index.html', 'config.js', 'bcs-client.js', 'app.js', 'sw.js', 'manifest.webmanifest'];
  const walk = (d) => readdirSync(d).flatMap(n => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? (n === 'tests' ? [] : walk(p)) : [p];
  });
  const buildFiles = walk(APP).map(p => p.slice(APP.length + 1));
  console.log('  build files:', buildFiles.join(', '));
  check('no data.json, brief.json, or snapshot files in the build',
    !buildFiles.some(f => /(^|\/)(data|brief)\.json$|snapshot/i.test(f)), buildFiles.join(','));
  check('no JSON data files at all outside the manifest',
    !buildFiles.some(f => f.endsWith('.json')));
  for (const f of shipped) {
    const src = readFileSync(join(APP, f), 'utf8');
    // Negative assertions live here in tests/ on purpose; shipped grep stays clean.
    check(`${f}: no trial, plan switch, member-feel, or snapshot references`,
      !/trial|feel it as a member|plan switch|plan-switch|data\.json|brief\.json|snapshot/i.test(src));
    check(`${f}: no em dashes`, !src.includes('—'));
  }
  for (const f of ['config.js', 'bcs-client.js', 'app.js', 'sw.js']) {
    let ok = true, err = '';
    try { execFileSync(process.execPath, ['--check', join(APP, f)]); } catch (e) { ok = false; err = String(e.stderr || e); }
    check(`${f}: JS syntax`, ok, err);
  }
  const appSrc = readFileSync(join(APP, 'app.js'), 'utf8');
  check("Canon's live line is the freshness constant, once, old line gone",
    (appSrc.match(/Live alerts for your plan, with Telegram as the primary channel\./g) || []).length === 1
    && appSrc.includes('const LIVE_NOTE=') && !appSrc.includes('Nothing here is live'));
  check('Canon premium lines present, old recorded-only line gone',
    !appSrc.includes('Recorded premiums only')
    && appSrc.includes("This premium comes from an options pricing model, not a recorded quote, so we don't show a dollar change for this trade.")
    && appSrc.includes("This alert predates our recorded premiums, which begin November 30th, 2026. Any premium shown is estimated, and we don't show a dollar change for this trade.")
    && appSrc.includes("No premium was recorded for this leg, so there's no change to show.")
    && !/Black.Scholes/.test(appSrc));
  check('rounding is the track record formatter, plain toFixed',
    appSrc.includes('const r2=n=>Number(n).toFixed(2);') && !appSrc.includes('1e-6'));
  check('subtitle admits the 100-row window',
    appSrc.includes("'From the latest 100 closed trades on your engines'"));

  // Column list sanity against the December 21st probe. PostgREST
  // 400s the whole read over one invented column, which is exactly
  // how the live feed broke, so the allowlist here is the evidence:
  // every name the sample probed good, plus the premium source
  // columns the public ledger itself selects.
  const clientSrc2 = readFileSync(join(APP, 'bcs-client.js'), 'utf8');
  const cols = [...clientSrc2.match(/var SIGNAL_COLUMNS = \[([^\]]+)\]/)[1]
    .matchAll(/"([a-z0-9_]+)"/g)].map(m => m[1]);
  const PROVEN = new Set(['id','stock','price','status','signal_title','contract_type','strike',
    'premium','expiration','timestamp','tp1_at','tp2_at','tp1_price','tp2_price',
    'tp1_premium','tp2_premium','tp3_premium','play_entry','play_tp1','play_tp2','play_tp3',
    'play_stop','active_stop_price','exit_reason','exit_price','exit_premium','closed_at',
    'entry_premium_real','exit_premium_real','realized_pnl','entry_premium_source',
    'entry_premium_origin','tp1_premium_source','tp2_premium_source','tp3_premium_source',
    'exit_premium_source']);
  check('every selected column was probed in production', cols.every(c => PROVEN.has(c)),
    cols.filter(c => !PROVEN.has(c)).join(','));
  check('no TP3 timestamp or price column anywhere in the shell',
    !cols.includes('tp3_at') && !cols.includes('tp3_price')
    && !appSrc.includes('tp3_at') && !appSrc.includes('tp3_price'));
  check('premium source fields all selected',
    ['entry_premium_source','entry_premium_origin','tp1_premium_source','tp2_premium_source',
     'tp3_premium_source','exit_premium_source'].every(c => cols.includes(c)));
  check('closed read is resolved-only and nulls last, like the ledger',
    clientSrc2.includes('status=eq.Closed&exit_reason=not.is.null&exit_reason=neq.&order=closed_at.desc.nullslast&limit=100'));
  check('approved sign-in centering folded into the existing rules',
    /\.auth-col h1\{[^}]*text-align:center\}/.test(readFileSync(join(APP,'index.html'),'utf8'))
    && /\.auth-col \.lead\{[^}]*text-align:center\}/.test(readFileSync(join(APP,'index.html'),'utf8')));
  check('open read keeps its own unfiltered heading query',
    clientSrc2.includes('status=neq.Closed&order=timestamp.desc&limit=100'));
  check('Oculus is every live engine, never a fixed count in copy',
    appSrc.includes("sub='Every live engine'") && !/Oculus[^'\n]{0,40}\b(11|eleven)\b/i.test(appSrc));
  check('push enrollment absent (no subscribe call in the app, no permission ask)',
    !/pushManager\.subscribe|requestPermission|Notification\./.test(appSrc + readFileSync(join(APP, 'bcs-client.js'), 'utf8')));
  check('explicit signal columns, never select=*',
    !readFileSync(join(APP, 'bcs-client.js'), 'utf8').includes('select=*'));
  check('signal query scoped to entitled engines in the query itself',
    /stock=" \+ encodeURIComponent\(inList\(tickers\)\)/.test(readFileSync(join(APP, 'bcs-client.js'), 'utf8')));

  // Service worker: run its own isShellRequest in a VM rather than
  // trusting a reading of it. The worker only registers over https,
  // so runtime cache inspection on this http origin can only prove
  // the caches are empty, which scenarios 2 and 11 already did.
  const swSrc = readFileSync(join(APP, 'sw.js'), 'utf8');
  const listeners = {};
  const ctx = { self: null, URL, console, Date, JSON, Promise, String, Number, Object, Array,
    caches: { open: async () => ({ addAll: async () => {}, put: async () => {} }),
      keys: async () => [], delete: async () => true, match: async () => null },
    fetch: async () => { throw new Error('no network in vm'); } };
  ctx.self = { location: { origin: 'https://app.example.test' },
    addEventListener: (n, fn) => { listeners[n] = fn; },
    skipWaiting: () => {}, clients: { claim: () => {}, matchAll: async () => [] },
    registration: { showNotification: () => {}, pushManager: {} } };
  vm.createContext(ctx);
  vm.runInContext(swSrc + '\n;this.__isShellRequest = isShellRequest; this.__SHELL = SHELL; this.__DATA_PATH = DATA_PATH;', ctx);
  const isShell = (u) => ctx.__isShellRequest(new URL(u));
  console.log('  SW shell allowlist:', ctx.__SHELL.join(', '));
  for (const u of ['https://app.example.test/', 'https://app.example.test/index.html',
    'https://app.example.test/app.js', 'https://app.example.test/icons/bcs-icon-192.png'])
    check(`SW caches shell: ${new URL(u).pathname}`, isShell(u) === true);
  for (const u of ['https://app.example.test/api/push/unsubscribe',
    'https://app.example.test/auth/v1/token',
    'https://app.example.test/rest/v1/bcs_signals?select=id',
    'https://app.example.test/functions/v1/send-password-reset',
    'https://app.example.test/realtime/v1/websocket',
    'https://app.example.test/storage/v1/object/x',
    'https://synthetic.supabase.co/rest/v1/bcs_signals',
    'https://synthetic.supabase.co/auth/v1/token',
    'https://api.example.test/api/anything',
    'https://app.example.test/data.json',
    'https://app.example.test/some-random-page.html',
    'https://app.example.test/app.js/../rest/v1/bcs_signals'])
    check(`SW never caches: ${u.replace('https://', '')}`, isShell(u) === false);
  check('SW fetch handler returns before respondWith for non-shell and non-GET',
    /if \(event\.request\.method !== "GET"\) return;/.test(swSrc)
    && /if \(!isShellRequest\(url\)\) return;/.test(swSrc));
  check('SW has push, notificationclick, rotation handlers',
    ['push', 'notificationclick', 'pushsubscriptionchange'].every(n => n in listeners));
  check('SW registers only over https in the app',
    appSrc.includes("location.protocol==='https:'"));
}

await browser.close();
server.close();

let failed = 0, total = 0;
console.log('\n================ summary ================');
for (const s of results) {
  const bad = s.checks.filter(c => !c.ok);
  total += s.checks.length; failed += bad.length;
  console.log(`${bad.length ? 'FAIL' : 'PASS'}  ${s.name}  (${s.checks.length - bad.length}/${s.checks.length})`);
  for (const c of bad) console.log(`       - ${c.label}${c.evidence ? ' :: ' + c.evidence : ''}`);
}
console.log(`\n${total - failed}/${total} checks passed. Screenshots in ${SHOTS}`);
process.exit(failed ? 1 : 0);

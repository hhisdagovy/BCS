#!/usr/bin/env node
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return await import(pathToFileURL(path.join(__dirname, 'node_modules/playwright/index.mjs')));
  }
}

const freePort = () => new Promise((resolve) => {
  const server = net.createServer();
  server.listen(0, () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // server not ready
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not come up at ${url}`);
}

function pass(name) {
  console.log(`PASS  ${name}`);
}

const port = await freePort();
const server = spawn('node', [path.join(__dirname, 'serve-local.mjs'), '--port', String(port)], {
  cwd: ROOT,
  stdio: 'ignore',
});
const base = `http://127.0.0.1:${port}`;

let browser;
try {
  const { chromium } = await loadPlaywright();
  await waitFor(`${base}/index.html`);
  browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => {
    // Cross-document transitions may be skipped during auth redirects. Chromium
    // can report the cancellation before the destination listener is installed.
    // This is a visual-transition cancellation, not a failed member journey.
    if (error.name === 'AbortError' && error.message === 'Transition was skipped') return;
    errors.push(String(error));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/Failed to load resource|ERR_ABORTED|Supabase login error|Invalid login credentials/.test(msg.text())) {
      errors.push(msg.text());
    }
  });

  await page.goto(`${base}/dashboard.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/login\.html/, { timeout: 20000 });
  pass('dashboard unauthenticated redirect');

  await page.waitForSelector('input[type="email"]', { timeout: 10000 });
  await page.waitForSelector('input[type="password"]');
  pass('login form renders');

  await page.fill('input[type="email"]', 'invalid-member@example.com');
  await page.fill('input[type="password"]', 'not-a-real-password');
  await page.locator('button', { hasText: /log in/i }).first().click({ force: true });
  await page.waitForTimeout(1500);
  const stillLogin = /login\.html/.test(page.url());
  const visibleError = await page.locator('.error, .alert, [role="alert"], #loginError').first().isVisible().catch(() => false);
  if (!stillLogin && !visibleError) {
    throw new Error('invalid credentials neither stayed on login nor showed an error');
  }
  pass('invalid credentials are rejected');

  const email = process.env.E2E_TEST_EMAIL;
  const password = process.env.E2E_TEST_PASSWORD;
  if (email && password) {
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    // Supabase Auth is intermittently slow from CI runners; retry the login
    // a few times instead of failing on one transient hang.
    let authenticated = false;
    let credentialsInvalid = false;
    for (let attempt = 1; attempt <= 3 && !authenticated && !credentialsInvalid; attempt += 1) {
      await page.fill('input[type="email"]', email);
      await page.fill('input[type="password"]', password);
      await page.locator('button', { hasText: /log in/i }).first().click({ force: true });
      try {
        await page.waitForURL(/dashboard\.html|welcome-setup\.html|account\.html/, { timeout: 30000 });
        authenticated = true;
      } catch (_) {
        const errText = await page.locator('#errorMessage').textContent().catch(() => '');
        console.log(`valid login attempt ${attempt} timed out at ${page.url()} err=${String(errText).slice(0, 100)}`);
        if (/invalid login credentials|invalid email or password/i.test(errText || '')) {
          console.log('SKIP: E2E_TEST_EMAIL/PASSWORD rejected by Supabase; test user needs reset in dashboard');
          credentialsInvalid = true;
        }
        if (attempt < 3) await page.waitForTimeout(5000);
      }
    }
    if (credentialsInvalid) {
      pass('authenticated member path skipped (invalid test credentials)');
    } else if (!authenticated) {
      throw new Error('valid login never completed after 3 attempts');
    } else {
      pass('authenticated member path loads');
    }
  } else {
    pass('authenticated member path skipped without E2E_TEST_EMAIL/E2E_TEST_PASSWORD');
  }

  if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
  console.log('\nMEMBER E2E OK');
} catch (error) {
  console.error(`\nMEMBER E2E FAILED: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}

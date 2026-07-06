// Playwright launch check for track-record.html
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let path = decodeURIComponent(url.pathname);
  if (path === '/') path = '/track-record.html';
  const file = join(root, path.replace(/^\//, ''));
  if (!file.startsWith(root) || !existsSync(file)) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

const errors = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(`${base}/track-record.html`, { waitUntil: 'networkidle', timeout: 30000 });
await page.waitForTimeout(3000);

const amt = await page.locator('#trModeledAmt').textContent();
const modeledCells = await page.locator('.tr-modeled').allTextContents();
const nonEmpty = modeledCells.filter((t) => t && !t.includes('\u2014') && t.trim() !== '');

await page.screenshot({ path: process.argv[2], fullPage: false });

await browser.close();
server.close();

console.log('Console errors:', errors.length);
errors.forEach((e) => console.log(' ', e));
console.log('trModeledAmt:', amt);
console.log('non-empty .tr-modeled cells:', nonEmpty.length);

const ok = errors.length === 0
  && amt && !amt.includes('\u2014')
  && nonEmpty.length >= 1;

process.exit(ok ? 0 : 1);
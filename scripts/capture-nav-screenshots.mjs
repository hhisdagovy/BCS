#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCRATCH = process.env.SCRATCH || path.join(__dirname, '.verify-scratch');

fs.mkdirSync(SCRATCH, { recursive: true });

function startServer() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = req.url.split('?')[0];
            const filePath = urlPath === '/' ? '/index.html' : urlPath;
            const full = path.join(ROOT, decodeURIComponent(filePath));
            if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
                res.writeHead(404); res.end('not found'); return;
            }
            const ext = path.extname(full);
            const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
            res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
            res.end(fs.readFileSync(full));
        });
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

async function main() {
    const server = await startServer();
    const port = server.address().port;
    const base = 'http://127.0.0.1:' + port;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

    for (const spec of [
        { name: 'index', url: base + '/index.html' },
        { name: 'dashboard', url: base + '/dashboard.html' }
    ]) {
        for (let i = 1; i <= 2; i++) {
            await page.goto(spec.url, { waitUntil: 'networkidle' });
            await page.waitForSelector('nav.nav-premium .nav-shimmer-ring', { timeout: 8000 });
            const nav = page.locator('nav.nav-premium');
            const box = await nav.boundingBox();
            if (!box || box.width < 200 || box.height < 40) {
                throw new Error(spec.name + ' run ' + i + ': nav dimensions too small');
            }
            await nav.screenshot({ path: path.join(SCRATCH, 'nav-desktop-' + spec.name + '-run' + i + '.png') });
        }
    }

    await browser.close();
    server.close();
    console.log('screenshots saved to', SCRATCH);
}

main().catch((err) => {
    console.error('capture-nav-screenshots: FAIL', err.message);
    process.exit(1);
});
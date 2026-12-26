// Validate the modeled-return disclosure at the point where returns are shown.
// Replay calculations are covered separately by audit-track-record and pricing tests.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'track-record.html'), 'utf8');
const controller = readFileSync(join(root, 'assets/js/pages/track-record-disclosure.js'), 'utf8');
const out = process.argv[2] || join(root, 'scripts', '.audit-scratch', 'methodology-check.txt');
mkdirSync(dirname(out), { recursive: true });

const trigger = html.match(/<button\b[^>]*id="trModeledInfo"[^>]*>Modeled<\/button>/)?.[0];
assert.ok(trigger, 'Modeled return badge must be a keyboard-accessible button');
assert.match(trigger, /aria-controls="trModeledDisclosure"/, 'Badge must control the disclosure');
assert.match(trigger, /aria-expanded="false"/, 'Badge must start collapsed');
const disclosure = html.match(/<div\b[^>]*id="trModeledDisclosure"[^>]*>([\s\S]*?)<\/div>/)?.[0];
assert.ok(disclosure, 'Modeled return disclosure must exist');
assert.match(disclosure, /popover="auto"/, 'Disclosure must support native light dismissal');
assert.match(disclosure, /modeled outcome, not a measured fill/, 'Modeled outcome caveat must remain');
assert.match(disclosure, /All tickers, all time, all directions, wins and losses included, modeled at 10% base risk/, 'Method scope and base risk must remain in the disclosure');
assert.match(disclosure, /Published results may not match any individual member's fills, timing, fees, taxes, slippage, or execution/, 'Execution caveats must remain');
assert.match(disclosure, /Currently-open positions are member-only and never appear on this page/, 'Open-position disclosure must remain');
assert.match(disclosure, /<a href="disclaimer">Risk Disclaimer<\/a>/, 'Risk disclaimer must remain linked');
assert.match(html, /<script src="assets\/js\/pages\/track-record-disclosure\.js" defer><\/script>/, 'Disclosure controller must be loaded');
for (const event of ['pointerenter', 'click', 'focus', 'toggle']) {
    assert.ok(controller.includes(`addEventListener('${event}'`), `Disclosure must handle ${event}`);
}
const text = 'Modeled return disclosure: accessible trigger, native popover, retained outcome/execution/open-position caveats, risk link and interaction controller OK.\n';
writeFileSync(out, text);
console.log(text);

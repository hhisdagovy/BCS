// SPCX is SpaceX (Space Exploration Technologies Corp, Nasdaq SPCX since
// June 2026), not an S&P 500 ETF. The channel icon must be the real SpaceX
// mark, and the name must read SpaceX wherever SPCX appears. The old
// SPCX.png was a 307-byte placeholder (black bar + red rectangle) and the
// name mappings all copied SPY's "S&P 500 ETF" label.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// SHA-256 of the placeholder SPCX.png (black bar + red rectangle, 307 bytes).
const PLACEHOLDER_SHA256 = 'eff37901aad35aa79aca00cb72076b28dc393f29ba795f00cb6a77db2cacca0c';

test('SPCX logo is the real SpaceX mark, not the placeholder', () => {
    const buf = fs.readFileSync(path.join(root, 'assets/logos/SPCX.png'));
    // PNG magic.
    assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'SPCX.png is a PNG');
    // Not the placeholder.
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    assert.notEqual(sha, PLACEHOLDER_SHA256, 'SPCX.png is not the old placeholder');
    assert.ok(buf.length > 500, 'SPCX.png carries a real mark, got ' + buf.length + ' bytes');
    // RGBA (IHDR color type 6): the mark is white on transparency, so it
    // reads on the dark theme instead of painting a black box.
    const colorType = buf[25];
    assert.equal(colorType, 6, 'SPCX.png is RGBA (transparent background), got color type ' + colorType);
});

test('SPCX channel icon points at the SpaceX logo and the name reads SpaceX', () => {
    const channels = read('assets/js/signal-channels.js');
    assert.ok(channels.includes('src="/assets/logos/SPCX.png"'), 'channel icon uses SPCX.png');
    assert.ok(channels.includes("SPCX: 'SpaceX'"), 'channel name is SpaceX');
    assert.ok(!channels.includes("SPCX: 'S&P 500 ETF'"), 'no S&P 500 ETF label survives for SPCX');
    const dashboard = read('dashboard.html');
    assert.ok(dashboard.includes('data-ticker="SPCX"'), 'dashboard carries the SPCX row');
    assert.ok(dashboard.includes('<span class="name">SpaceX</span>'), 'dashboard SPCX row names SpaceX');
    const signals = read('assets/js/backend-signals.js');
    assert.ok(signals.includes("'Space Exploration Technologies Corp'"), 'search aliases carry the full SpaceX name');
    assert.ok(!signals.includes("'SPCX S&P 500'"), 'no SPCX S&P 500 alias survives');
});

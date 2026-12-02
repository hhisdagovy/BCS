/* Channel recent-trade badges (dashboard.js scStatusInfo): a TP3 close
 * must read "TP3 Hit". The engine never stamps a tp3_at (the TP3 hit IS
 * the close), so the only record of it is the exit reason "TP3 Final
 * Target". Before the fix the win label topped out at TP2, and every TP3
 * close in the channel rows read "TP2 Hit". */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = fs.readFileSync(path.join(root, 'assets/js/pages/dashboard.js'), 'utf8');

function loadStatusInfo() {
    const start = DASH.indexOf('function scDir(s) {');
    const end = DASH.indexOf('/* ── Recent-trade rows');
    assert.ok(start !== -1 && end !== -1 && end > start, 'scStatusInfo block markers moved');
    const block = DASH.slice(start, end);
    assert.ok(block.includes('tp3Confirmed'), 'no TP3 branch in scStatusInfo');
    const sandbox = { console };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox, { filename: 'dashboard-scStatusInfo.js' });
    assert.equal(typeof sandbox.scStatusInfo, 'function', 'scStatusInfo not exposed by the block');
    return sandbox.scStatusInfo;
}

const scStatusInfo = loadStatusInfo();

/* Real rows, trimmed to what scStatusInfo reads (from the live
 * /api/signals/latest feed, 2026-12-01). Both MSFT puts closed at TP3:
 * tp1_at and tp2_at are stamped, tp3_at is null, the exit reason is the
 * only TP3 record. */
const MSFT_TP3_A = {
    stock: 'MSFT', status: 'Closed', exit_reason: 'TP3 Final Target',
    price: 490.00, exit_price: 472.70,
    contract: { type: 'Put', strike: 482.5, premium: 8.07, expiration: '2026-12-04' },
    tp1_at: '2026-12-01T15:30:30Z', tp1_price: 478.00,
    tp2_at: '2026-12-01T16:40:30Z', tp2_price: 475.00,
    tp3_at: null, closed_at: '2026-12-01T17:20:30Z',
};
const MSFT_TP3_B = {
    stock: 'MSFT', status: 'Closed', exit_reason: 'TP3 Final Target',
    price: 495.00, exit_price: 479.36,
    contract: { type: 'Put', strike: 492.5, premium: 9.00, expiration: '2026-12-04' },
    tp1_at: '2026-11-30T18:40:29Z', tp1_price: 486.00,
    tp2_at: '2026-12-01T14:40:34Z', tp2_price: 482.00,
    tp3_at: null, closed_at: '2026-12-01T14:40:49Z',
};

test('channel rows: a TP3 close reads TP3 Hit, not TP2 Hit', () => {
    assert.equal(scStatusInfo(MSFT_TP3_A).label, 'TP3 Hit');
    assert.equal(scStatusInfo(MSFT_TP3_A).cls, 'win');
    assert.equal(scStatusInfo(MSFT_TP3_B).label, 'TP3 Hit');
});

test('channel rows: TP2, TP1, stop, open and plain closes keep their labels', () => {
    const tp2 = { ...MSFT_TP3_A, exit_reason: 'TP2 hit', closed_at: '2026-12-01T16:40:30Z', exit_price: 475.00 };
    assert.equal(scStatusInfo(tp2).label, 'TP2 Hit');
    const tp1 = { ...MSFT_TP3_A, exit_reason: 'TP1 hit', tp2_at: null, tp2_price: null, closed_at: '2026-12-01T15:30:30Z', exit_price: 478.00 };
    assert.equal(scStatusInfo(tp1).label, 'TP1 Hit');
    const stopped = { ...MSFT_TP3_A, status: 'Stopped', exit_reason: 'Initial Stop Hit', tp1_at: null, tp1_price: null, tp2_at: null, tp2_price: null };
    assert.equal(scStatusInfo(stopped).label, 'Stopped');
    assert.equal(scStatusInfo({ stock: 'MSFT', status: 'Open', price: 490.00, contract: { type: 'Put' } }).label, 'Open');
    const eod = { stock: 'SPY', status: 'Closed', exit_reason: 'SPY End Of Day Close', price: 738.34, exit_price: 739.74, contract: { type: 'Call' }, closed_at: '2026-12-01T20:00:00Z' };
    assert.equal(scStatusInfo(eod).label, 'Closed +');
});

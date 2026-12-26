// Finding 12 (Dec 26 2026): one denominator, id-keyed rows, est. labels,
// shadow/variant exclusion from the public ledger.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ledgerModel, ledgerKey } from '../assets/js/public-ledger.mjs';
import { terminalSignals, resolvedSignals, isPublicLiveRow } from '../assets/js/public-replay.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

const row = (id, extra = {}) => ({
    id, stock: 'SPY', contract_type: 'Call', status: 'Closed', strike: 600,
    expiration: '2026-12-24', premium: 2, price: 590, vwap: 589,
    tp1_price: 595, tp2_price: 600, tp1_at: '2026-12-23T15:00:00Z', tp2_at: null,
    exit_price: 596, exit_reason: 'TP1 hit', closed_at: '2026-12-23T16:00:00Z',
    timestamp: '2026-12-23T14:30:00Z', exit_premium: 3,
    entry_premium_real: 2, entry_premium_source: 'midpoint',
    entry_premium_origin: 'moomoo_live', exit_premium_source: 'midpoint',
    ...extra,
});

test('same-minute same-ticker rows keep separate models by id', () => {
    const a = row(1), b = row(2, { exit_premium: 1, exit_price: 585 });
    const { map } = ledgerModel([a, b], 'ALL', 10000);
    assert.equal(map.size, 2);
    assert.notEqual(map.get(ledgerKey(a)).contractReturn,
        map.get(ledgerKey(b)).contractReturn);
});

test('terminal denominator excludes non-terminal exits', () => {
    const rows = [row(1), row(2, { exit_reason: 'Manual review' }),
        row(3, { exit_reason: 'Initial Stop Hit' })];
    assert.equal(resolvedSignals(rows).length, 3);
    assert.equal(terminalSignals(rows).length, 2);
});

test('shadow/variant/pre-flip rows excluded from public ledger', () => {
    assert.equal(isPublicLiveRow(row(1)), true);
    assert.equal(isPublicLiveRow(row(2, { mode: 'shadow' })), false);
    assert.equal(isPublicLiveRow(row(3, { variant_label: 'fib variant' })), false);
    assert.equal(isPublicLiveRow(row(4, { promotion_scoring_excluded: true })), false);
    assert.equal(isPublicLiveRow(row(5, { stock: 'AMD', timestamp: '2026-12-01T14:30:00Z' })), false);
    assert.equal(isPublicLiveRow(row(6, { stock: 'AMD', timestamp: '2026-12-03T14:30:00Z' })), true);
});

test('track page: PF/edge/cards share terminal denominator, cards dynamic', () => {
    const app = read('assets/js/pages/track-record-app.js');
    assert.ok(app.includes('tickerProfitFactor(terminalSignals(rows || []))'));
    assert.ok(app.includes('aggregateModeledContractEdge(publicTrades(resolvedRows))'));
    assert.ok(app.includes('present.filter(t => !TR_BT_ORDER.includes(t))'));
    assert.ok(!app.includes("'NVDA'"), 'shadow NVDA must not be a hardcoded card');
    assert.ok(app.includes("' resolved</span>"));
    assert.ok(!app.includes('replayKey('), 'collision-prone key must be gone');
});

test('history contract % carries est. unless both legs proven real', () => {
    const app = read('assets/js/pages/signal-history-app.js');
    assert.ok(app.includes("!(entryKind === 'real' && exitKind === 'real')"));
    assert.ok(app.includes('yahoo|stale_blocked|intrinsic_floor'));
});

test('RPC migration uses terminal denominator', () => {
    const sql = read('supabase/migrations/20261226_marketing_stats_terminal_denominator.sql');
    assert.ok(sql.includes("'trailing stop hit'"));
    assert.ok(sql.includes('terminal exits only'));
});

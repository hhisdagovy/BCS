// Focused parity checks for the homepage equity curve and Track Record replay.
//
//   node scripts/test-equity-curve-parity.mjs

import assert from 'node:assert/strict';
import { loadClosedSignals, loadClosedSignalsRest, publicTrades, replayPortfolio, replayWindow, formatReplayGain } from '../assets/js/public-replay.mjs';
import { snapshot } from '../assets/js/public-snapshot.mjs';
import { readFileSync } from 'node:fs';
import {
  aggregateModeledContractEdge,
  filterUsableModeledTrades,
  normalizeSignals,
  runReplay,
  MEASURED_ASSUMPTIONS,
} from '../assets/js/bcs-replay.mjs';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const indexApp = read('assets/js/pages/index-app.js');
const trackRecordApp = read('assets/js/pages/track-record-app.js') + read('assets/js/public-ledger.mjs');
const indexHtml = read('index.html');

let passed = 0;
let failed = 0;
function ok(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('\nEquity curve / Track Record parity\n');

for (const page of [indexApp, trackRecordApp]) {
  ok('public views share ledger and portfolio assumptions',
    page.includes('loadClosedSignals') && page.includes('replayPortfolio('));
  ok('public views exclude unusable contracts', page.includes('filterUsableModeledTrades(trades)'));
}
ok('homepage labels the replay as priceable resolved signals',
  indexApp.includes("actual: 'priced resolved signals'")
    && indexHtml.includes('priceable resolved signals'));
ok('receipt identifies the priced-signal denominator',
  indexHtml.includes('PRICED SIGNALS SIZED IN'));
// The opening views must already agree, not only after matching controls:
// the curve opens All time at $10,000, the track record headline's window
// and account. A 1-month default once put the two $10,897 apart on load
// while every matched-settings check passed.
ok('homepage curve opens on the track record window and account',
  indexApp.includes("let _timeframe = 'ALL';")
    && indexHtml.includes('<option value="ALL" selected>All time</option>')
    && indexHtml.includes('id="simRange"')
    && /id="simRange"[^>]*value="10000"|value="10000" id="simRange"/.test(indexHtml)
    && trackRecordApp.includes("' · All time · 10% base risk'")
    && trackRecordApp.includes('let _modelAccount  = 10000;'));

const rawRows = [
  {
    stock: 'SPY', contract_type: 'Call', strike: 737, expiration: '2026-06-12',
    premium: 4.0, price: 738.64, vwap: 738.2, exit_price: 742.48,
    timestamp: '2026-06-12 14:05:14+00', closed_at: '2026-06-12 14:55:17+00',
    exit_reason: 'TP3 Final Target', tp1_at: '2026-06-12 14:30:00+00',
    tp2_at: '2026-06-12 14:45:00+00',
  },
  {
    stock: 'SPY', contract_type: 'Put', strike: 749, expiration: '2026-05-14',
    premium: 1.4, price: 747.3, vwap: null, exit_price: 748.63,
    timestamp: '2026-05-14 17:10:34+00', closed_at: '2026-05-14 19:10:33+00',
    exit_reason: 'Initial Stop Hit',
  },
  {
    stock: 'META', contract_type: 'Call', strike: 595, expiration: '2026-06-18',
    premium: 11.82, price: 591.73, vwap: 591.8, exit_price: null,
    timestamp: '2026-06-15 14:20:36+00', closed_at: '2026-06-15 15:30:41+00',
    exit_reason: 'Initial Stop Hit',
  },
];
const normalized = normalizeSignals(rawRows);
const edge = aggregateModeledContractEdge(normalized);
const priceable = filterUsableModeledTrades(normalized);
const assumptions = {
  ...MEASURED_ASSUMPTIONS,
  startingAccount: 10000,
  contractPricing: true,
  timeDecay: true,
};
const homepageReplay = replayPortfolio(priceable, 10000);
const trackRecordReplay = runReplay([...priceable].reverse(), assumptions);

ok('replay filter count matches the modeled-edge denominator',
  priceable.length === edge.denominator,
  `filter=${priceable.length} edge=${edge.denominator}`);
ok('unpriceable rows do not enter the equity replay',
  priceable.length < normalized.length);
ok('homepage and Track Record share actual-exit equity results',
  homepageReplay.summary.endingEquity === trackRecordReplay.summary.endingEquity
    && homepageReplay.summary.accepted === trackRecordReplay.summary.accepted,
  `homepage=${homepageReplay.summary.endingEquity} track=${trackRecordReplay.summary.endingEquity}`);
ok('chronological ordering does not depend on fetch order',
  homepageReplay.equitySeries.at(-1).equity === trackRecordReplay.equitySeries.at(-1).equity);

// Simulate a server with a lower row ceiling than the requested range.
// The fake projects only requested columns, so forgetting exit_premium fails parity.
function fakeClient(rows, count = rows.length) {
  let fields;
  return {
    from() { return this; },
    select(list) { fields = list.split(','); return this; },
    eq(key, value) { assert.deepEqual([key, value], ['status', 'Closed']); return this; },
    order() { return this; },
    range(offset) {
      return { count, data: rows.slice(offset, offset + 1).map(row =>
        Object.fromEntries(fields.map(field => [field, row[field]]))) };
    },
  };
}
const full = [
  { ...rawRows[0], id: 1, exit_premium: 2, timestamp: '2026-12-12 14:05:14+00', closed_at: '2026-12-12 14:55:17+00', expiration: '2026-12-18', entry_premium_real: 4, entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live', exit_premium_source: 'midpoint' },
  { ...rawRows[0], id: 2, stock: 'META', exit_reason: ' ' },
  { ...rawRows[0], id: 3, stock: 'TSLA', premium: null },
];
const loaded = await loadClosedSignals(fakeClient(full));
assert.deepEqual(loaded.map(row => row.id), [1, 2, 3]);
assert.equal(loaded[0].vwap, 738.2);
await assert.rejects(loadClosedSignals(fakeClient([full[0], full[0]])), /Invalid/);
await assert.rejects(loadClosedSignals(fakeClient(full, 4)), /Incomplete/);
const selected = publicTrades(loaded);
assert.equal(selected.length, 1);
assert.equal(replayPortfolio(selected, 10000).summary.endingEquity, 9600);
assert.equal(replayPortfolio(selected, 1).summary.accepted, 0);
assert.equal(replayPortfolio([], 1000).summary.endingEquity, 1000);
assert.equal(formatReplayGain(-13.5), '−$13');
const older = { ...selected[0], entry_at: '2026-12-05T14:55:17Z', closed_at: '2026-12-05T15:00:00Z' };
const before = { ...older, entry_at: '2026-12-05T14:55:16Z' };
assert.deepEqual(replayWindow([before, older, ...selected], 'SPY', '1W'), [older, ...selected]);
assert.deepEqual(replayWindow(selected, 'META', 'ALL'), []);
ok('premium precedence, complete pagination, window boundary and loss rounding', true);

// The homepage curve must not wait on a third-party client library:
// a dead esm.sh import once left it at "Replay unavailable" while the
// numbers from our own API loaded. Own-API history first, plain
// PostgREST second, identical completeness contract either way.
ok('homepage history has no CDN client dependency',
  !indexApp.includes("import('/src/lib/supabase-browser.js')") && !indexApp.includes('getSupabase')
    && indexApp.includes("snapshot('history'")
    && indexApp.includes('loadClosedSignalsRest('));
ok('track record history has no CDN client dependency',
  !trackRecordApp.includes("import('/src/lib/supabase-browser.js')") && !trackRecordApp.includes('getSupabase')
    && trackRecordApp.includes("snapshot('history'")
    && trackRecordApp.includes('loadClosedSignalsRest(')
    && trackRecordApp.includes('fetchMarketingStatsRest('));
function fakeRest(rows, count = rows.length) {
  return async (url, options) => {
    const query = new URL(url).searchParams;
    assert.equal(options.headers.apikey, 'publishable-test');
    assert.equal(query.get('status'), 'eq.Closed');
    const offset = Number(query.get('offset'));
    const page = rows.slice(offset, offset + 1);
    return {
      ok: true, status: 206,
      headers: { get: (name) => name === 'content-range' ? `${offset}-${offset + page.length - 1}/${count}` : null },
      json: async () => page,
    };
  };
}
const restLoaded = await loadClosedSignalsRest({ url: 'https://example.supabase.co', key: 'publishable-test', fetchImpl: fakeRest(full) });
assert.deepEqual(restLoaded.map(row => row.id), [1, 2, 3]);
await assert.rejects(
  loadClosedSignalsRest({ url: 'https://example.supabase.co', key: 'publishable-test', fetchImpl: fakeRest([full[0], full[0]]) }),
  /Invalid/);
await assert.rejects(
  loadClosedSignalsRest({ url: 'https://example.supabase.co', key: 'publishable-test', fetchImpl: fakeRest(full, 4) }),
  /Incomplete/);
ok('REST history pagination matches the client completeness contract', true);
ok('changed homepage module dependencies are cache-busted',
  indexApp.includes("public-replay.mjs?v=") && indexApp.includes("public-snapshot.mjs?v="));

// The history snapshot is authoritative when it answers, so a
// truncated-but-valid payload must fail validation and fall through
// to REST instead of drawing a wrong curve from a subset.
const historyRow = { id: 1, stock: 'SPY', contract_type: 'Call', status: 'Closed', exit_reason: 'TP1' };
const historyStats = { total_alerts: 2, resolved: 1, profit_factor: 1.12, win_loss_ratio: 1.9 };
async function snapshotWith(payload) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ status: 200, json: async () => payload });
  try { return await snapshot('history', 6000); } finally { globalThis.fetch = original; }
}
assert.ok(await snapshotWith({ rows: [historyRow], count: 1, stats: historyStats, asOf: Date.now() }));
assert.equal(await snapshotWith({ rows: [historyRow], count: 1073, stats: historyStats, asOf: Date.now() }), null);
assert.equal(await snapshotWith({ rows: [historyRow], stats: historyStats, asOf: Date.now() }), null);
assert.equal(await snapshotWith({ rows: [historyRow], count: 1, stats: { total_alerts: '1073' }, asOf: Date.now() }), null);
ok('history snapshot requires its completeness count and numeric stats', true);

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);

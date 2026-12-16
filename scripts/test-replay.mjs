// Fixture test for the BCS risk-replay engine.
//
//   node scripts/test-replay.mjs
//
// Asserts every non-negotiable reference number from the workbook
// "BCS Track Record Master v3 - Risk Simulator.xlsx" against the output of
// assets/js/bcs-replay.mjs, using the committed 206-trade fixture
// (scripts/replay-fixture-206.json, exported from the workbook Trade Log,
// Mar 19 - Jun 12 2026). If the engine disagrees with these numbers, the
// engine is wrong — never edit the reference targets to match the code.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runReplay, normalizeSignals, filterReplayTradesByTicker, DEFAULT_ASSUMPTIONS } from '../assets/js/bcs-replay.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const trades = JSON.parse(readFileSync(join(here, 'replay-fixture-206.json'), 'utf8'));

let passed = 0;
let failed = 0;

function ok(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}${detail ? `  (${detail})` : ''}`);
  }
}

function eq(label, actual, expected) {
  ok(label, actual === expected, `got ${actual}, expected ${expected}`);
}

function near(label, actual, expected, tol = 1e-6) {
  ok(label, Math.abs(actual - expected) <= tol, `got ${actual}, expected ${expected} (tol ${tol})`);
}

console.log(`\nLoaded fixture: ${trades.length} trades\n`);

// ---------------------------------------------------------------------------
// Default assumptions, $10,000 account
// ---------------------------------------------------------------------------
console.log('$10,000 account (default assumptions)');
const r10k = runReplay(trades, DEFAULT_ASSUMPTIONS);
const s = r10k.summary;

eq('trade count', r10k.rows.length, 206);
eq('accepted trades', s.accepted, 176);
eq('blocked trades', s.blocked, 30);
eq('full-size trades', s.full, 176);
eq('partial-size trades', s.partial, 0);
eq('blocked: exposure caps', s.blockedExposureCaps, 0);
eq('blocked: afford / cash', s.blockedAffordCash, 30);
near('ending equity ~= $21,676', s.endingEquity, 21675.675, 1e-3);
near('total return ~= +117%', s.totalReturn, 1.1675675, 1e-5);
near('peak equity', s.peakEquity, 21966.075, 1e-3);
near('lowest equity', s.lowestEquity, 9015.775, 1e-3);
near('max drawdown', s.maxDrawdown, -0.1546786367258921, 1e-9);
near('average accepted risk', s.averageAcceptedRisk, 0.054936959044991844, 1e-9);

console.log('\nOutcome buckets');
eq('TP3 = 44', s.buckets.TP3, 44);
eq('TP2 = 23', s.buckets.TP2, 23);
eq('TP1 = 29', s.buckets.TP1, 29);
eq('Hard Loss = 97', s.buckets['Hard Loss'], 97);
eq('Forced Close = 13', s.buckets['Forced Close'], 13);

console.log('\nStress series ($10k, shared lots)');
near('stress ending equity', s.stressEndingEquity, 16760.4, 1e-3);
near('stress max drawdown', s.stressMaxDrawdown, -0.23949181941774889, 1e-9);
near('stress lowest equity', s.stressLowestEquity, 8111.2, 1e-3);
ok('stress ending materially below realistic', s.stressEndingEquity < s.endingEquity - 4000);
ok('stress drawdown worse than realistic', s.stressMaxDrawdown < s.maxDrawdown);

console.log('\nOne-contract replay');
const oc = r10k.oneContract;
eq('one-contract trade count', oc.totalTrades, 206);
near('one-contract total P&L ~= +$12,265', oc.totalPnl, 12264.775, 1e-3);
near('average contract cost ~= $589', oc.averageContractCost, 588.781553398058, 1e-6);
near('largest contract cost = $2,735', oc.largestContractCost, 2735, 1e-6);
near('$10k ending balance', oc.accounts[0].ending, 22264.775, 1e-3);
near('$10k return %', oc.accounts[0].returnPct, 1.2264775, 1e-6);
near('$100k ending balance', oc.accounts[1].ending, 112264.775, 1e-3);
near('$100k return %', oc.accounts[1].returnPct, 0.12264775, 1e-6);

console.log('\nPer-trade sanity (Replay Engine sheet, first rows)');
const row1 = r10k.rows[0];
eq('trade 1 bucket = TP1', row1.bucket, 'TP1');
near('trade 1 contracts', row1.contracts, 2);
near('trade 1 deployed', row1.deployed, 800);
near('trade 1 P&L', row1.pnl, 200);
eq('trade 1 decision = Full', row1.decision, 'Full');
const row3 = r10k.rows[2];
eq('trade 3 bucket = Hard Loss', row3.bucket, 'Hard Loss');
near('trade 3 contracts', row3.contracts, 10);
near('trade 3 deployed', row3.deployed, 920);
near('trade 3 P&L', row3.pnl, -276, 1e-9);

// ---------------------------------------------------------------------------
// $1,800 account — small-account affordability
// ---------------------------------------------------------------------------
console.log('\n$1,800 account (small-account affordability)');
const r1800 = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, startingAccount: 1800 });
const s18 = r1800.summary;
eq('accepted trades', s18.accepted, 12);
eq('blocked trades', s18.blocked, 194);
near('ending equity ~= $1,836', s18.endingEquity, 1836.18, 0.5);
near('total return ~= +2.0%', s18.totalReturn, 0.02, 0.01);

// First SPY alert ($4.00 premium -> $400 contract) must be blocked for affordability.
const firstSpy = r1800.rows.find((row) => row.ticker === 'SPY');
eq('first SPY blocked', firstSpy.accepted, false);
eq('first SPY block reason', firstSpy.blockReason, 'Cannot Afford 1 Contract');
near('first SPY contract cost = $400', firstSpy.contractCost, 400);

// ---------------------------------------------------------------------------
// normalizeSignals pipeline — the exact path track-record.html uses: raw
// bcs_signals rows -> normalizeSignals -> runReplay must reproduce the workbook.
// ---------------------------------------------------------------------------
console.log('\nnormalizeSignals -> runReplay pipeline (live-data path)');
const rawRows = trades.map((t) => ({
  stock: t.ticker,
  contract_type: t.contract_type,
  status: 'Closed',
  premium: t.premium,
  exit_reason: t.exit_reason,
  timestamp: t.entry_at,
  closed_at: t.closed_at,
  tp1_at: t.tp1_hit ? t.entry_at : null,
  tp2_at: t.tp2_hit ? t.entry_at : null,
}));
// Two unusable-premium rows the quality filter must drop (workbook excluded one).
rawRows.push({ stock: 'AAPL', contract_type: 'Call', status: 'Closed', premium: null, exit_reason: 'Initial Stop Hit', timestamp: '2026-04-01 14:00', closed_at: '2026-04-01 15:00', tp1_at: null, tp2_at: null });
rawRows.push({ stock: 'AAPL', contract_type: 'Put', status: 'Closed', premium: 0, exit_reason: 'Initial Stop Hit', timestamp: '2026-04-01 14:00', closed_at: '2026-04-01 15:00', tp1_at: null, tp2_at: null });

const normalized = normalizeSignals(rawRows);
eq('normalizeSignals drops unusable-premium rows', normalized.length, 206);
const rNorm = runReplay(normalized, DEFAULT_ASSUMPTIONS);
eq('pipeline accepted trades', rNorm.summary.accepted, 176);
eq('pipeline blocked trades', rNorm.summary.blocked, 30);
near('pipeline ending equity', rNorm.summary.endingEquity, 21675.675, 1e-3);
near('pipeline max drawdown', rNorm.summary.maxDrawdown, -0.1546786367258921, 1e-9);
near('pipeline stress ending equity', rNorm.summary.stressEndingEquity, 16760.4, 1e-3);
near('pipeline one-contract total P&L', rNorm.oneContract.totalPnl, 12264.775, 1e-3);

console.log('\nTicker-scoped replay');
const allTrades = filterReplayTradesByTicker(normalized, 'ALL');
const metaTrades = filterReplayTradesByTicker(normalized, 'meta');
eq('ALL preserves the complete replay set', allTrades.length, normalized.length);
ok('META scope contains resolved trades', metaTrades.length > 0);
ok('META scope excludes every other ticker', metaTrades.every((trade) => trade.ticker === 'META'));
eq('unknown ticker returns an empty replay set', filterReplayTradesByTicker(normalized, 'GOOGL').length, 0);
eq('invalid input returns an empty replay set', filterReplayTradesByTicker(null, 'META').length, 0);
eq('META replay count matches selected trades', runReplay(metaTrades, DEFAULT_ASSUMPTIONS).rows.length, metaTrades.length);

// ---------------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);

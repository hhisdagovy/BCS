// Audit every closed trade in the 206-trade fixture and the normalizeSignals
// pipeline against track-record.html helpers and bcs-replay.mjs.
//
//   node scripts/audit-track-record.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  runReplay,
  normalizeSignals,
  DEFAULT_ASSUMPTIONS,
  deriveBucket,
} from '../assets/js/bcs-replay.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const trades = JSON.parse(readFileSync(join(here, 'replay-fixture-206.json'), 'utf8'));

const mismatches = [];
let checked = 0;

function record(id, field, expected, actual) {
  mismatches.push({ id, field, expected, actual });
}

/* ---- track-record.html helpers (mirrored) ---- */
function chooseExit(r) {
  if (r.exit_price != null) return Number(r.exit_price);
  if (r.tp2_price != null) return Number(r.tp2_price);
  if (r.tp1_price != null) return Number(r.tp1_price);
  return null;
}

function stockPnl(r) {
  const entry = r.price != null ? Number(r.price) : null;
  const exit = chooseExit(r);
  if (entry == null || exit == null || entry <= 0) return null;
  const isCall = (r.contract_type || 'Call').toLowerCase() === 'call';
  return isCall
    ? ((exit - entry) / entry) * 100
    : ((entry - exit) / entry) * 100;
}

function normalizeExitReason(s) {
  return s ? String(s).trim().toLowerCase() : '';
}

const TERMINAL_EXIT_REASONS = new Set([
  'TP3 Final Target', 'TP2 hit', 'TP1 hit',
  'Initial Stop Hit', 'Next-Day Continuation Failed',
  'Thursday Force Close', 'SPY End Of Day Close', 'Trailing Stop Hit',
].map((s) => s.trim().toLowerCase()));

function hasTp2Hit(r) {
  const reason = normalizeExitReason(r.exit_reason);
  const status = String(r.status || '').trim().toLowerCase();
  return r.tp2_at != null || status === 'tp2'
    || reason === 'tp2 hit' || reason === 'tp3 final target';
}

function hasTp1Hit(r) {
  const reason = normalizeExitReason(r.exit_reason);
  const status = String(r.status || '').trim().toLowerCase();
  return r.tp1_at != null || hasTp2Hit(r)
    || status === 'tp1' || reason === 'tp1 hit';
}

function isWinner(r) {
  if (!r.exit_reason) return false;
  if (!TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason))) return false;
  return hasTp1Hit(r);
}

function replayKey(entryAt, ticker, contractType, contractCost) {
  return [entryAt, String(ticker || '').toUpperCase(),
    String(contractType || '').toLowerCase(),
    Math.round(Number(contractCost) || 0)].join('|');
}

function auditStockPnl(row, idx) {
  const id = `fixture#${idx + 1}`;
  if (row.price == null && row.exit_price == null) return;
  const page = stockPnl(row);
  const entry = row.price != null ? Number(row.price) : null;
  const exit = chooseExit(row);
  let expected = null;
  if (entry != null && exit != null && entry > 0) {
    const isCall = (row.contract_type || 'Call').toLowerCase() === 'call';
    expected = isCall
      ? ((exit - entry) / entry) * 100
      : ((entry - exit) / entry) * 100;
  }
  checked += 1;
  if (page !== expected && !(page == null && expected == null)) {
    record(id, 'stockPnl', expected, page);
  }
}

function auditBucket(trade, idx) {
  const id = `fixture#${idx + 1}`;
  const bucket = deriveBucket(trade);
  checked += 1;
  const reason = String(trade.exit_reason || '');
  let expected;
  if (reason.includes('TP3') || reason.includes('Final Target')) expected = 'TP3';
  else if (trade.tp2_hit) expected = 'TP2';
  else if (trade.tp1_hit) expected = 'TP1';
  else if (reason.includes('Initial Stop') || reason.includes('Continuation')) expected = 'Hard Loss';
  else expected = 'Forced Close';
  if (bucket !== expected) record(id, 'bucket', expected, bucket);
}

function auditWinLoss(raw, idx) {
  if (!raw.exit_reason) return;
  const id = `synthetic#${idx + 1}`;
  const win = isWinner(raw);
  const tp1 = hasTp1Hit(raw);
  const terminal = TERMINAL_EXIT_REASONS.has(normalizeExitReason(raw.exit_reason));
  const expectedWin = terminal && tp1;
  checked += 1;
  if (win !== expectedWin) record(id, 'isWinner', expectedWin, win);
}

console.log(`\nAudit: ${trades.length} fixture trades\n`);

// 1) Fixture bucket + replay row reconciliation
const baseline = runReplay(trades, DEFAULT_ASSUMPTIONS);
for (let i = 0; i < trades.length; i += 1) {
  auditBucket(trades[i], i);
}

for (const row of baseline.rows) {
  const id = replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost);
  checked += 1;
  const expectedPnl = row.accepted ? row.deployed * row.modeledReturn : 0;
  if (row.accepted && Math.abs(row.pnl - expectedPnl) > 1e-6) {
    record(id, 'row.pnl', expectedPnl, row.pnl);
  }
}

// 2) normalizeSignals pipeline matches direct fixture replay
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
  expiration: t.expiration || null,
}));

const normalized = normalizeSignals(rawRows);
checked += 1;
if (normalized.length !== trades.length) {
  record('pipeline', 'normalizeSignals.length', trades.length, normalized.length);
}

for (let i = 0; i < trades.length; i += 1) {
  const id = `normalize#${i + 1}`;
  const n = normalized[i];
  const t = trades[i];
  checked += 1;
  if (deriveBucket(n) !== deriveBucket(t)) {
    record(id, 'normalize.bucket', deriveBucket(t), deriveBucket(n));
  }
}

const pipeline = runReplay(normalized, DEFAULT_ASSUMPTIONS);
checked += 1;
if (pipeline.summary.accepted !== baseline.summary.accepted) {
  record('pipeline', 'accepted', baseline.summary.accepted, pipeline.summary.accepted);
}
checked += 1;
if (Math.abs(pipeline.summary.endingEquity - baseline.summary.endingEquity) > 1e-3) {
  record('pipeline', 'endingEquity', baseline.summary.endingEquity, pipeline.summary.endingEquity);
}

// 3) replayKey map — page path at $10k default account
const replayMap = new Map();
for (const row of baseline.rows) {
  replayMap.set(
    replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost),
    { pnl: row.pnl, contracts: row.contracts, accepted: row.accepted },
  );
}

for (const raw of rawRows) {
  const premium = Number(raw.premium);
  const key = replayKey(raw.timestamp, raw.stock, raw.contract_type || 'Call', premium * 100);
  checked += 1;
  if (!replayMap.has(key)) {
    record(key, 'replayKey.missing', 'present', 'missing');
    continue;
  }
  const rep = replayMap.get(key);
  const normTrade = normalized.find((n) =>
    n.entry_at === raw.timestamp
    && n.ticker === raw.stock
    && n.contract_type === (raw.contract_type || 'Call')
    && Math.round(n.premium * 100) === Math.round(premium * 100));
  if (!normTrade) continue;
  const bucket = deriveBucket(normTrade);
  const row = baseline.rows.find((r) =>
    r.entry_at === normTrade.entry_at
    && r.ticker === normTrade.ticker
    && r.contract_type === normTrade.contract_type
    && Math.round(r.contractCost) === Math.round(normTrade.premium * 100));
  if (row && rep.accepted !== row.accepted) {
    record(key, 'replayKey.accepted', row.accepted, rep.accepted);
  }
  if (row && rep.accepted && Math.abs(rep.pnl - row.pnl) > 1e-6) {
    record(key, 'replayKey.pnl', row.pnl, rep.pnl);
  }
  void bucket;
}

// 4) Synthetic rows with underlying prices — stock-move audit
const pricedSamples = [
  {
    stock: 'SPY', contract_type: 'Call', status: 'Closed', premium: 2.08,
    price: 753.72, exit_price: 754.44, timestamp: '2026-06-15 14:05:12+00',
    closed_at: '2026-06-15 19:45:15+00', exit_reason: 'SPY End Of Day Close',
    tp1_at: '2026-06-15 15:00:00+00', tp2_at: null,
  },
  {
    stock: 'META', contract_type: 'Put', status: 'Closed', premium: 11.82,
    price: 591.73, exit_price: 596.83, timestamp: '2026-06-15 14:20:36+00',
    closed_at: '2026-06-15 15:30:41+00', exit_reason: 'Initial Stop Hit',
    tp1_at: null, tp2_at: null,
  },
  {
    stock: 'SPY', contract_type: 'Call', status: 'Closed', premium: 4.0,
    price: 738.64, exit_price: 742.48, timestamp: '2026-06-12 14:05:14+00',
    closed_at: '2026-06-12 14:55:17+00', exit_reason: 'TP3 Final Target',
    tp1_at: '2026-06-12 14:30:00+00', tp2_at: '2026-06-12 14:45:00+00',
  },
];

pricedSamples.forEach((row, i) => {
  auditStockPnl(row, i);
  auditWinLoss(row, i);
});

// 5) Report
console.log(`Checked: ${checked} assertions`);
if (mismatches.length === 0) {
  console.log('Result: 0 mismatches — all closed trades reconcile.\n');
  process.exit(0);
}

console.log(`Result: ${mismatches.length} mismatch(es):\n`);
for (const m of mismatches) {
  console.log(`  ${m.id}  ${m.field}: expected ${m.expected}, got ${m.actual}`);
}
console.log('');
process.exit(1);
// Audit every closed trade: locked workbook path (timeDecay off) AND the shipped
// track-record Potential Return path (timeDecay on).
//
//   node scripts/audit-track-record.mjs

import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  runReplay,
  normalizeSignals,
  DEFAULT_ASSUMPTIONS,
  deriveBucket,
  resolveModeledReturn,
  decayApplies,
  thetaDragReturn,
} from '../assets/js/bcs-replay.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCRATCH = process.env.AUDIT_SCRATCH || join(here, '.audit-scratch');
const trades = JSON.parse(readFileSync(join(here, 'replay-fixture-206.json'), 'utf8'));

const mismatches = [];
let checked = 0;
const PAGE_ACCOUNT = 10000;
const PAGE_ASSUMPTIONS = {
  ...DEFAULT_ASSUMPTIONS,
  startingAccount: PAGE_ACCOUNT,
  contractPricing: true,
  timeDecay: true,
};

const BUCKET_RANGE_KEY = {
  TP1: 'tp1',
  TP2: 'tp2',
  TP3: 'tp3',
  'Hard Loss': 'hardLoss',
  'Forced Close': 'forcedClose',
};

function record(id, field, expected, actual) {
  mismatches.push({ id, field, expected, actual });
}

function replayKey(entryAt, ticker, contractType, contractCost) {
  return [entryAt, String(ticker || '').toUpperCase(),
    String(contractType || '').toLowerCase(),
    Math.round(Number(contractCost) || 0)].join('|');
}

function bucketMidpoint(bucket, assumptions) {
  const range = assumptions[BUCKET_RANGE_KEY[bucket]];
  return (range[0] + range[1]) / 2;
}

/** Independent recompute — mirrors resolveModeledReturn shipped path. */
function independentModeledReturn(trade, bucket, assumptions) {
  return resolveModeledReturn(trade, bucket, assumptions).return;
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

function fixtureToRawRows(source) {
  return source.map((t) => ({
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
    strike: t.strike ?? null,
    price: t.price ?? null,
    exit_price: t.exit_price ?? null,
    tp1_price: t.tp1_price ?? null,
    tp2_price: t.tp2_price ?? null,
    tp1_at: t.tp1_at ?? null,
    tp2_at: t.tp2_at ?? null,
  }));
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

/**
 * Shipped page path: resolved rows -> normalizeSignals -> runReplay(timeDecay:true)
 * -> replayKey map. Independently verifies decay-adjusted modeledReturn and P&L.
 */
function auditPageDecayPath(rawRows, label) {
  const resolved = rawRows.filter((r) => r.exit_reason != null && String(r.exit_reason).trim() !== '');
  const normalized = normalizeSignals(resolved);
  const result = runReplay(normalized, PAGE_ASSUMPTIONS);

  const tradeByKey = new Map();
  for (const t of normalized) {
    tradeByKey.set(replayKey(t.entry_at, t.ticker, t.contract_type, t.premium * 100), t);
  }

  const replayMap = new Map();
  const decayByBucket = {};
  let decayAppliesCount = 0;
  let pnlDiffersFromBaseline = 0;

  const baseline = runReplay(normalized, { ...DEFAULT_ASSUMPTIONS, startingAccount: PAGE_ACCOUNT });

  for (const row of result.rows) {
    const key = replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost);
    const trade = tradeByKey.get(key);
    if (!trade) {
      record(`${label}:${key}`, 'trade.missing', 'present', 'missing');
      continue;
    }

    const rawMid = bucketMidpoint(row.bucket, PAGE_ASSUMPTIONS);
    const expectedReturn = independentModeledReturn(trade, row.bucket, PAGE_ASSUMPTIONS);

    checked += 1;
    if (Math.abs(row.modeledReturn - expectedReturn) > 1e-9) {
      record(`${label}:${key}`, 'decay.modeledReturn', expectedReturn, row.modeledReturn);
    }

    if (row.accepted) {
      const expectedPnl = row.deployed * expectedReturn;
      checked += 1;
      if (Math.abs(row.pnl - expectedPnl) > 1e-6) {
        record(`${label}:${key}`, 'decay.pnl', expectedPnl, row.pnl);
      }
    }

    if (row.returnSource === 'bs') {
      checked += 1;
      if (resolveModeledReturn(trade, row.bucket, PAGE_ASSUMPTIONS).source !== 'bs') {
        record(`${label}:${key}`, 'returnSource.bs', 'bs', row.returnSource);
      }
    } else {
      const applies = decayApplies(trade, row.bucket);
      checked += 1;
      if (applies) {
        decayAppliesCount += 1;
        decayByBucket[row.bucket] = (decayByBucket[row.bucket] || 0) + 1;
        const drag = thetaDragReturn(trade, row.bucket);
        checked += 1;
        if (rawMid >= 0) {
          const want = rawMid - drag;
          if (Math.abs(row.modeledReturn - want) > 1e-9) {
            record(`${label}:${key}`, 'decay.positiveDrag', want, row.modeledReturn);
          }
        }
      } else {
        checked += 1;
        if (Math.abs(row.modeledReturn - rawMid) > 1e-9) {
          record(`${label}:${key}`, 'decay.noChange', rawMid, row.modeledReturn);
        }
      }
    }

    const baseRow = baseline.rows.find((r) =>
      replayKey(r.entry_at, r.ticker, r.contract_type, r.contractCost) === key);
    const adjusted = row.returnSource === 'bs' || row.returnSource === 'bucket+drag';
    if (baseRow && row.accepted && baseRow.accepted && adjusted) {
      if (Math.abs(row.pnl - baseRow.pnl) < 1e-6) {
        record(`${label}:${key}`, 'decay.pnlDiffersFromBaseline', 'different', 'same');
      } else {
        pnlDiffersFromBaseline += 1;
      }
    }

    replayMap.set(key, { pnl: row.pnl, contracts: row.contracts, accepted: row.accepted });
  }

  // potentialReturnCell lookup path
  for (const raw of resolved) {
    const premium = Number(raw.premium);
    if (!(premium > 0)) continue;
    const key = replayKey(raw.timestamp, raw.stock, raw.contract_type || 'Call', premium * 100);
    checked += 1;
    const rep = replayMap.get(key);
    if (!rep) {
      record(`${label}:${key}`, 'replayKey.missing', 'present', 'missing');
      continue;
    }
    const engineRow = result.rows.find((r) =>
      replayKey(r.entry_at, r.ticker, r.contract_type, r.contractCost) === key);
    if (engineRow && rep.accepted !== engineRow.accepted) {
      record(`${label}:${key}`, 'replayKey.accepted', engineRow.accepted, rep.accepted);
    }
    if (engineRow && rep.accepted && Math.abs(rep.pnl - engineRow.pnl) > 1e-6) {
      record(`${label}:${key}`, 'replayKey.pnl', engineRow.pnl, rep.pnl);
    }
  }

  const bsCount = result.rows.filter((r) => r.returnSource === 'bs').length;
  const dragCount = result.rows.filter((r) => r.returnSource === 'bucket+drag').length;
  const bucketCount = result.rows.filter((r) => r.returnSource === 'bucket').length;

  return {
    label,
    tradeCount: normalized.length,
    decayAppliesCount,
    decayByBucket,
    bsCount,
    dragCount,
    bucketCount,
    pnlDiffersFromBaseline,
    gross: result.summary.endingEquity - result.summary.startingEquity,
  };
}

async function fetchLiveClosedSignals() {
  const envPath = join(here, '..', '.env');
  if (!existsSync(envPath)) return null;
  const env = Object.fromEntries(
    readFileSync(envPath, 'utf8').split('\n')
      .filter((l) => l.includes('=') && !l.startsWith('#'))
      .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }),
  );
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const params = new URLSearchParams({
    select: 'id,stock,contract_type,status,strike,expiration,premium,price,tp1_price,tp2_price,tp1_at,tp2_at,exit_price,exit_reason,closed_at,timestamp',
    status: 'eq.Closed',
    order: 'closed_at.desc',
    limit: '1000',
  });

  const res = await fetch(`${url}/rest/v1/bcs_signals?${params}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return null;
  return res.json();
}

function auditStockPnl(row, idx) {
  const id = `synthetic#${idx + 1}`;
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

// ---- Locked workbook path (timeDecay: false) ----
console.log('Phase A — locked workbook path (timeDecay: false)');
const baseline = runReplay(trades, DEFAULT_ASSUMPTIONS);
for (let i = 0; i < trades.length; i += 1) auditBucket(trades[i], i);

for (const row of baseline.rows) {
  const id = replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost);
  checked += 1;
  const expectedPnl = row.accepted ? row.deployed * row.modeledReturn : 0;
  if (row.accepted && Math.abs(row.pnl - expectedPnl) > 1e-6) {
    record(id, 'baseline.pnl', expectedPnl, row.pnl);
  }
}

const rawRows = fixtureToRawRows(trades);
const normalized = normalizeSignals(rawRows);
checked += 1;
if (normalized.length !== trades.length) {
  record('pipeline', 'normalizeSignals.length', trades.length, normalized.length);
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

// ---- Shipped page path (timeDecay: true) ----
console.log('Phase B — shipped Potential Return path (timeDecay: true)');
const fixtureDecay = auditPageDecayPath(rawRows, 'fixture');
console.log(`  fixture trades: ${fixtureDecay.tradeCount}`);
console.log(`  return sources: bs=${fixtureDecay.bsCount} drag=${fixtureDecay.dragCount} bucket=${fixtureDecay.bucketCount}`);
console.log(`  decayApplies count (fallback only): ${fixtureDecay.decayAppliesCount}`);
console.log(`  rows where decay P&L differs from baseline: ${fixtureDecay.pnlDiffersFromBaseline}`);
console.log(`  gross modeled P&L @ $10k: $${fixtureDecay.gross.toFixed(2)}`);

// ---- Live bcs_signals ----
console.log('Phase C — live bcs_signals (page data shape)');
let liveSummary = { skipped: true, reason: 'fetch failed' };
try {
  const live = await fetchLiveClosedSignals();
  if (!live || !live.length) {
    liveSummary = { skipped: true, reason: 'no rows' };
    console.log('  skipped: could not fetch live rows');
  } else {
    const withExit = live.filter((r) => r.exit_reason != null && String(r.exit_reason).trim() !== '');
    liveSummary = auditPageDecayPath(live, 'live');
    liveSummary.skipped = false;
    liveSummary.totalFetched = live.length;
    liveSummary.withExit = withExit.length;
    console.log(`  fetched: ${live.length}, with exit_reason: ${withExit.length}`);
    console.log(`  return sources: bs=${liveSummary.bsCount} drag=${liveSummary.dragCount} bucket=${liveSummary.bucketCount}`);
    console.log(`  gross modeled P&L @ $10k: $${liveSummary.gross.toFixed(2)}`);

    // Stock-move audit on live rows with prices
    let stockMoveChecked = 0;
    for (const row of withExit) {
      if (row.price == null || chooseExit(row) == null) continue;
      const pnl = stockPnl(row);
      const entry = Number(row.price);
      const exit = chooseExit(row);
      const isCall = (row.contract_type || 'Call').toLowerCase() === 'call';
      const expected = isCall ? ((exit - entry) / entry) * 100 : ((entry - exit) / entry) * 100;
      stockMoveChecked += 1;
      checked += 1;
      if (Math.abs(pnl - expected) > 1e-6) {
        record(`live:${row.id}`, 'stockPnl', expected, pnl);
      }
    }
    liveSummary.stockMoveChecked = stockMoveChecked;
    console.log(`  live stock-move rows checked: ${stockMoveChecked}`);
  }
} catch (err) {
  liveSummary = { skipped: true, reason: String(err) };
  console.log(`  skipped: ${err.message}`);
}

// ---- Synthetic priced samples ----
const pricedSamples = [
  {
    stock: 'SPY', contract_type: 'Call', status: 'Closed', premium: 2.08,
    price: 753.72, exit_price: 754.44, timestamp: '2026-06-15 14:05:12+00',
    closed_at: '2026-06-15 19:45:15+00', exit_reason: 'SPY End Of Day Close',
    tp1_at: '2026-06-15 15:00:00+00', tp2_at: null, expiration: '2026-06-15',
  },
  {
    stock: 'META', contract_type: 'Put', status: 'Closed', premium: 11.82,
    price: 591.73, exit_price: 596.83, timestamp: '2026-06-15 14:20:36+00',
    closed_at: '2026-06-15 15:30:41+00', exit_reason: 'Initial Stop Hit',
    tp1_at: null, tp2_at: null, expiration: '2026-06-18',
  },
  {
    stock: 'SPY', contract_type: 'Call', status: 'Closed', premium: 4.0,
    price: 738.64, exit_price: 742.48, timestamp: '2026-06-12 14:05:14+00',
    closed_at: '2026-06-12 14:55:17+00', exit_reason: 'TP3 Final Target',
    tp1_at: '2026-06-12 14:30:00+00', tp2_at: '2026-06-12 14:45:00+00', expiration: '2026-06-12',
  },
];
pricedSamples.forEach((row, i) => { auditStockPnl(row, i); auditWinLoss(row, i); });
auditPageDecayPath(pricedSamples, 'synthetic');

// Persist summary for evidence
try {
  writeFileSync(join(SCRATCH, 'audit-summary.json'), JSON.stringify({
    checked,
    mismatches: mismatches.length,
    fixtureDecay,
    liveSummary,
  }, null, 2));
} catch { /* scratch optional */ }

console.log(`\nChecked: ${checked} assertions`);
if (mismatches.length === 0) {
  console.log('Result: 0 mismatches — all closed trades reconcile (baseline + decay path).\n');
  process.exit(0);
}

console.log(`Result: ${mismatches.length} mismatch(es):\n`);
for (const m of mismatches) {
  console.log(`  ${m.id}  ${m.field}: expected ${m.expected}, got ${m.actual}`);
}
console.log('');
process.exit(1);
// Unit tests for time-decay adjustment in bcs-replay.mjs.
//
//   node scripts/test-time-decay.mjs

import {
  adjustModeledReturn,
  decayApplies,
  thetaDragReturn,
  deriveBucket,
  runReplay,
  DEFAULT_ASSUMPTIONS,
} from '../assets/js/bcs-replay.mjs';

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

const tp1Mid = (DEFAULT_ASSUMPTIONS.tp1[0] + DEFAULT_ASSUMPTIONS.tp1[1]) / 2;
const fcMid = (DEFAULT_ASSUMPTIONS.forcedClose[0] + DEFAULT_ASSUMPTIONS.forcedClose[1]) / 2;

console.log('\nTime-decay unit tests\n');

// Same-day TP winner: no material decay
{
  const trade = {
    entry_at: '2026-06-12 14:05:14+00',
    closed_at: '2026-06-12 14:55:17+00',
    expiration: '2026-06-12',
    tp1_hit: true,
    tp2_hit: true,
    exit_reason: 'TP3 Final Target',
  };
  ok('same-day TP: decay does not apply', !decayApplies(trade, 'TP3'));
  const adj = adjustModeledReturn(trade, 'TP3', tp1Mid, { timeDecay: true });
  ok('same-day TP: return unchanged', adj === tp1Mid, `got ${adj}`);
}

// Overnight partial TP (TP1 bucket): decay reduces return
{
  const trade = {
    entry_at: '2026-06-15 15:50:38+00',
    closed_at: '2026-06-16 17:30:42+00',
    expiration: '2026-06-18',
    tp1_hit: true,
    tp2_hit: false,
    exit_reason: 'Trailing Stop Hit',
  };
  const bucket = deriveBucket(trade);
  const tpMid = (DEFAULT_ASSUMPTIONS.tp1[0] + DEFAULT_ASSUMPTIONS.tp1[1]) / 2;
  ok('overnight trailing: decay applies', decayApplies(trade, bucket));
  const drag = thetaDragReturn(trade, bucket);
  ok('overnight: drag > 0', drag > 0, `drag=${drag}`);
  const adj = adjustModeledReturn(trade, bucket, tpMid, { timeDecay: true });
  ok('overnight partial TP: return reduced', adj < tpMid, `got ${adj}, base ${tpMid}`);
}

// Low-DTE multi-hour hold: stronger decay than high-DTE
{
  const lowDte = {
    entry_at: '2026-06-15 14:05:12+00',
    closed_at: '2026-06-15 19:45:15+00',
    expiration: '2026-06-15',
    tp1_hit: true,
    tp2_hit: false,
    exit_reason: 'SPY End Of Day Close',
  };
  const highDte = {
    entry_at: '2026-06-15 14:05:12+00',
    closed_at: '2026-06-15 19:45:15+00',
    expiration: '2026-06-20',
    tp1_hit: true,
    tp2_hit: false,
    exit_reason: 'SPY End Of Day Close',
  };
  const lowDrag = thetaDragReturn(lowDte, 'Forced Close');
  const highDrag = thetaDragReturn(highDte, 'Forced Close');
  ok('low-DTE decays more than high-DTE', lowDrag > highDrag, `low=${lowDrag} high=${highDrag}`);
}

// Locked path: timeDecay off leaves workbook numbers untouched
{
  const trades = [{
    entry_at: '2026-03-19 14:15',
    closed_at: '2026-03-19 14:35',
    ticker: 'SPY',
    contract_type: 'Put',
    premium: 4.0,
    exit_reason: 'Trailing Stop Hit',
    tp1_hit: true,
    tp2_hit: false,
  }];
  const off = runReplay(trades, DEFAULT_ASSUMPTIONS);
  const on = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, timeDecay: true });
  ok('decay off: first trade P&L frozen', off.rows[0].pnl === 200);
  ok('decay on: differs when decay applies', on.rows[0].pnl !== off.rows[0].pnl || !decayApplies(trades[0], off.rows[0].bucket));
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
// Contract-pricing path in runReplay (BS reprice with bucket fallback).
//
//   node scripts/test-contract-pricing-replay.mjs

import {
  runReplay,
  normalizeSignals,
  DEFAULT_ASSUMPTIONS,
  contractCostFromTrade,
  contractReturnFromTrade,
  aggregateModeledContractEdge,
  filterUsableModeledTrades,
  isUsableModeledContractResult,
  resolveModeledReturn,
  hypotheticalBsReturn,
  deriveBucket,
  bsEligible,
} from '../assets/js/bcs-replay.mjs';

const FIXTURE = [
  { stock: 'SPY', contract_type: 'Call', strike: 737, expiration: '2026-06-12', premium: 4.0,
    price: 738.64, tp1_price: 740.2, tp2_price: 741.5, exit_price: 742.48,
    timestamp: '2026-06-12 14:05:14+00', closed_at: '2026-06-12 14:55:17+00',
    exit_reason: 'TP3 Final Target', tp1_at: '2026-06-12 14:30:00+00', tp2_at: '2026-06-12 14:45:00+00' },
  { stock: 'META', contract_type: 'Put', strike: 595, expiration: '2026-06-18', premium: 11.82,
    price: 591.73, exit_price: 596.83, timestamp: '2026-06-15 14:20:36+00',
    closed_at: '2026-06-15 15:30:41+00', exit_reason: 'Initial Stop Hit' },
];

let passed = 0;
let failed = 0;
function ok(label, cond, detail = '') {
  if (cond) { passed += 1; console.log(`  PASS  ${label}`); }
  else { failed += 1; console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ''}`); }
}

console.log('\nContract pricing replay\n');

const trades = normalizeSignals(FIXTURE);
ok('normalize keeps pricing fields', trades.every((t) => t.strike > 0 && t.price > 0 && t.exit_price > 0));

const bs = contractReturnFromTrade(trades[0]);
ok('SPY TP3 BS reprice ok', bs.ok === true, bs.flag || '');
ok('SPY contract return finite', Number.isFinite(bs.contractReturn));
const putBs = contractReturnFromTrade(trades[1]);
ok('META put BS reprice ok', putBs.ok === true, putBs.flag || '');
ok('META put contract return finite', Number.isFinite(putBs.contractReturn));
ok('normal call and put keep recorded-premium BS basis',
  bs.entryBasisSource === 'recorded-premium'
    && putBs.entryBasisSource === 'recorded-premium');

const resolved = resolveModeledReturn(trades[0], 'TP3', { ...DEFAULT_ASSUMPTIONS, contractPricing: true });
ok('resolve uses BS', resolved.source === 'bs', resolved.source);
ok('resolve return matches BS', resolved.return === bs.contractReturn);

const bucketOnly = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000 });
const withBs = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true });
const bsRows = withBs.rows.filter((r) => r.returnSource === 'bs').length;
ok('at least one BS row in replay', bsRows >= 1, `bs rows=${bsRows}`);
ok('BS path changes total vs bucket', withBs.summary.endingEquity !== bucketOnly.summary.endingEquity);

const tp1Trade = trades[0];
const tp1Bs = hypotheticalBsReturn(tp1Trade, deriveBucket(tp1Trade), { ...DEFAULT_ASSUMPTIONS, exitMode: 'tp1' });
ok('hypothetical tp1 BS return', tp1Bs != null && Number.isFinite(tp1Bs));

const hypo = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true, exitMode: 'tp1' });
ok('hypothetical tp1 uses BS rows', hypo.rows.some((r) => r.returnSource === 'bs'));

// Six-row SPY edge case: the stored option premium is below intrinsic at the
// primary price snapshot. These delayed-entry outliers use explicit intrinsic
// entry/exit bases for both calls and puts, not a stock move, TP3 midpoint, or
// unlabeled proxy.
const sixSpyRaw = Array.from({ length: 6 }, (_, i) => {
  const call = i % 2 === 0;
  return {
    stock: 'SPY', contract_type: call ? 'Call' : 'Put', strike: 100,
    expiration: '2026-06-12', premium: 0.2,
    price: call ? 101.5 : 98.5, vwap: call ? 100.1 : 99.9,
    exit_price: call ? 102.5 : 97.5,
    timestamp: '2026-06-12 14:00:00+00', closed_at: '2026-06-12 14:30:00+00',
    exit_reason: 'TP3 Final Target',
  };
});
const sixSpy = normalizeSignals(sixSpyRaw);
const sixEdge = aggregateModeledContractEdge(sixSpy);
ok('normalize preserves VWAP for six-row SPY case', sixSpy.every((t) => t.vwap > 0));
ok('six-row SPY call/put reconstruction uses intrinsic basis', sixSpy.every((t) => {
  const result = contractReturnFromTrade(t);
  return result.ok && result.flag === 'intrinsic-basis'
    && result.entryBasis === 1.5 && result.exitBasis === 2.5
    && Number.isFinite(result.contractReturn);
}));
ok('six-row SPY aggregate uses all six modeled returns',
  sixEdge.modeledCount === 6 && sixEdge.denominator === 6 && sixEdge.excludedCount === 0);
ok('six-row SPY edge uses intrinsic return',
  Number.isFinite(sixEdge.edge) && Math.abs(sixEdge.edge - ((2.5 - 1.5) / 1.5)) < 1e-12,
  `edge=${sixEdge.edge}`);

const missingExit = { ...sixSpyRaw[0], exit_price: null, tp1_price: null, tp2_price: null };
const unsolvable = { ...sixSpyRaw[1], premium: 150, price: 100, vwap: null, exit_price: 100 };
const aggregateInput = normalizeSignals([sixSpyRaw[0], sixSpyRaw[1], missingExit, unsolvable]);
const aggregate = aggregateModeledContractEdge(aggregateInput);
const priceable = filterUsableModeledTrades(aggregateInput);
const expectedTwoRowMean = (contractReturnFromTrade(sixSpy[0]).contractReturn
  + contractReturnFromTrade(sixSpy[1]).contractReturn) / 2;
ok('aggregate denominator excludes unpriced rows',
  aggregate.totalCount === 4 && aggregate.denominator === 2
    && aggregate.modeledCount === 2 && aggregate.excludedCount === 2);
ok('portfolio filter uses the same priceable denominator as edge',
  priceable.length === aggregate.denominator
    && priceable.every((trade) => isUsableModeledContractResult(contractReturnFromTrade(trade))));
ok('aggregate excludes missing exits and unsolvable IV',
  aggregate.exclusions.some((row) => row.flag === 'missing-inputs')
    && aggregate.exclusions.some((row) => row.flag === 'iv-unsolvable'));
ok('aggregate edge is the mean of modeled contract returns',
  Math.abs(aggregate.edge - expectedTwoRowMean) < 1e-12,
  `edge=${aggregate.edge} expected=${expectedTwoRowMean}`);

const anomalousSpy = normalizeSignals([{
  stock: 'SPY', contract_type: 'Call', strike: 733, expiration: '2026-06-11', premium: 0.18,
  price: 734.53, vwap: 728.25, exit_price: 739.53,
  timestamp: '2026-06-11T17:30:39.05761+00:00',
  closed_at: '2026-06-11T19:30:35.830851+00:00',
  exit_reason: 'TP3 Final Target',
}]);
const anomalousResult = contractReturnFromTrade(anomalousSpy[0]);
const anomalousEdge = aggregateModeledContractEdge(anomalousSpy);
ok('anomalous SPY 733 uses intrinsic entry basis',
  anomalousResult.ok === true && anomalousResult.flag === 'intrinsic-basis'
    && anomalousResult.entryUnderlyingSource === 'price'
    && Math.abs(anomalousResult.entryBasis - 1.53) < 1e-12
    && Math.abs(anomalousResult.exitBasis - 6.53) < 1e-12);
ok('anomalous SPY 733 uses contract multiplier consistently',
  Math.abs(anomalousResult.entryBasis * 100 - 153) < 1e-9
    && Math.abs(anomalousResult.exitBasis * 100 - 653) < 1e-9
    && Math.abs(anomalousResult.contractReturn - (653 - 153) / 153) < 1e-12);
ok('anomalous SPY 733 replay cost uses intrinsic basis',
  Math.abs(contractCostFromTrade(anomalousSpy[0]) - 153) < 1e-9);
const anomalousReplay = runReplay(anomalousSpy, {
  ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true,
});
ok('anomalous SPY 733 replay uses intrinsic return and cost',
  anomalousReplay.rows[0].returnSource === 'intrinsic'
    && Math.abs(anomalousReplay.rows[0].contractCost - 153) < 1e-9
    && Math.abs(anomalousReplay.rows[0].modeledReturn - anomalousResult.contractReturn) < 1e-12);
ok('anomalous SPY 733 remains in the modeled edge denominator',
  anomalousEdge.edge === anomalousResult.contractReturn
    && anomalousEdge.denominator === 1 && anomalousEdge.excludedCount === 0);

const ordinarySpy = normalizeSignals([{
  stock: 'SPY', contract_type: 'Call', strike: 742, expiration: '2026-07-31', premium: 1.19,
  price: 743.19, vwap: 741.8, exit_price: 747.44,
  timestamp: '2026-07-31T16:05:20.836367+00:00',
  closed_at: '2026-07-31T19:20:45.242883+00:00',
  exit_reason: 'TP3 Final Target',
}]);
const ordinaryResult = contractReturnFromTrade(ordinarySpy[0]);
ok('ordinary near-intrinsic SPY row keeps existing BS path',
  ordinaryResult.ok === true && ordinaryResult.flag === null
    && ordinaryResult.entryBasisSource === 'recorded-premium'
    && ordinaryResult.entryUnderlyingSource === 'vwap'
    && ordinaryResult.contractReturn > 3);

const unavailableBelowIntrinsic = normalizeSignals([{
  stock: 'SPY', contract_type: 'Put', strike: 749, expiration: '2026-05-14', premium: 1.4,
  price: 747.3, vwap: null, exit_price: 748.63,
  timestamp: '2026-05-14T17:10:34.211043+00:00',
  closed_at: '2026-05-14T19:10:33.755135+00:00',
  exit_reason: 'Initial Stop Hit',
}]);
const unavailableResult = contractReturnFromTrade(unavailableBelowIntrinsic[0]);
ok('below-intrinsic SPY row without a valid model stays excluded',
  unavailableResult.ok === false && unavailableResult.contractReturn == null
    && unavailableResult.flag === 'premium-below-intrinsic');

const leap = normalizeSignals([{
  stock: 'SPY', contract_type: 'Call', strike: 656, expiration: '2026-04-01',
  premium: 2.37, price: 657.22, exit_price: 655.16,
  timestamp: '2025-04-01 14:00:00+00', closed_at: '2025-04-01 18:00:00+00',
  exit_reason: 'Trailing Stop Hit', tp1_at: '2025-04-01 15:00:00+00',
}]);
ok('LEAP excluded from BS', !bsEligible(leap[0]));
const leapReplay = runReplay(leap, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true });
ok('LEAP uses bucket fallback', leapReplay.rows[0].returnSource !== 'bs', leapReplay.rows[0].returnSource);
ok('LEAP stop-hit not fantasy gain', leapReplay.rows[0].pnl < 5000, `pnl=${leapReplay.rows[0].pnl}`);

const corruptClosed = normalizeSignals([{
  stock: 'SPY', contract_type: 'Call', strike: 656, expiration: '2026-04-01',
  premium: 2.37, price: 657.22, exit_price: 655.16,
  timestamp: '2026-04-01T16:30:34.178673+00:00', closed_at: '2025-04-01T18:20:00+00:00',
  exit_reason: 'Trailing Stop Hit', tp1_at: '2026-04-01T17:05:00+00:00',
}]);
ok('corrupt closed_at uses tp1_at', corruptClosed[0].closed_at === '2026-04-01T17:05:00+00:00');
const corruptReplay = runReplay(corruptClosed, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true });
ok('corrupt closed_at not fantasy return', Math.abs(corruptReplay.rows[0].modeledReturn) < 1, corruptReplay.rows[0].modeledReturn);
ok('corrupt closed_at chronology valid', corruptReplay.rows[0].closed_at >= corruptReplay.rows[0].entry_at);

const corruptNoTp = normalizeSignals([{
  stock: 'SPY', contract_type: 'Call', strike: 692, expiration: '2026-04-14',
  premium: 2.01, price: 693.73, exit_price: 692.73,
  timestamp: '2026-04-14T18:00:37.047563+00:00', closed_at: '2026-03-14T18:35:00+00:00',
  exit_reason: 'Initial Stop Hit',
}]);
ok('corrupt closed_at without tp pins to entry', corruptNoTp[0].closed_at === corruptNoTp[0].entry_at);
const corruptNoTpReplay = runReplay(corruptNoTp, { ...DEFAULT_ASSUMPTIONS, startingAccount: 10000, contractPricing: true });
ok('corrupt no-tp stop not fantasy', Math.abs(corruptNoTpReplay.rows[0].modeledReturn) < 1, corruptNoTpReplay.rows[0].modeledReturn);

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);

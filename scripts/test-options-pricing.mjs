// Validation + demo for assets/js/bcs-options-pricing.mjs.
//
//   node scripts/test-options-pricing.mjs
//
// Part 1 asserts the Black-Scholes engine and the implied-vol solver against
// textbook reference values and a price -> IV -> price round-trip.
// Part 2 reprices a fixture of 12 REAL closed bcs_signals rows (pulled
// 2026-06-17) and prints the modeled contract return next to the legacy
// stock-move return, so the gap between "what the stock did" and "what the
// contract did" is visible per trade.

import {
  blackScholesPrice, impliedVol, yearsToExpiry, repriceSignal, repriceLive,
} from '../assets/js/bcs-options-pricing.mjs';

let passed = 0;
let failed = 0;
function approx(label, got, want, tol = 1e-3) {
  const ok = Math.abs(got - want) <= tol;
  if (ok) { passed += 1; }
  else { failed += 1; console.log(`  FAIL ${label}: got ${got}, want ${want} (tol ${tol})`); }
}

console.log('Part 1 — engine validation\n');

// Textbook Black-Scholes: S=100, K=100, T=1, r=0.05, sigma=0.20, q=0.
// Reference: Call = 10.4506, Put = 5.5735.
approx('BS call (100/100/1y/5%/20%)', blackScholesPrice({ type: 'Call', S: 100, K: 100, T: 1, sigma: 0.2, r: 0.05 }), 10.4506, 1e-3);
approx('BS put  (100/100/1y/5%/20%)', blackScholesPrice({ type: 'Put', S: 100, K: 100, T: 1, sigma: 0.2, r: 0.05 }), 5.5735, 1e-3);

// Put-call parity: C - P = S - K e^{-rT}.
{
  const c = blackScholesPrice({ type: 'Call', S: 105, K: 100, T: 0.5, sigma: 0.3, r: 0.04 });
  const p = blackScholesPrice({ type: 'Put', S: 105, K: 100, T: 0.5, sigma: 0.3, r: 0.04 });
  approx('put-call parity', c - p, 105 - 100 * Math.exp(-0.04 * 0.5), 1e-6);
}

// IV round-trip: price a known sigma, recover it from the price.
{
  const sigma = 0.62;
  const price = blackScholesPrice({ type: 'Call', S: 210, K: 207.5, T: 3 / 365, sigma, r: 0.045 });
  const iv = impliedVol({ type: 'Call', price, S: 210, K: 207.5, T: 3 / 365, r: 0.045 });
  approx('IV round-trip', iv, sigma, 1e-3);
}

// Premium below intrinsic must be unsolvable (returns null), not a bogus IV.
{
  const iv = impliedVol({ type: 'Call', price: 0.18, S: 734.53, K: 733, T: 0.01, r: 0.045 });
  if (iv === null) { passed += 1; } else { failed += 1; console.log(`  FAIL below-intrinsic: expected null, got ${iv}`); }
}

// Expiry anchored to 16:00 ET (20:00 UTC); same-day 0DTE entry is a small T.
approx('yearsToExpiry 0DTE morning', yearsToExpiry('2026-06-15 14:05:00+00', '2026-06-15'), (6 / 24) / 365, 1e-4);

// --- repriceLive: open-position valuation against a live quote ----------------
// A real open row (TSLA put, pulled 2026-07-28).
const liveRow = {
  contract_type: 'Put', strike: 307.5, premium: 6.72,
  price: 306.07, expiration: '2026-07-31', timestamp: '2026-07-28 18:10:47+00',
};

// Valued at the entry instant with the entry price, the contract is worth what
// was paid: zero decay, zero move, zero return. This is the identity that keeps
// the live number anchored to the same math repriceSignal uses.
{
  const at = repriceLive(liveRow, liveRow.price, '2026-07-28 18:10:47+00');
  if (!at.ok) { failed += 1; console.log(`  FAIL repriceLive identity: flag ${at.flag}`); }
  approx('repriceLive identity value', at.value, liveRow.premium, 1e-6);
  approx('repriceLive identity return', at.contractReturn, 0, 1e-6);
  // decay/move are dollars (per-share x100), so the solver's 1e-6 price tolerance
  // lands at ~1e-4 here. A tenth of a cent is the meaningful bar.
  approx('repriceLive identity decay', at.decay, 0, 1e-3);
  approx('repriceLive identity move', at.move, 0, 1e-3);
}

// decay + move must reconstruct the total exactly — the split is a decomposition,
// not two independent estimates.
{
  const r = repriceLive(liveRow, 303.0, '2026-07-29 15:00:00+00');
  approx('repriceLive split reconstructs total', r.decay + r.move, r.perContract, 1e-9);
  // A put with the underlying 1% lower is worth more than at entry.
  if (!(r.perContract > 0)) { failed += 1; console.log(`  FAIL repriceLive put gains on a drop: got ${r.perContract}`); }
  else { passed += 1; }
  // Holding the underlying flat, time can only cost a long option money.
  if (r.decay < 0) { passed += 1; }
  else { failed += 1; console.log(`  FAIL repriceLive decay is negative: got ${r.decay}`); }
}

// Leverage is the whole point: a small underlying move is a large contract move.
{
  const r = repriceLive(liveRow, liveRow.price * 0.99, '2026-07-28 18:10:47+00');
  if (Math.abs(r.contractReturn) > 0.15) { passed += 1; }
  else { failed += 1; console.log(`  FAIL repriceLive leverage: 1% move gave only ${(r.contractReturn * 100).toFixed(1)}%`); }
}

// Bad rows must refuse to produce a number rather than invent one.
{
  // expiration BEFORE entry (a real data defect seen in bcs_signals)
  const bad = repriceLive({ ...liveRow, expiration: '2026-07-23' }, 306);
  if (!bad.ok && bad.value === null) { passed += 1; }
  else { failed += 1; console.log(`  FAIL repriceLive rejects stale expiration: got ${bad.value}`); }

  const noQuote = repriceLive(liveRow, null);
  if (!noQuote.ok && noQuote.flag === 'missing-inputs') { passed += 1; }
  else { failed += 1; console.log(`  FAIL repriceLive rejects a null quote: got ${noQuote.flag}`); }
}

// A mismatched entry snapshot can put the stored premium below intrinsic. Live
// value must fall back to the option's defensible intrinsic floor, not disappear.
{
  const spy = {
    contract_type: 'Call', strike: 763, premium: 1.53,
    price: 764.90, expiration: '2026-08-04', timestamp: '2026-08-04 14:00:00+00',
  };
  const r = repriceLive(spy, 764.54, '2026-08-04 14:30:00+00');
  if (r.ok && r.flag === 'intrinsic-lower-bound') { passed += 1; }
  else { failed += 1; console.log(`  FAIL SPY intrinsic fallback: got ${r.flag}`); }
  approx('SPY intrinsic fallback value', r.value, 1.54, 1e-9);
  approx('SPY intrinsic fallback P&L', r.perContract, 1, 1e-9);
}

console.log(`\n  ${passed} passed, ${failed} failed\n`);

// --- Part 2: reprice real closed signals --------------------------------------

// Real rows from bcs_signals (status='Closed'), pulled 2026-06-17.
const FIXTURE = [
  { stock: 'META', contract_type: 'Put',  strike: 600,   expiration: '2026-06-18', premium: 5.69,  price: 597.67, exit_price: 599.13, timestamp: '2026-06-16 14:20:39+00', closed_at: '2026-06-16 19:10:40+00', exit_reason: 'Trailing Stop Hit' },
  { stock: 'AMZN', contract_type: 'Call', strike: 245,   expiration: '2026-06-18', premium: 3.98,  price: 246.48, exit_price: 245.82, timestamp: '2026-06-15 15:50:38+00', closed_at: '2026-06-16 17:30:42+00', exit_reason: 'Trailing Stop Hit' },
  { stock: 'NVDA', contract_type: 'Call', strike: 207.5, expiration: '2026-06-18', premium: 4.2,   price: 209.92, exit_price: 210.32, timestamp: '2026-06-15 14:50:38+00', closed_at: '2026-06-16 14:10:40+00', exit_reason: 'Next-Day Continuation Failed' },
  { stock: 'TSLA', contract_type: 'Call', strike: 405,   expiration: '2026-06-18', premium: 11.06, price: 408.24, exit_price: 407.01, timestamp: '2026-06-15 15:10:36+00', closed_at: '2026-06-16 14:10:39+00', exit_reason: 'Next-Day Continuation Failed' },
  { stock: 'SPY',  contract_type: 'Call', strike: 752,   expiration: '2026-06-15', premium: 2.08,  price: 753.72, exit_price: 754.44, timestamp: '2026-06-15 14:05:12+00', closed_at: '2026-06-15 19:45:15+00', exit_reason: 'SPY End Of Day Close' },
  { stock: 'META', contract_type: 'Call', strike: 595,   expiration: '2026-06-18', premium: 9.82,  price: 596.22, exit_price: 592.34, timestamp: '2026-06-15 17:40:38+00', closed_at: '2026-06-15 19:40:37+00', exit_reason: 'Initial Stop Hit' },
  { stock: 'META', contract_type: 'Put',  strike: 595,   expiration: '2026-06-18', premium: 11.82, price: 591.73, exit_price: 596.83, timestamp: '2026-06-15 14:20:36+00', closed_at: '2026-06-15 15:30:41+00', exit_reason: 'Initial Stop Hit' },
  { stock: 'SPY',  contract_type: 'Call', strike: 742,   expiration: '2026-06-12', premium: 1.21,  price: 743.15, exit_price: 739.4,  timestamp: '2026-06-12 15:15:14+00', closed_at: '2026-06-12 15:50:39+00', exit_reason: 'Initial Stop Hit' },
  { stock: 'SPY',  contract_type: 'Call', strike: 737,   expiration: '2026-06-12', premium: 4.0,   price: 738.64, exit_price: 742.48, timestamp: '2026-06-12 14:05:14+00', closed_at: '2026-06-12 14:55:17+00', exit_reason: 'TP3 Final Target' },
  { stock: 'SPY',  contract_type: 'Call', strike: 733,   expiration: '2026-06-11', premium: 0.18,  price: 734.53, exit_price: 739.53, timestamp: '2026-06-11 17:30:39+00', closed_at: '2026-06-11 19:30:35+00', exit_reason: 'TP3 Final Target' },
  { stock: 'TSLA', contract_type: 'Put',  strike: 392.5, expiration: '2026-06-12', premium: 6.45,  price: 390.28, exit_price: 388.06, timestamp: '2026-06-10 14:10:41+00', closed_at: '2026-06-11 14:10:37+00', exit_reason: 'Next-Day Continuation Failed' },
  { stock: 'META', contract_type: 'Put',  strike: 580,   expiration: '2026-06-12', premium: 5.9,   price: 578.53, exit_price: 561.84, timestamp: '2026-06-10 15:00:43+00', closed_at: '2026-06-11 14:10:36+00', exit_reason: 'TP3 Final Target' },
];

const pct = (x) => (x == null ? '    n/a' : `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`);
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

console.log('Part 2 — real closed signals: stock move vs modeled contract move\n');
console.log(`${pad('Ticker', 6)} ${pad('Type', 5)} ${lpad('DTE', 4)} ${lpad('Stock', 8)} ${lpad('Contract', 9)} ${lpad('EntryIV', 8)}  Flag`);
console.log('-'.repeat(64));

for (const row of FIXTURE) {
  const res = repriceSignal(row);
  const dte = (res.tEntry * 365).toFixed(1);
  const iv = res.entryIV == null ? '   n/a' : `${(res.entryIV * 100).toFixed(0)}%`;
  console.log(
    `${pad(row.stock, 6)} ${pad(row.contract_type, 5)} ${lpad(dte, 4)} ` +
    `${lpad(pct(res.underlyingReturn), 8)} ${lpad(pct(res.contractReturn), 9)} ${lpad(iv, 8)}  ${res.flag || ''}`
  );
}

console.log('\nStock = legacy underlying-move return (today\'s headline math).');
console.log('Contract = modeled Black-Scholes contract return, constant IV (this module).');
process.exit(failed > 0 ? 1 : 0);

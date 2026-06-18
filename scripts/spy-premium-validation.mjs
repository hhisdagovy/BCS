// Validate the premium calculator on real SPY 0DTE data.
//
//   1. python3 scripts/fetch-vix-history.py     (needs Yahoo egress)
//   2. node scripts/spy-premium-validation.mjs
//
// Question: can we reproduce the owner's 133 hand-captured real 0DTE premiums
// using only trusted inputs (underlying price, strike, time to expiry) plus a
// published volatility index (VIX1D), with NO option quotes?
//
// For each trade it prices the contract three ways and reports premium error:
//   A) VIX1D used directly as sigma
//   B) VIX1D scaled by the single best-fit constant k (calibrated vol-risk factor)
//   C) the per-trade backed-out IV (the achievable floor; needs the real premium)
// It also regresses backed-out IV against VIX1D to show how tight the link is.

import { readFileSync } from 'fs';
import { blackScholesPrice, impliedVol, yearsToExpiry } from '../assets/js/bcs-options-pricing.mjs';

const CLOSE_HOUR_UTC = 21; // 16:00 ET in EST (all trade dates are Nov-early Mar, pre-DST)
const RATE = 0.045;

const fixture = JSON.parse(readFileSync(new URL('./spy-0dte-validation-fixture.json', import.meta.url)));
let vix;
try {
  vix = parseCsv(readFileSync(new URL('./vix-history.csv', import.meta.url), 'utf8'));
} catch {
  console.error('Missing scripts/vix-history.csv — run: python3 scripts/fetch-vix-history.py');
  process.exit(2);
}

function parseCsv(text) {
  const [head, ...lines] = text.trim().split('\n');
  const cols = head.split(',');
  const map = new Map();
  for (const line of lines) {
    const cells = line.split(',');
    const row = Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
    map.set(row.date, { vix1d: Number(row.vix1d), vix: Number(row.vix) });
  }
  return map;
}

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.floor(p * (s.length - 1))];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return { n: s.length, median: q(0.5), mean, p90: q(0.9), max: s[s.length - 1] };
};
const pctRow = (label, errs) => {
  const t = stats(errs);
  console.log(`  ${label.padEnd(34)} median ${(t.median * 100).toFixed(1)}%  mean ${(t.mean * 100).toFixed(1)}%  p90 ${(t.p90 * 100).toFixed(1)}%`);
};

// Build per-trade records with T, intrinsic, backed-out IV, and the day's VIX1D.
const recs = [];
for (const r of fixture.rows) {
  const day = vix.get(r.expiry);
  if (!day || !(day.vix1d > 0)) continue;
  const T = yearsToExpiry(r.entry_ts, r.expiry, CLOSE_HOUR_UTC);
  const ivActual = impliedVol({ type: 'Call', price: r.real_premium, S: r.underlying_at_entry, K: r.strike, T, r: RATE });
  if (ivActual == null || !(T > 0)) continue; // skip the below-intrinsic / unusable row
  recs.push({ ...r, T, ivActual, vix1d: day.vix1d / 100 });
}

console.log(`\nMatched ${recs.length} trades to a VIX1D close.\n`);

// Regression: ivActual = slope * vix1d + intercept.
const n = recs.length;
const sx = recs.reduce((a, r) => a + r.vix1d, 0);
const sy = recs.reduce((a, r) => a + r.ivActual, 0);
const sxx = recs.reduce((a, r) => a + r.vix1d * r.vix1d, 0);
const sxy = recs.reduce((a, r) => a + r.vix1d * r.ivActual, 0);
const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
const intercept = (sy - slope * sx) / n;
const meanY = sy / n;
const ssTot = recs.reduce((a, r) => a + (r.ivActual - meanY) ** 2, 0);
const ssRes = recs.reduce((a, r) => a + (r.ivActual - (slope * r.vix1d + intercept)) ** 2, 0);
const r2 = 1 - ssRes / ssTot;
console.log(`Backed-out IV  vs  VIX1D:  IV = ${slope.toFixed(2)}*VIX1D + ${(intercept * 100).toFixed(1)}%   R^2 = ${r2.toFixed(2)}`);

// Best-fit single scalar k for sigma = k * VIX1D (minimize premium error in dollars).
let bestK = 1, bestErr = Infinity;
for (let k = 0.4; k <= 2.5; k += 0.01) {
  const e = recs.reduce((a, r) => {
    const m = blackScholesPrice({ type: 'Call', S: r.underlying_at_entry, K: r.strike, T: r.T, sigma: k * r.vix1d, r: RATE });
    return a + Math.abs(m - r.real_premium) / r.real_premium;
  }, 0) / n;
  if (e < bestErr) { bestErr = e; bestK = k; }
}

const errA = [], errB = [], errC = [];
for (const r of recs) {
  const price = (sig) => blackScholesPrice({ type: 'Call', S: r.underlying_at_entry, K: r.strike, T: r.T, sigma: sig, r: RATE });
  errA.push(Math.abs(price(r.vix1d) - r.real_premium) / r.real_premium);
  errB.push(Math.abs(price(bestK * r.vix1d) - r.real_premium) / r.real_premium);
  errC.push(Math.abs(price(r.ivActual) - r.real_premium) / r.real_premium);
}

console.log('\nPremium reproduction error vs the real captured price:');
pctRow('A) sigma = VIX1D', errA);
pctRow(`B) sigma = ${bestK.toFixed(2)} * VIX1D  (calibrated)`, errB);
pctRow('C) sigma = per-trade actual IV (floor)', errC);
console.log('\nA is "free" (published index only). B adds one calibrated constant.');
console.log('C is the engine floor: how well BS fits when the vol is known.');

// Blue Chip Signals — contract-value pricing (Black-Scholes reprice).
//
// Pure functions only: no DOM, no fetch, no globals. Runs unchanged in the
// browser (ES module) and in Node (`node scripts/test-options-pricing.mjs`).
//
// WHY THIS EXISTS
// ---------------
// bcs_signals stores the option's value at ENTRY (`premium`) but never at exit.
// At exit it only records the UNDERLYING price (`exit_price`). So the headline
// marketing stat is forced to report the underlying's percent move and call it
// the signal's return:  (exit_price - price) / price.  That measures the stock,
// not the contract we actually trade. A call with a $2.40 premium can move +50%
// on a +2% underlying move; the stock-move number reports +2%.
//
// This module reprices the contract directly. The options math here is the same
// Black-Scholes engine a tool like optionsprofitcalculator.com runs:
//   1. Back the entry implied volatility out of the stored entry premium
//      (Black-Scholes is invertible: price + S + K + T + r -> sigma).
//   2. Reprice the contract at the exit underlying and exit time-to-expiry,
//      holding that implied volatility constant.
//   3. Contract return = (repriced exit premium - entry premium) / entry premium.
//
// CAPTURED EXACTLY: leverage + convexity of the move (full non-linear delta and
// gamma) and theta decay over the precise holding period.
// NOT CAPTURED: the change in implied volatility between entry and exit (vega).
// That constant-IV assumption is what makes this a MODELED contract value, not a
// measured fill. It runs slightly optimistic on losers (real IV usually bleeds
// after the catalyst). Fence it as modeled wherever it is shown, exactly like
// the Risk Simulator. A real measured fill needs the option's exit mark, which
// the Algo does not yet capture.
//
// The model never fabricates a number it cannot stand behind: when the stored
// premium is below intrinsic value (no real option trades there, so no IV
// exists) or the inputs are unusable, reprice returns a flagged result with a
// null contract return instead of inventing one.

// Standard-normal CDF via the Numerical Recipes complementary error function
// (accurate to ~1.2e-7, which is ample for an implied-vol solve).
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + z / 2);
  const ans = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
    t * (-0.82215223 + t * 0.17087277))))))))
  );
  return x >= 0 ? ans : 2 - ans;
}

function normCdf(x) {
  return 0.5 * erfc(-x / Math.SQRT2);
}

/**
 * Parse a timestamp to epoch ms. Accepts Date, epoch ms, ISO strings, and the
 * Postgres "YYYY-MM-DD HH:MM:SS+00" form (space separator, two-digit offset that
 * Date.parse rejects on its own). Returns NaN when unparseable.
 */
function parseInstant(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  let s = String(value).trim().replace(' ', 'T');
  // Normalize a bare two-digit offset ("+00" / "-05") to "+00:00".
  s = s.replace(/([+-]\d{2})$/, '$1:00');
  return Date.parse(s);
}

/** True for a call (any casing), false otherwise — matches deriveDirection in the replay engine. */
export function isCall(contractType) {
  return /call/i.test(String(contractType || ''));
}

/** Intrinsic value of the option at underlying S (max(0, S-K) for calls, max(0, K-S) for puts). */
export function intrinsicValue({ type, S, K }) {
  return Math.max(0, isCall(type) ? S - K : K - S);
}

/**
 * Black-Scholes price for a European option (no early exercise; close enough for
 * the short-dated index/large-cap contracts BCS trades).
 *
 * @param {object} p
 * @param {string} p.type  'Call' / 'Put' (any casing)
 * @param {number} p.S     underlying price
 * @param {number} p.K     strike
 * @param {number} p.T     time to expiry in YEARS
 * @param {number} p.sigma implied volatility (annualized, e.g. 0.45)
 * @param {number} [p.r]   risk-free rate (annualized), default 0.045
 * @param {number} [p.q]   dividend yield (annualized), default 0
 * @returns {number} option price (per share; multiply by 100 for one contract)
 */
export function blackScholesPrice({ type, S, K, T, sigma, r = 0.045, q = 0 }) {
  const call = /call/i.test(String(type));
  // At/after expiry, or with no vol, the option is worth its intrinsic value.
  if (!(T > 0) || !(sigma > 0)) {
    return Math.max(0, call ? S - K : K - S);
  }
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + (sigma * sigma) / 2) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const dfQ = Math.exp(-q * T);
  const dfR = Math.exp(-r * T);
  return call
    ? S * dfQ * normCdf(d1) - K * dfR * normCdf(d2)
    : K * dfR * normCdf(-d2) - S * dfQ * normCdf(-d1);
}

/**
 * Implied volatility from a quoted price, by bisection. Black-Scholes price is
 * monotonic increasing in sigma, so bisection is unconditionally stable (no
 * Newton blow-ups near zero vega on deep ITM / near-expiry contracts).
 *
 * Returns null when no implied vol can explain the price:
 *   - price at or below intrinsic value (no time value to solve for), or
 *   - price above the value at the vol cap (sigmaMax), or
 *   - inputs are unusable (non-positive S, K, T, or price).
 *
 * @returns {number|null} annualized implied volatility, or null if unsolvable.
 */
export function impliedVol({
  type, price, S, K, T, r = 0.045, q = 0,
  sigmaMin = 1e-4, sigmaMax = 5, tol = 1e-6, maxIter = 100,
}) {
  if (!(price > 0) || !(S > 0) || !(K > 0) || !(T > 0)) return null;

  const intrinsic = intrinsicValue({ type, S, K });
  // A price at or below intrinsic has no time value; no positive sigma reaches it.
  if (price <= intrinsic + 1e-8) return null;

  const priceAt = (sigma) => blackScholesPrice({ type, S, K, T, sigma, r, q });
  if (price > priceAt(sigmaMax)) return null; // beyond the vol cap

  let lo = sigmaMin;
  let hi = sigmaMax;
  for (let i = 0; i < maxIter; i += 1) {
    const mid = (lo + hi) / 2;
    const diff = priceAt(mid) - price;
    if (Math.abs(diff) < tol) return mid;
    if (diff < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Years between two instants, using the option's expiry at market close.
 * `expiration` is a plain date (YYYY-MM-DD) in bcs_signals; options settle at the
 * 16:00 ET close, so we anchor expiry to that instant. `closeHourUTC` defaults to
 * 20 (16:00 EDT). Returns 0 once the close has passed.
 *
 * @param {string|number|Date} from         entry/exit instant
 * @param {string} expiration                'YYYY-MM-DD'
 * @param {number} [closeHourUTC]            UTC hour of market close (20 = 16:00 EDT)
 * @returns {number} time to expiry in years (>= 0), or NaN if unparseable
 */
export function yearsToExpiry(from, expiration, closeHourUTC = 20) {
  const fromMs = from instanceof Date ? from.getTime() : parseInstant(from);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(expiration || '').trim());
  if (Number.isNaN(fromMs) || !m) return NaN;
  const expiryMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), closeHourUTC, 0, 0);
  const years = (expiryMs - fromMs) / (365 * 24 * 60 * 60 * 1000);
  return years > 0 ? years : 0;
}

/**
 * Reprice one closed signal's contract value and return both the modeled
 * contract return and the legacy stock-move return for comparison.
 *
 * Input row uses bcs_signals column names:
 *   contract_type, strike, expiration, premium (entry), price (underlying entry),
 *   vwap (alternate underlying entry snapshot), exit_price (underlying exit),
 *   timestamp (entry), closed_at (exit).
 *
 * @returns {{
 *   ok: boolean, flag: string|null,
 *   entryIV: number|null, entryUnderlying: number|null,
 *   entryUnderlyingSource: string|null, exitPremium: number|null,
 *   contractReturn: number|null, underlyingReturn: number|null,
 *   tEntry: number, tExit: number
 * }}
 */
/** Shares per US equity option contract. */
export const CONTRACT_MULTIPLIER = 100;

/**
 * Reprice an OPEN position against a live underlying quote.
 *
 * Same engine as repriceSignal, pointed at "now" instead of a recorded exit:
 * back the entry implied vol out of the stored premium, then reprice at the
 * live underlying and the remaining time to expiry. The result is a MODELED
 * contract value, not a fill — the constant-IV caveat in the module header
 * applies in full, and callers must fence it as modeled.
 *
 * The dollar move is split into the two forces a holder actually feels:
 *   decay — what the contract lost to time alone, holding the underlying flat
 *   move  — what the underlying's move added or removed on top of that
 * The two always sum to perContract, so the split is exact, not an estimate.
 *
 * @param {object} row    bcs_signals columns: contract_type, strike, premium,
 *                        price (underlying at entry), expiration, timestamp
 * @param {number} spot   live underlying price
 * @param {string|number|Date} [now]  valuation instant, defaults to Date.now()
 * @returns {{
 *   ok: boolean, flag: string|null, entryIV: number|null,
 *   entryUnderlying: number|null, entryUnderlyingSource: string|null,
 *   value: number|null, contractReturn: number|null, perContract: number|null,
 *   decay: number|null, move: number|null, tEntry: number, tNow: number
 * }}
 */
export function repriceLive(row, spot, now = Date.now(), { r = 0.045, q = 0, closeHourUTC = 20 } = {}) {
  const type = row.contract_type || 'Call';
  const K = Number(row.strike);
  const entryPremium = Number(row.premium);
  const recordedS0 = Number(row.price);
  const vwap = Number(row.vwap);
  const S1 = Number(spot);
  const tEntry = yearsToExpiry(row.timestamp, row.expiration, closeHourUTC);
  const tNow = yearsToExpiry(now, row.expiration, closeHourUTC);

  const out = {
    ok: false, flag: null, entryIV: null, value: null,
    contractReturn: null, perContract: null, decay: null, move: null, tEntry, tNow,
  };

  if (!(K > 0) || !(entryPremium > 0) || !(S1 > 0)
      || (!(recordedS0 > 0) && !(vwap > 0))) {
    out.flag = 'missing-inputs';
    return out;
  }
  if (Number.isNaN(tEntry) || Number.isNaN(tNow)) {
    out.flag = 'bad-expiration';
    return out;
  }

  const solved = solveEntryIV({ type, entryPremium, price: recordedS0, vwap, K, T: tEntry, r, q });
  const S0 = solved.spot;
  const entryIV = solved.iv;
  if (entryIV == null) {
    const entryIntrinsic = intrinsicValue({ type, S: S0, K });
    if (entryPremium <= entryIntrinsic + 1e-8) {
      // Some live alerts pair an option mark with a slightly later underlying
      // snapshot. That can put the stored premium below intrinsic value, which
      // makes entry IV mathematically unsolvable. The current intrinsic value is
      // still a hard, defensible floor for a long option. Return that lower bound
      // instead of hiding the position or inventing volatility.
      const value = intrinsicValue({ type, S: S1, K });
      out.ok = true;
      out.flag = 'intrinsic-lower-bound';
      out.value = value;
      out.contractReturn = (value - entryPremium) / entryPremium;
      out.perContract = (value - entryPremium) * CONTRACT_MULTIPLIER;
      return out;
    }
    // Inputs beyond the solver's volatility cap still have no defensible value.
    out.flag = 'iv-unsolvable';
    return out;
  }

  const value = blackScholesPrice({ type, S: S1, K, T: tNow, sigma: entryIV, r, q });
  // Counterfactual: same clock, underlying never moved. Isolates pure theta.
  const flat = blackScholesPrice({ type, S: S0, K, T: tNow, sigma: entryIV, r, q });

  out.ok = true;
  out.entryIV = entryIV;
  out.entryUnderlying = S0;
  out.entryUnderlyingSource = solved.source;
  out.value = value;
  out.contractReturn = (value - entryPremium) / entryPremium;
  out.perContract = (value - entryPremium) * CONTRACT_MULTIPLIER;
  out.decay = (flat - entryPremium) * CONTRACT_MULTIPLIER;
  out.move = (value - flat) * CONTRACT_MULTIPLIER;
  return out;
}

/**
 * Solve entry IV from the primary spot, with the signal VWAP as a narrow,
 * explicit alternate when the stored premium cannot be explained by that
 * primary spot. The alternate is still an underlying snapshot fed through the
 * same Black-Scholes solver; it is not a return or value fallback.
 */
function solveEntryIV({ type, entryPremium, price, vwap, K, T, r, q }) {
  const candidates = [
    { spot: Number(price), source: 'price' },
    { spot: Number(vwap), source: 'vwap' },
  ].filter((candidate, index, all) =>
    candidate.spot > 0 && all.findIndex((other) => other.spot === candidate.spot) === index);

  for (const candidate of candidates) {
    const iv = impliedVol({ type, price: entryPremium, S: candidate.spot, K, T, r, q });
    if (iv != null) return { iv, spot: candidate.spot, source: candidate.source };
  }

  return { iv: null, spot: candidates[0]?.spot || null, source: null };
}

export function repriceSignal(row, { r = 0.045, q = 0, closeHourUTC = 20 } = {}) {
  const type = row.contract_type || 'Call';
  const call = /call/i.test(String(type));
  const K = Number(row.strike);
  const entryPremium = Number(row.premium);
  const recordedS0 = Number(row.price);
  const vwap = Number(row.vwap);
  const S1 = Number(row.exit_price ?? row.tp2_price ?? row.tp1_price);
  const tEntry = yearsToExpiry(row.timestamp, row.expiration, closeHourUTC);
  const tExit = yearsToExpiry(row.closed_at || row.tp2_at || row.tp1_at || row.timestamp, row.expiration, closeHourUTC);

  const out = {
    ok: false, flag: null, entryIV: null, exitPremium: null,
    contractReturn: null, underlyingReturn: null, tEntry, tExit,
  };

  // Legacy stock-move return is always computable when both underlying prices exist.
  if (recordedS0 > 0 && S1 > 0) {
    out.underlyingReturn = call ? (S1 - recordedS0) / recordedS0 : (recordedS0 - S1) / recordedS0;
  }

  if (!(K > 0) || !(entryPremium > 0) || !(S1 > 0)
      || (!(recordedS0 > 0) && !(vwap > 0))) {
    out.flag = 'missing-inputs';
    return out;
  }
  if (Number.isNaN(tEntry)) {
    out.flag = 'bad-expiration';
    return out;
  }

  const solved = solveEntryIV({ type, entryPremium, price: recordedS0, vwap, K, T: tEntry, r, q });
  const S0 = solved.spot;
  const entryIV = solved.iv;
  if (entryIV == null) {
    // Premium below intrinsic, or beyond the vol cap: the stored contract data
    // is inconsistent. Flag it; do not invent a number.
    out.flag = entryPremium <= intrinsicValue({ type, S: S0, K }) + 1e-8
      ? 'premium-below-intrinsic'
      : 'iv-unsolvable';
    return out;
  }

  const exitPremium = blackScholesPrice({ type, S: S1, K, T: tExit, sigma: entryIV, r, q });
  out.ok = true;
  out.entryIV = entryIV;
  out.entryUnderlying = S0;
  out.entryUnderlyingSource = solved.source;
  out.exitPremium = exitPremium;
  out.contractReturn = (exitPremium - entryPremium) / entryPremium;
  return out;
}

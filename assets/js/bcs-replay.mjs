// Blue Chip Signals — shared risk-replay engine.
//
// Pure functions only: no DOM, no fetch, no globals. Runs unchanged in the
// browser (ES module) and in Node (`node scripts/test-replay.mjs`).
//
// This ports the chronological, contract-aware replay from the workbook
// "BCS Track Record Master v3 - Risk Simulator.xlsx". The reference numbers
// asserted in scripts/test-replay.mjs are the source of truth: change the
// math here only if those numbers still reproduce exactly.
//
import { CONTRACT_MULTIPLIER, repriceSignal } from './bcs-options-pricing.mjs';

export { CONTRACT_MULTIPLIER };

// IMPORTANT — three return surfaces live on this site, do not merge them:
//   1. track-record.html headline stats: a historical delta-estimate of
//      contract P&L from underlying price moves (bcs_signals_marketing_stats).
//   2. THIS engine: a modeled-outcome replay that buckets each trade and
//      applies a stated return range. It is "modeled outcome", never a
//      measured fill. Keep the two separate.
//   3. aggregateModeledContractEdge(): an average of reconstructed contract
//      returns. Normal rows use Black-Scholes. Delayed-entry outliers use an
//      explicit intrinsic basis. It excludes rows the model cannot price; it
//      never falls back to a stock move, bucket midpoint, or unlabeled proxy.

export const DEFAULT_ASSUMPTIONS = Object.freeze({
  startingAccount: 10000,
  baseRisk: 0.10,
  maxTotalExposure: 0.50,
  maxDirectionalExposure: 0.40,
  maxContractsPerTrade: 50,
  // Bucket ranges — the FULL-TRADE outcome for a trade that ends in this bucket.
  // A TP1-bucket trade reached TP1 and then closed wherever it actually closed,
  // which is frequently below entry. Used by exitMode 'actual'.
  tp1: [0.18, 0.32],
  tp2: [0.35, 0.60],
  tp3: [0.45, 0.85],
  hardLoss: [-0.40, -0.20],
  forcedClose: [-0.10, 0.15],
  // Target ranges — what the contract is worth AT the moment the target is
  // stamped, i.e. what selling there would bank. A different quantity from the
  // bucket ranges above: a TP1 trade is up ~27% at the stamp and closes ~-19%.
  // Used only by the hypothetical exit modes (tp1/tp2/scaled), which model
  // selling at the target rather than riding to the actual exit. Defaulted to
  // the bucket values so the frozen workbook path is unchanged.
  targetTp1: [0.18, 0.32],
  targetTp2: [0.35, 0.60],
  targetTp3: [0.45, 0.85],
  stressHardLoss: [-0.50, -0.25],
  oneContractAccounts: [10000, 100000],
  // Exit model — which profit-taking rule each accepted trade is replayed under.
  //   'actual' (default): bucket the trade by what the Algo actually did. This is
  //            the locked, workbook-reference behavior — never change its math.
  //   'tp1'  : exit the full position at the first target. Every trade that
  //            reached TP1+ returns the TP1 range; trades that never reached TP1
  //            keep their actual loss bucket.
  //   'tp2'  : hold the full position for the second target (strict). Trades that
  //            reached TP2+ return the TP2 range; trades that only reached TP1
  //            then reversed give the gain back (forced-close range); losers keep
  //            their actual loss bucket.
  //   'scaled': sell 50% at TP1, 25% at TP2, 25% at TP3 (strict on the runner).
  //            Portions held for a target the trade never reached revert to the
  //            forced-close range; losers keep their actual loss bucket.
  // Every non-'actual' mode is a hypothetical illustration, not a measured fill.
  exitMode: 'actual',
  // When true, modeled returns are reduced for holds where theta erosion is
  // material (overnight/forced/EOD closes, low-DTE multi-hour holds). Off by
  // default so the locked workbook reference path stays frozen.
  timeDecay: false,
  // When true, reprices each trade via the contract model: normal rows use
  // Black-Scholes (constant entry IV), while delayed-entry outliers use the
  // explicit intrinsic basis. Falls back to bucket midpoints + timeDecay drag
  // when inputs are incomplete.
  contractPricing: false,
});

/**
 * Measured replacement for the estimated ranges in DEFAULT_ASSUMPTIONS.
 *
 * Every range below is the p25–p75 of a Black-Scholes reprice of real closed
 * `bcs_signals` rows (875 closed, measured 2026-08-07), not an estimate:
 *   - bucket ranges: repriced at the actual exit, grouped by outcome bucket
 *   - target ranges: repriced at the exact tp1_at / tp2_at / TP3 stamp
 *
 * The two differ sharply and must not be collapsed. TP1 is worth ~+27% at the
 * stamp and ~-19% by the actual exit; Forced Close was estimated at roughly
 * breakeven and actually averages -27%.
 *
 * The replay built on these is still a MODELED outcome, never a measured fill —
 * measured inputs do not make the portfolio result a record of real trades.
 * DEFAULT_ASSUMPTIONS stays frozen as the workbook reference; opt in explicitly.
 */
export const MEASURED_ASSUMPTIONS = Object.freeze({
  ...DEFAULT_ASSUMPTIONS,
  tp1: [-0.36, 0.02],
  tp2: [-0.16, 0.37],
  tp3: [0.85, 1.83],
  hardLoss: [-0.53, -0.26],
  forcedClose: [-0.43, -0.15],
  targetTp1: [0.20, 0.41],
  targetTp2: [0.39, 0.85],
  targetTp3: [0.85, 1.83],
  stressHardLoss: [-0.67, -0.33],
});

/**
 * Scope a normalized replay dataset to one ticker without changing its order.
 * `ALL` preserves the full array so both replay surfaces share one selection
 * rule and cannot report different modeled totals for the same ticker.
 */
export function filterReplayTradesByTicker(trades, ticker = 'ALL') {
  if (!Array.isArray(trades)) return [];
  const selected = String(ticker || 'ALL').trim().toUpperCase();
  if (!selected || selected === 'ALL') return trades;
  return trades.filter((trade) => String(trade?.ticker || '').trim().toUpperCase() === selected);
}

const BUCKET_RANGE_KEY = {
  TP1: 'tp1',
  TP2: 'tp2',
  TP3: 'tp3',
  'Hard Loss': 'hardLoss',
  'Forced Close': 'forcedClose',
};

const midpoint = ([low, high]) => (low + high) / 2;

const MS_PER_HOUR = 3600 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
// BCS trades short-dated contracts. BS repricing on LEAPs (long DTE) pins IV to
// the solver floor and produces fantasy returns — skip BS above this DTE.
const BS_MAX_DTE_DAYS = 30;
const BS_IV_FLOOR = 0.001;

function expiryEpoch(expiration, closeHourUTC = 20) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(expiration || '').trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), closeHourUTC, 0, 0);
}

function holdMs(trade) {
  return Math.max(0, toEpoch(trade.closed_at) - toEpoch(trade.entry_at));
}

function dteAtEntryMs(trade) {
  const exp = expiryEpoch(trade.expiration);
  if (exp == null) return null;
  return Math.max(0, exp - toEpoch(trade.entry_at));
}

function crossesCalendarDay(entryAt, closedAt) {
  const e = new Date(toEpoch(entryAt));
  const c = new Date(toEpoch(closedAt));
  return e.getUTCFullYear() !== c.getUTCFullYear()
    || e.getUTCMonth() !== c.getUTCMonth()
    || e.getUTCDate() !== c.getUTCDate();
}

/**
 * True when theta erosion should adjust the bucket midpoint (forced/EOD closes,
 * overnight holds, low-DTE multi-hour holds). Same-day TP winners with short
 * holds keep the raw midpoint.
 */
export function decayApplies(trade, bucket) {
  const hold = holdMs(trade);
  const dte = dteAtEntryMs(trade);
  const level = reachedLevel(trade, bucket);

  // Target-hit buckets already price a profitable exit; only erode when the hold
  // crossed sessions without reaching TP3 (runner gave back time value).
  if (level >= 1 && bucket !== 'Forced Close') {
    if (level < 3 && crossesCalendarDay(trade.entry_at, trade.closed_at)) return true;
    return false;
  }

  if (bucket === 'Forced Close') return true;

  if (bucket === 'Hard Loss') {
    if (crossesCalendarDay(trade.entry_at, trade.closed_at)) return true;
    if (dte != null && dte < 2 * MS_PER_DAY && hold > 2 * MS_PER_HOUR) return true;
  }

  return false;
}

/**
 * Theta drag as return-points subtracted from the bucket midpoint.
 *
 * Uses lifeConsumed = holdHours / dteHours (capped) times an extrinsic share
 * that depends on exit type. Subtractive, not multiplicative — a +25% TP1
 * midpoint minus 3–6% drag stays a winner; the old multiplicative model
 * could crush the same trade below breakeven.
 *
 * @returns {number} drag in return decimal (e.g. 0.04 = 4 percentage points)
 */
export function thetaDragReturn(trade, bucket) {
  const holdHours = holdMs(trade) / MS_PER_HOUR;
  const dteHours = (dteAtEntryMs(trade) ?? 5 * MS_PER_DAY) / MS_PER_HOUR;

  const lifeConsumed = Math.min(0.45, holdHours / Math.max(dteHours, 0.5));

  const extrinsicShare = bucket === 'Forced Close' ? 0.55
    : bucket === 'Hard Loss' ? 0.30
    : 0.20;

  const sessionDrag = crossesCalendarDay(trade.entry_at, trade.closed_at) ? 0.025 : 0;

  return Math.min(0.10, lifeConsumed * extrinsicShare * 0.22 + sessionDrag);
}

/** @deprecated Use thetaDragReturn; kept for tests comparing relative DTE severity. */
export function timeDecayMultiplier(trade, bucket) {
  const drag = thetaDragReturn(trade, bucket);
  return Math.max(0.5, 1 - drag * 2);
}

/**
 * Apply time-decay adjustment to a bucket midpoint return. Pure and testable;
 * no-op when assumptions.timeDecay is false.
 */
export function adjustModeledReturn(trade, bucket, modeledReturn, assumptions) {
  if (!assumptions?.timeDecay) return modeledReturn;
  if (!decayApplies(trade, bucket)) return modeledReturn;
  const drag = thetaDragReturn(trade, bucket);
  if (modeledReturn >= 0) return modeledReturn - drag;
  return modeledReturn - drag * 0.35;
}

/** True when BS repricing is appropriate for this contract (short DTE, full inputs). */
export function bsEligible(trade) {
  const hasEntrySpot = Number(trade.price) > 0 || Number(trade.vwap) > 0;
  if (!(Number(trade.strike) > 0) || !hasEntrySpot || !(Number(trade.premium) > 0)) {
    return false;
  }
  if (!trade.expiration || !trade.entry_at || !trade.closed_at) return false;
  if (toEpoch(trade.closed_at) < toEpoch(trade.entry_at)) return false;
  const dte = dteAtEntryMs(trade);
  return dte != null && dte <= BS_MAX_DTE_DAYS * MS_PER_DAY;
}

/**
 * Pick a chronologically valid exit instant. Live rows sometimes store closed_at
 * before entry (year typo); prefer tp2/tp1 at or after entry, else pin to entry.
 */
function resolveClosedAt(r, entryAt) {
  const entryEpoch = toEpoch(entryAt);
  if (entryEpoch <= 0) return null;

  if (r.closed_at && toEpoch(r.closed_at) >= entryEpoch) return r.closed_at;

  const afterEntry = [r.tp2_at, r.tp1_at].filter((t) => t && toEpoch(t) >= entryEpoch);
  if (afterEntry.length) {
    return afterEntry.sort((a, b) => toEpoch(b) - toEpoch(a))[0];
  }

  return entryAt;
}

function repriceAt(trade, exitPrice, closedAt) {
  if (!bsEligible(trade) || !(Number(exitPrice) > 0) || !closedAt) {
    return null;
  }
  const res = repriceSignal({
    contract_type: trade.contract_type,
    strike: trade.strike,
    expiration: trade.expiration,
    premium: trade.premium,
    price: trade.price,
    vwap: trade.vwap,
    exit_price: exitPrice,
    timestamp: trade.entry_at,
    closed_at: closedAt,
  });
  // Same sanity guard the 'actual' path applies: a solved entry IV pinned to the
  // floor means the BS fit is degenerate, so the hypothetical modes must fall
  // back to the bucket midpoint too. Without this, a contract excluded from BS
  // under 'actual' kept a fantasy number under tp1/tp2/scaled.
  return validateBsResult(res);
}

function validateBsResult(bs) {
  if (!bs.ok || bs.contractReturn == null || !Number.isFinite(bs.contractReturn)) return null;
  if (bs.entryIV != null && bs.entryIV <= BS_IV_FLOOR) return null;
  return bs.contractReturn;
}

/** Try Black-Scholes contract return from replay trade shape (actual exit). */
export function contractReturnFromTrade(trade) {
  /* Actual recorded premiums take precedence over the BS model.
     When the engine recorded the real exit premium, use it directly
     instead of modeling. This is additive: rows without premium data
     fall through to the existing BS logic unchanged. */
  const entryPremium = Number(trade.premium);
  const exitPremium = trade.exit_premium != null ? Number(trade.exit_premium) : null;
  const realExitReturn = realPremiumReturn(trade, exitPremium, trade.exit_premium_source);
  if (realExitReturn != null) {
    return {
      ok: true,
      flag: 'actual-premiums',
      entryIV: null,
      entryUnderlying: null,
      entryUnderlyingSource: null,
      entryBasis: entryPremium,
      entryBasisSource: 'recorded-premium',
      exitPremium: exitPremium,
      exitBasis: exitPremium,
      exitBasisSource: 'recorded-exit-premium',
      contractReturn: realExitReturn,
      underlyingReturn: null,
      tEntry: null,
      tExit: null,
    };
  }
  if (!bsEligible(trade)) return { ok: false, flag: 'dte-out-of-range' };
  return repriceSignal({
    contract_type: trade.contract_type,
    strike: trade.strike,
    expiration: trade.expiration,
    premium: trade.premium,
    price: trade.price,
    vwap: trade.vwap,
    exit_price: trade.exit_price,
    tp2_price: trade.tp2_price,
    tp1_price: trade.tp1_price,
    timestamp: trade.entry_at,
    closed_at: trade.closed_at,
    tp2_at: trade.tp2_at || null,
    tp1_at: trade.tp1_at || null,
  });
}

/** Entry cost in contract dollars for the active contract model. */
export function contractCostFromTrade(trade) {
  const rawCost = Number(trade?.premium) * CONTRACT_MULTIPLIER;
  const result = contractReturnFromTrade(trade);
  return result?.ok && Number.isFinite(result.entryBasis) && result.entryBasis > 0
    ? result.entryBasis * CONTRACT_MULTIPLIER
    : rawCost;
}

/** True when a BS result is safe to publish as a modeled contract return. */
export function isUsableModeledContractResult(result) {
  return result?.ok === true
    && Number.isFinite(result.contractReturn)
    && (result.entryIV == null || result.entryIV > BS_IV_FLOOR);
}

/**
 * Keep portfolio replays on the same priceable contract rows as the public
 * modeled-edge stat. Rows without a defensible contract reprice stay visible
 * in the Track Record, but do not enter modeled sizing or equity.
 */
export function filterUsableModeledTrades(trades) {
  if (!Array.isArray(trades)) return [];
  return trades.filter((trade) => isUsableModeledContractResult(contractReturnFromTrade(trade)));
}

/**
 * Average only finite modeled contract returns. This deliberately
 * does not call resolveModeledReturn(), because its bucket midpoint fallback is
 * useful for portfolio replay but is not a contract-return observation.
 *
 * @param {Array} trades normalized replay trades
 * @returns {{edge: number|null, modeledCount: number, excludedCount: number,
 *   totalCount: number, denominator: number, exclusions: Array}}
 */
export function aggregateModeledContractEdge(trades) {
  const input = Array.isArray(trades) ? trades : [];
  const exclusions = [];
  let modeledCount = 0;
  let sum = 0;

  for (const trade of input) {
    const result = contractReturnFromTrade(trade);
    const usable = isUsableModeledContractResult(result);
    if (usable) {
      modeledCount += 1;
      sum += result.contractReturn;
      continue;
    }
    exclusions.push({
      ticker: trade?.ticker || null,
      entry_at: trade?.entry_at || null,
      flag: result.flag || (result.entryIV != null && result.entryIV <= BS_IV_FLOOR
        ? 'iv-floor' : 'unavailable'),
    });
  }

  return {
    edge: modeledCount > 0 ? sum / modeledCount : null,
    modeledCount,
    excludedCount: exclusions.length,
    totalCount: input.length,
    denominator: modeledCount,
    exclusions,
  };
}

/* Real recorded premium legs. Same definition as the P&L path: entry at or
   after Nov 30, 2026 11:05 AM ET, real entry premium from a live quote
   midpoint or last price, and the leg premium recorded the same way.
   Modeled legs (bs_model) never count as real. */
const REAL_PREMIUM_START = Date.parse('2026-11-30T16:05:00Z');
const REAL_PREMIUM_SOURCES = new Set(['midpoint', 'lastPrice']);
const REAL_PREMIUM_ORIGINS = new Set(['moomoo_live', 'moomoo_store']);
export function realPremiumReturn(trade, legPremium, legSource) {
  const entry = Number(trade?.entry_premium_real);
  const leg = Number(legPremium);
  if (!(entry > 0) || !(leg > 0)) return null;
  if (toEpoch(trade.entry_at) < REAL_PREMIUM_START) return null;
  if (!REAL_PREMIUM_SOURCES.has(trade.entry_premium_source)) return null;
  if (!REAL_PREMIUM_ORIGINS.has(trade.entry_premium_origin)) return null;
  if (!REAL_PREMIUM_SOURCES.has(legSource)) return null;
  return (leg - entry) / entry;
}

/**
 * BS return for hypothetical exit modes (tp1 / tp2 / scaled). Losers reprice at
 * the actual exit. Winners reprice at the target underlying + timestamp for
 * each leg; scaled blends legs by the workbook weights (50 / 25 / 25).
 */
export function hypotheticalBsReturn(trade, bucket, assumptions) {
  const mode = assumptions?.exitMode;
  if (!mode || mode === 'actual') return null;

  const level = reachedLevel(trade, bucket);
  const actual = () => realPremiumReturn(trade, trade.exit_premium, trade.exit_premium_source)
    ?? repriceAt(trade, trade.exit_price, trade.closed_at);
  const atTp1 = () => realPremiumReturn(trade, trade.tp1_premium, trade.tp1_premium_source)
    ?? repriceAt(trade, trade.tp1_price, trade.tp1_at);
  const atTp2 = () => realPremiumReturn(trade, trade.tp2_premium, trade.tp2_premium_source)
    ?? repriceAt(trade, trade.tp2_price, trade.tp2_at);
  const atFinal = () => realPremiumReturn(trade, trade.tp3_premium, trade.tp3_premium_source)
    ?? actual();

  if (level === 0) return actual();

  if (mode === 'tp1') return atTp1();

  if (mode === 'tp2') return level >= 2 ? atTp2() : actual();

  if (mode === 'scaled') {
    const r1 = atTp1();
    if (r1 == null) return null;
    if (level >= 3) {
      const r2 = atTp2();
      const r3 = atFinal();
      if (r2 == null || r3 == null) return null;
      return 0.50 * r1 + 0.25 * r2 + 0.25 * r3;
    }
    if (level === 2) {
      const r2 = atTp2();
      const ra = actual();
      if (r2 == null || ra == null) return null;
      return 0.50 * r1 + 0.25 * r2 + 0.25 * ra;
    }
    const ra = actual();
    if (ra == null) return null;
    return 0.50 * r1 + 0.50 * ra;
  }

  return null;
}

/**
 * Best available modeled return: contract reprice when contractPricing + inputs
 * allow, else bucket midpoint with optional theta-drag fallback.
 * @returns {{ return: number, source: 'bs'|'intrinsic'|'bucket'|'bucket+drag' }}
 */
export function resolveModeledReturn(trade, bucket, assumptions) {
  if (assumptions?.contractPricing) {
    const mode = assumptions?.exitMode || 'actual';
    let bsRet = null;
    let modelSource = 'bs';
    if (mode === 'actual') {
      const contractResult = contractReturnFromTrade(trade);
      bsRet = validateBsResult(contractResult);
      if (contractResult.flag === 'intrinsic-basis') modelSource = 'intrinsic';
    } else if (bsEligible(trade)) {
      bsRet = hypotheticalBsReturn(trade, bucket, assumptions);
    }
    if (bsRet != null && Number.isFinite(bsRet)) {
      return { return: bsRet, source: modelSource };
    }
  }
  const bucketRet = modeledReturnFor(trade, bucket, assumptions);
  const adjusted = adjustModeledReturn(trade, bucket, bucketRet, assumptions);
  const dragged = assumptions?.timeDecay && decayApplies(trade, bucket) && adjusted !== bucketRet;
  return { return: adjusted, source: dragged ? 'bucket+drag' : 'bucket' };
}

// Accepts Date, epoch ms, ISO strings, or "YYYY-MM-DD HH:MM:SS" (Supabase and
// the workbook both appear). Only relative ordering matters to the replay.
function toEpoch(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  let s = String(value).trim().replace(' ', 'T');
  s = s.replace(/([+-]\d{2})$/, '$1:00');
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** 'Call' (any casing) → Bullish, everything else → Bearish. */
function deriveDirection(contractType) {
  return /call/i.test(String(contractType || '')) ? 'Bullish' : 'Bearish';
}

/**
 * Outcome bucket by strict priority (matches the workbook):
 * TP3/Final Target reason → TP3; else tp2_hit → TP2; else tp1_hit → TP1;
 * else Initial Stop / Continuation reason → Hard Loss; else → Forced Close.
 */
export function deriveBucket(trade) {
  const reason = String(trade.exit_reason || '');
  if (reason.includes('TP3') || reason.includes('Final Target')) return 'TP3';
  if (trade.tp2_hit) return 'TP2';
  if (trade.tp1_hit) return 'TP1';
  if (reason.includes('Initial Stop') || reason.includes('Continuation')) return 'Hard Loss';
  return 'Forced Close';
}

/**
 * Highest take-profit target a trade actually reached: 3 = TP3, 2 = TP2,
 * 1 = TP1, 0 = never reached a target (a loser). deriveBucket already routes
 * every tp1_hit/tp2_hit trade into a TP bucket, so level 0 is exactly the
 * Hard Loss / Forced Close set.
 */
function reachedLevel(trade, bucket) {
  if (bucket === 'TP3') return 3;
  if (bucket === 'TP2' || trade.tp2_hit) return 2;
  if (bucket === 'TP1' || trade.tp1_hit) return 1;
  return 0;
}

/**
 * Modeled return for one trade under the active exit model. 'actual' returns the
 * bucket midpoint exactly as the workbook does (the locked reference path).
 * Every other mode re-prices winners against the chosen profit-taking rule and
 * is a hypothetical illustration, not a measured fill. Losers (level 0) always
 * keep their actual loss bucket — the engine never invents losing trades.
 */
function modeledReturnFor(trade, bucket, a) {
  const mode = a.exitMode || 'actual';
  if (mode === 'actual') return midpoint(a[BUCKET_RANGE_KEY[bucket]]);

  const level = reachedLevel(trade, bucket);
  if (level === 0) return midpoint(a[BUCKET_RANGE_KEY[bucket]]);

  // Hypothetical modes sell AT the target, so they price off the target ranges,
  // not the full-trade bucket ranges. Fall back to the bucket values for callers
  // passing a pre-targetTp* assumptions object.
  const tp1 = midpoint(a.targetTp1 || a.tp1);
  const tp2 = midpoint(a.targetTp2 || a.tp2);
  const tp3 = midpoint(a.targetTp3 || a.tp3);
  const fc = midpoint(a.forcedClose); // gain given back when a held runner reverses

  if (mode === 'tp1') return tp1; // full exit at the first target, every winner
  if (mode === 'tp2') return level >= 2 ? tp2 : fc; // hold for TP2 or give it back
  if (mode === 'scaled') {
    if (level >= 3) return 0.50 * tp1 + 0.25 * tp2 + 0.25 * tp3;
    if (level === 2) return 0.50 * tp1 + 0.25 * tp2 + 0.25 * fc; // last 25% never ran
    return 0.50 * tp1 + 0.50 * fc; // only TP1 hit; the held 50% reversed
  }
  return midpoint(a[BUCKET_RANGE_KEY[bucket]]);
}

/**
 * Map raw bcs_signals rows into the replay data-contract shape and apply the
 * quality filter. Keeps every formula and column-name quirk out of the UI:
 * the page hands its already-fetched closed rows straight to this function.
 *
 *   stock        -> ticker
 *   timestamp    -> entry_at
 *   closed_at    -> closed_at (coalesce tp2_at, tp1_at, timestamp)
 *   tp1_at != null -> tp1_hit ; tp2_at != null -> tp2_hit
 *
 * Rows without a usable premium (null or <= 0) or without a usable entry/close
 * time are skipped — this is the same exclusion the workbook applied to the one
 * signal with inconsistent premium data.
 *
 * @param {Array} rows  raw bcs_signals rows (already status='Closed').
 * @returns {Array} trades in the runReplay data-contract shape.
 */
export function normalizeSignals(rows) {
  if (!Array.isArray(rows)) return [];
  const trades = [];
  for (const r of rows) {
    const premium = r.premium == null ? null : Number(r.premium);
    if (premium == null || !(premium > 0)) continue;
    const entryAt = r.timestamp || null;
    if (!entryAt) continue;
    const closedAt = resolveClosedAt(r, entryAt);
    if (!closedAt) continue;
    trades.push({
      id: r.id ?? null,
      entry_at: entryAt,
      closed_at: closedAt,
      ticker: r.stock,
      contract_type: r.contract_type || 'Call',
      premium,
      exit_reason: r.exit_reason || '',
      tp1_hit: r.tp1_at != null,
      tp2_hit: r.tp2_at != null,
      expiration: r.expiration || null,
      strike: r.strike != null ? Number(r.strike) : null,
      price: r.price != null ? Number(r.price) : null,
      vwap: r.vwap != null ? Number(r.vwap) : null,
      exit_price: r.exit_price != null ? Number(r.exit_price)
        : r.tp2_price != null ? Number(r.tp2_price)
          : r.tp1_price != null ? Number(r.tp1_price) : null,
      tp1_price: r.tp1_price != null ? Number(r.tp1_price) : null,
      tp2_price: r.tp2_price != null ? Number(r.tp2_price) : null,
      tp1_at: r.tp1_at || null,
      tp2_at: r.tp2_at || null,
      tp1_premium: r.tp1_premium != null ? Number(r.tp1_premium) : null,
      tp2_premium: r.tp2_premium != null ? Number(r.tp2_premium) : null,
      tp3_premium: r.tp3_premium != null ? Number(r.tp3_premium) : null,
      exit_premium: r.exit_premium != null ? Number(r.exit_premium) : null,
      entry_premium_real: r.entry_premium_real != null ? Number(r.entry_premium_real) : null,
      entry_premium_source: r.entry_premium_source || null,
      entry_premium_origin: r.entry_premium_origin || null,
      tp1_premium_source: r.tp1_premium_source || null,
      tp2_premium_source: r.tp2_premium_source || null,
      tp3_premium_source: r.tp3_premium_source || null,
      exit_premium_source: r.exit_premium_source || null,
    });
  }
  return trades;
}

/**
 * Chronological, contract-aware portfolio replay.
 *
 * @param {Array} trades  rows in the data-contract shape: entry_at, closed_at,
 *   ticker, contract_type ('Call'/'Put'), premium, exit_reason, tp1_hit, tp2_hit.
 * @param {object} assumptions  see DEFAULT_ASSUMPTIONS.
 * @returns {{rows, summary, equitySeries, stressSeries, oneContract}}
 */
export function runReplay(trades, assumptions = DEFAULT_ASSUMPTIONS) {
  const a = { ...DEFAULT_ASSUMPTIONS, ...assumptions };

  // Replay consumes rows sorted by entry_at ascending (stable tiebreak on close).
  const ordered = [...trades].sort((x, y) => {
    const byEntry = toEpoch(x.entry_at) - toEpoch(y.entry_at);
    return byEntry !== 0 ? byEntry : toEpoch(x.closed_at) - toEpoch(y.closed_at);
  });

  const positions = []; // accepted: {entry, close, deployed, direction, pnl, stressPnl}
  const rows = [];
  const buckets = { TP3: 0, TP2: 0, TP1: 0, 'Hard Loss': 0, 'Forced Close': 0 };
  const blockReasons = {};
  let accepted = 0;
  let blocked = 0;
  let full = 0;
  let partial = 0;
  let riskTakenSum = 0;

  for (const trade of ordered) {
    const entry = toEpoch(trade.entry_at);
    const close = toEpoch(trade.closed_at);
    const direction = deriveDirection(trade.contract_type);
    const bucket = deriveBucket(trade);
    buckets[bucket] += 1;

    const { return: modeledReturn, source: returnSource } = resolveModeledReturn(trade, bucket, a);
    const stressReturn = bucket === 'Hard Loss' ? midpoint(a.stressHardLoss) : modeledReturn;
    const contractCost = a.contractPricing
      ? contractCostFromTrade(trade)
      : Number(trade.premium) * CONTRACT_MULTIPLIER;

    // Realized basis: closed positions count at P&L, open positions sit at cost.
    let realizedPnl = 0;
    let openDeployed = 0;
    let sameDirDeployed = 0;
    for (const p of positions) {
      if (p.close <= entry) realizedPnl += p.pnl;
      if (p.entry < entry && p.close > entry) {
        openDeployed += p.deployed;
        if (p.direction === direction) sameDirDeployed += p.deployed;
      }
    }
    const equityBefore = a.startingAccount + realizedPnl;

    const totalHeadroom = a.maxTotalExposure * equityBefore - openDeployed;
    const dirHeadroom = a.maxDirectionalExposure * equityBefore - sameDirDeployed;
    const freeCash = equityBefore - openDeployed;
    const budget = Math.min(a.baseRisk * equityBefore, totalHeadroom, dirHeadroom, freeCash);
    const contractCap = (a.maxContractsPerTrade ?? Infinity);
    const contracts = contractCost > 0 ? Math.min(contractCap, Math.max(0, Math.floor(budget / contractCost))) : 0;

    const row = {
      id: trade.id ?? null,
      entry_at: trade.entry_at,
      closed_at: trade.closed_at,
      ticker: trade.ticker,
      contract_type: trade.contract_type,
      direction,
      bucket,
      modeledReturn,
      returnSource,
      stressReturn,
      contractCost,
      equityBefore,
      openDeployed,
      sameDirDeployed,
      budget,
      contracts,
      deployed: 0,
      pnl: 0,
      stressPnl: 0,
      riskTaken: 0,
      accepted: false,
      decision: 'Blocked',
      blockReason: null,
    };

    if (contracts === 0) {
      blocked += 1;
      let reason;
      if (totalHeadroom < contractCost) reason = 'Total Exposure Cap Hit';
      else if (dirHeadroom < contractCost) reason = `${direction} Exposure Cap Hit`;
      else if (freeCash < contractCost) reason = 'Cash Tied Up In Open Trades';
      else reason = 'Cannot Afford 1 Contract';
      row.blockReason = reason;
      blockReasons[reason] = (blockReasons[reason] || 0) + 1;
      rows.push(row);
      continue;
    }

    const deployed = contracts * contractCost;
    const pnl = deployed * modeledReturn;
    const stressPnl = deployed * stressReturn;
    const decision = (a.baseRisk * equityBefore - deployed) < contractCost ? 'Full' : 'Partial';

    accepted += 1;
    if (decision === 'Full') full += 1; else partial += 1;
    riskTakenSum += deployed / equityBefore;

    Object.assign(row, {
      deployed,
      pnl,
      stressPnl,
      riskTaken: deployed / equityBefore,
      accepted: true,
      decision,
    });
    positions.push({ entry, close, deployed, direction, pnl, stressPnl });
    rows.push(row);
  }

  // Simplified equity curves: cumulative P&L in entry order over accepted
  // trades, seeded at the starting account. Labeled "simplified" wherever
  // charted because it ignores intra-trade marking. The stress curve reuses the
  // realistic run's contract counts and deployed dollars, with stress returns.
  const equitySeries = [{ index: 0, entry_at: null, equity: a.startingAccount, peak: a.startingAccount, drawdown: 0 }];
  const stressSeries = [{ index: 0, entry_at: null, equity: a.startingAccount, peak: a.startingAccount, drawdown: 0 }];

  let equity = a.startingAccount;
  let peak = a.startingAccount;
  let lowest = a.startingAccount;
  let maxDrawdown = 0;
  let stressEquity = a.startingAccount;
  let stressPeak = a.startingAccount;
  let stressLowest = a.startingAccount;
  let stressMaxDrawdown = 0;

  let pointIndex = 0;
  for (const row of rows) {
    if (!row.accepted) continue;
    pointIndex += 1;

    equity += row.pnl;
    peak = Math.max(peak, equity);
    lowest = Math.min(lowest, equity);
    maxDrawdown = Math.min(maxDrawdown, equity / peak - 1);
    equitySeries.push({ index: pointIndex, entry_at: row.entry_at, equity, peak, drawdown: equity / peak - 1 });

    stressEquity += row.stressPnl;
    stressPeak = Math.max(stressPeak, stressEquity);
    stressLowest = Math.min(stressLowest, stressEquity);
    stressMaxDrawdown = Math.min(stressMaxDrawdown, stressEquity / stressPeak - 1);
    stressSeries.push({ index: pointIndex, entry_at: row.entry_at, equity: stressEquity, peak: stressPeak, drawdown: stressEquity / stressPeak - 1 });
  }

  let blockedExposureCaps = 0;
  let blockedAffordCash = 0;
  for (const [reason, count] of Object.entries(blockReasons)) {
    if (reason.includes('Exposure Cap')) blockedExposureCaps += count;
    else blockedAffordCash += count;
  }

  const oneContract = runOneContract(ordered, a);

  const summary = {
    startingEquity: a.startingAccount,
    endingEquity: equity,
    totalReturn: equity / a.startingAccount - 1,
    accepted,
    blocked,
    full,
    partial,
    blockReasons,
    blockedExposureCaps,
    blockedAffordCash,
    buckets,
    peakEquity: peak,
    lowestEquity: lowest,
    maxDrawdown,
    averageAcceptedRisk: accepted ? riskTakenSum / accepted : 0,
    stressEndingEquity: stressEquity,
    stressTotalReturn: stressEquity / a.startingAccount - 1,
    stressMaxDrawdown,
    stressLowestEquity: stressLowest,
  };

  return { rows, summary, equitySeries, stressSeries, oneContract };
}

// One contract on every alert, regardless of caps or affordability.
// P&L per trade = contractCost * modeledReturn (realistic model, never stress).
function runOneContract(orderedTrades, a) {
  const [account1, account2] = a.oneContractAccounts;
  let totalPnl = 0;
  let costSum = 0;
  let largestContractCost = 0;
  const series = [];

  orderedTrades.forEach((trade, i) => {
    const bucket = deriveBucket(trade);
    const { return: modeledReturn } = resolveModeledReturn(trade, bucket, a);
    const contractCost = a.contractPricing
      ? contractCostFromTrade(trade)
      : Number(trade.premium) * CONTRACT_MULTIPLIER;
    totalPnl += contractCost * modeledReturn;
    costSum += contractCost;
    largestContractCost = Math.max(largestContractCost, contractCost);
    series.push({ index: i + 1, entry_at: trade.entry_at, runningPnl: totalPnl });
  });

  const totalTrades = orderedTrades.length;
  return {
    totalTrades,
    totalPnl,
    averageContractCost: totalTrades ? costSum / totalTrades : 0,
    largestContractCost,
    accounts: [
      { starting: account1, ending: account1 + totalPnl, returnPct: account1 ? totalPnl / account1 : 0 },
      { starting: account2, ending: account2 + totalPnl, returnPct: account2 ? totalPnl / account2 : 0 },
    ],
    series,
  };
}

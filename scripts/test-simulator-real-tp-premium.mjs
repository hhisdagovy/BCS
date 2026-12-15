// Simulator real TP premium guard: recorded premium first, BS before that.
import { hypotheticalBsReturn, normalizeSignals, realPremiumReturn, filterUsableModeledTrades } from '../assets/js/bcs-replay.mjs';
import { resolvedSignals, publicTrades, replayPortfolio } from '../assets/js/public-replay.mjs';
let passed = 0, failed = 0;
const ok = (label, cond) => { if (cond) passed++; else { failed++; console.log('  FAIL ' + label); } };

const realRow = {
  stock: 'MSFT', contract_type: 'Put', strike: 440, expiration: '2026-12-18',
  premium: 8.475, price: 447, timestamp: '2026-12-14T15:20:30Z',
  closed_at: '2026-12-14T18:00:30Z', exit_reason: 'TP3 Final Target',
  tp1_at: '2026-12-14T16:30:30Z', tp1_price: 444, tp1_premium: 9.5, tp1_premium_source: 'midpoint',
  tp2_premium: 11.225, tp2_premium_source: 'midpoint',
  tp3_premium: 12.8, tp3_premium_source: 'midpoint',
  exit_premium: 12.8, exit_premium_source: 'midpoint',
  entry_premium_real: 8.475, entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live'
};
const [realTrade] = normalizeSignals([realRow]);
ok('normalize keeps premium sources', realTrade.tp1_premium_source === 'midpoint' && realTrade.entry_premium_origin === 'moomoo_live');
const tp1 = hypotheticalBsReturn(realTrade, 'TP3', { exitMode: 'tp1' });
ok('TP1 mode uses real premium exactly', Math.abs(tp1 - (9.5 - 8.475) / 8.475) < 1e-12);
const tp2 = hypotheticalBsReturn({ ...realTrade, tp2_hit: true }, 'TP3', { exitMode: 'tp2' });
ok('TP2 mode uses real premium exactly', Math.abs(tp2 - (11.225 - 8.475) / 8.475) < 1e-12);
const scaled = hypotheticalBsReturn({ ...realTrade, tp2_hit: true }, 'TP3', { exitMode: 'scaled' });
const wantScaled = 0.5 * (9.5 - 8.475) / 8.475 + 0.25 * (11.225 - 8.475) / 8.475 + 0.25 * (12.8 - 8.475) / 8.475;
ok('Scaled mode uses real legs exactly', Math.abs(scaled - wantScaled) < 1e-12);

ok('bs_model leg never counts as real', realPremiumReturn(realTrade, 9.5, 'bs_model') === null);
ok('missing source never counts as real', realPremiumReturn(realTrade, 9.5, null) === null);
const oldTrade = { ...realTrade, entry_at: '2026-11-01T15:20:30Z' };
ok('pre Nov 30 entry never counts as real', realPremiumReturn(oldTrade, 9.5, 'midpoint') === null);
const oldTp1 = hypotheticalBsReturn(oldTrade, 'TP3', { exitMode: 'tp1' });
ok('pre Nov 30 trade still prices through BS path', oldTp1 == null || Math.abs(oldTp1 - (9.5 - 8.475) / 8.475) > 1e-9);
// Homepage simulator and Track Record consume the same ledger through the
// same replay. Same account, same mode, same numbers, every mode.
const ledger = [realRow, { ...realRow, stock: 'AAPL', timestamp: '2026-06-12T14:05:14Z', closed_at: '2026-06-12T14:55:17Z', expiration: '2026-06-18', entry_premium_real: null, entry_premium_source: null, entry_premium_origin: null, tp1_premium_source: 'bs_model', exit_premium_source: 'bs_model' }];
const homeTrades = filterUsableModeledTrades(normalizeSignals(resolvedSignals(ledger)));
const trackTrades = filterUsableModeledTrades(publicTrades(ledger));
for (const mode of ['actual', 'tp1', 'tp2', 'scaled']) {
  const home = replayPortfolio(homeTrades, 10000, mode).summary;
  const track = replayPortfolio(trackTrades, 10000, mode).summary;
  ok('simulator and track record match in ' + mode + ' mode',
    home.endingEquity === track.endingEquity && home.accepted === track.accepted);
}
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

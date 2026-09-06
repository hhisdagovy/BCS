// Focused parity checks for the homepage equity curve and Track Record replay.
//
//   node scripts/test-equity-curve-parity.mjs

import { readFileSync } from 'node:fs';
import {
  aggregateModeledContractEdge,
  filterUsableModeledTrades,
  normalizeSignals,
  runReplay,
  MEASURED_ASSUMPTIONS,
} from '../assets/js/bcs-replay.mjs';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const indexApp = read('assets/js/pages/index-app.js');
const trackRecordApp = read('assets/js/pages/track-record-app.js');
const indexHtml = read('index.html');

let passed = 0;
let failed = 0;
function ok(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('\nEquity curve / Track Record parity\n');

ok('homepage requests the alternate VWAP entry basis',
  /\.select\([^\n]*\bvwap\b/.test(indexApp));
ok('homepage filters to priceable modeled contract rows',
  indexApp.includes('filterUsableModeledTrades(normalizeSignals(rows))'));
ok('homepage uses measured assumptions for the replay',
  indexApp.includes('...MEASURED_ASSUMPTIONS'));
ok('Track Record uses the shared priceable-row filter',
  trackRecordApp.includes('filterUsableModeledTrades(trades)'));
ok('homepage labels the replay as priceable resolved signals',
  indexApp.includes("actual: 'priced resolved signals'")
    && indexHtml.includes('priceable resolved signals'));
ok('receipt identifies the priced-signal denominator',
  indexHtml.includes('PRICED SIGNALS SIZED IN'));

const rawRows = [
  {
    stock: 'SPY', contract_type: 'Call', strike: 737, expiration: '2026-06-12',
    premium: 4.0, price: 738.64, vwap: 738.2, exit_price: 742.48,
    timestamp: '2026-06-12 14:05:14+00', closed_at: '2026-06-12 14:55:17+00',
    exit_reason: 'TP3 Final Target', tp1_at: '2026-06-12 14:30:00+00',
    tp2_at: '2026-06-12 14:45:00+00',
  },
  {
    stock: 'SPY', contract_type: 'Put', strike: 749, expiration: '2026-05-14',
    premium: 1.4, price: 747.3, vwap: null, exit_price: 748.63,
    timestamp: '2026-05-14 17:10:34+00', closed_at: '2026-05-14 19:10:33+00',
    exit_reason: 'Initial Stop Hit',
  },
  {
    stock: 'META', contract_type: 'Call', strike: 595, expiration: '2026-06-18',
    premium: 11.82, price: 591.73, vwap: 591.8, exit_price: null,
    timestamp: '2026-06-15 14:20:36+00', closed_at: '2026-06-15 15:30:41+00',
    exit_reason: 'Initial Stop Hit',
  },
];
const normalized = normalizeSignals(rawRows);
const edge = aggregateModeledContractEdge(normalized);
const priceable = filterUsableModeledTrades(normalized);
const assumptions = {
  ...MEASURED_ASSUMPTIONS,
  startingAccount: 10000,
  contractPricing: true,
  timeDecay: true,
};
const homepageReplay = runReplay(priceable, assumptions);
const trackRecordReplay = runReplay([...priceable].reverse(), assumptions);

ok('replay filter count matches the modeled-edge denominator',
  priceable.length === edge.denominator,
  `filter=${priceable.length} edge=${edge.denominator}`);
ok('unpriceable rows do not enter the equity replay',
  priceable.length < normalized.length);
ok('homepage and Track Record share actual-exit equity results',
  homepageReplay.summary.endingEquity === trackRecordReplay.summary.endingEquity
    && homepageReplay.summary.accepted === trackRecordReplay.summary.accepted,
  `homepage=${homepageReplay.summary.endingEquity} track=${trackRecordReplay.summary.endingEquity}`);
ok('chronological ordering does not depend on fetch order',
  homepageReplay.equitySeries.at(-1).equity === trackRecordReplay.equitySeries.at(-1).equity);

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);

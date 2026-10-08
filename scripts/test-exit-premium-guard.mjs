// Regression test: exit_price values that are actually option premiums must not
// produce fantasy BS returns (the +11809% track-record bug, 2026-10-06).
//   node scripts/test-exit-premium-guard.mjs
import { repriceSignal } from '../assets/js/bcs-options-pricing.mjs';
import { contractReturnFromTrade, isUsableModeledContractResult } from '../assets/js/bcs-replay.mjs';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the shipped homepage functions, including the audit exit display.
const homeSource = readFileSync(new URL('../assets/js/pages/index-app.js', import.meta.url), 'utf8');
const homeHelpers = runInNewContext(
  homeSource.slice(homeSource.indexOf('        function chooseExit(row)'),
    homeSource.indexOf('        /* Contract return uses')) + '\n({ chooseExit, stockPnl })'
);

const BAD_ROWS = [
  // stock, type, strike, premium, entry underlying, exit_price (actually a premium), expected true return
  { stock: 'AAPL', contract_type: 'Put', strike: 330, expiration: '2026-10-02', premium: 2.75,
    price: 328.62310791015625, exit_price: 2.45, timestamp: '2026-10-01T15:30:20+00:00',
    closed_at: '2026-10-01T17:45:05+00:00', exit_reason: 'Trailing Stop Hit',
    want: (2.45 - 2.75) / 2.75 },
  { stock: 'AMZN', contract_type: 'Put', strike: 250, expiration: '2026-10-02', premium: 3.58,
    price: 246.81, exit_price: 2.83, timestamp: '2026-10-01T15:30:00+00:00',
    closed_at: '2026-10-01T17:40:00+00:00', exit_reason: 'Initial Stop Hit',
    want: (2.83 - 3.58) / 3.58 },
  { stock: 'SPY', contract_type: 'Call', strike: 770, expiration: '2026-10-02', premium: 1.96,
    price: 771.35, exit_price: 1.77, timestamp: '2026-10-02T14:00:00+00:00',
    closed_at: '2026-10-02T15:00:00+00:00', exit_reason: 'Trailing Stop Hit',
    want: (1.77 - 1.96) / 1.96 },
  { stock: 'SPY', contract_type: 'Call', strike: 763, expiration: '2026-10-02', premium: 1.21,
    price: 764.07, exit_price: 1.50, timestamp: '2026-10-01T14:00:00+00:00',
    closed_at: '2026-10-01T19:50:00+00:00', exit_reason: '15:50 ET management cutoff',
    want: (1.50 - 1.21) / 1.21 },
];

const GOOD_ROW = { stock: 'SPY', contract_type: 'Call', strike: 737, expiration: '2026-06-12',
  premium: 4.0, price: 738.64, exit_price: 742.48, timestamp: '2026-06-12 14:05:14+00',
  closed_at: '2026-06-12 14:55:17+00', exit_reason: 'TP3 Final Target' };

let passed = 0, failed = 0;
function ok(label, cond, detail = '') {
  if (cond) { passed++; console.log(`  PASS  ${label}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? ` (${detail})` : ''}`); }
}

console.log('\nExit-premium guard\n');
for (const row of BAD_ROWS) {
  const res = repriceSignal(row);
  ok(`${row.stock} ${row.contract_type} ok`, res.ok === true, res.flag || '');
  ok(`${row.stock} flag is recorded-exit-premium`, res.flag === 'recorded-exit-premium', res.flag);
  const close = Math.abs(res.contractReturn - row.want) < 1e-9;
  ok(`${row.stock} true premium return ${(row.want * 100).toFixed(1)}%`, close,
    `got ${res.contractReturn}`);
  ok(`${row.stock} no fantasy return`, Math.abs(res.contractReturn) < 5,
    `got ${res.contractReturn}`);
  ok(`${row.stock} underlyingReturn not fabricated`, res.underlyingReturn == null);
  ok(`${row.stock} homepage underlying exit unavailable`, homeHelpers.chooseExit(row) === null);
  ok(`${row.stock} homepage stock move unavailable`, homeHelpers.stockPnl(row) === null);
  const viaTrade = contractReturnFromTrade({ ...row, entry_at: row.timestamp });
  ok(`${row.stock} usable via replay path`, isUsableModeledContractResult(viaTrade) === true);
}

const good = repriceSignal(GOOD_ROW);
ok('normal row still BS reprices', good.ok === true && good.flag !== 'recorded-exit-premium', good.flag);
ok('normal row keeps black-scholes exit basis', good.exitBasisSource === 'black-scholes', good.exitBasisSource);
ok('homepage keeps valid underlying exit', homeHelpers.chooseExit(GOOD_ROW) === GOOD_ROW.exit_price);
ok('homepage keeps valid call stock move', Math.abs(homeHelpers.stockPnl(GOOD_ROW)
  - (GOOD_ROW.exit_price - GOOD_ROW.price) / GOOD_ROW.price * 100) < 1e-9);
ok('homepage keeps put direction', homeHelpers.stockPnl({ ...GOOD_ROW, contract_type: 'Put' })
  === -homeHelpers.stockPnl(GOOD_ROW));
ok('homepage missing exit stays unavailable', homeHelpers.chooseExit({ ...GOOD_ROW, exit_price: null }) === null);
ok('homepage nonnumeric exit stays unavailable', homeHelpers.chooseExit({ ...GOOD_ROW, exit_price: 'invalid' }) === null);
ok('homepage zero entry stays unavailable', homeHelpers.stockPnl({ ...GOOD_ROW, price: 0 }) === null);

// Mirror-image guard: impossible upside exit spot is excluded, not fantasized.
const badUp = repriceSignal({ ...GOOD_ROW, exit_price: 738.64 * 2.5 });
ok('impossible upside exit excluded', badUp.ok === false && badUp.flag === 'bad-exit-spot',
  `${badUp.ok} ${badUp.flag}`);
ok('homepage impossible upside exit unavailable', homeHelpers.chooseExit({ ...GOOD_ROW,
  exit_price: GOOD_ROW.price * 2.5 }) === null);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

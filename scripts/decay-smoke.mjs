// Smoke: timeDecay on vs off for the 206-trade fixture.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runReplay, DEFAULT_ASSUMPTIONS, decayApplies, deriveBucket } from '../assets/js/bcs-replay.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const trades = JSON.parse(readFileSync(join(here, 'replay-fixture-206.json'), 'utf8'));

function replayKey(entryAt, ticker, contractType, contractCost) {
  return [entryAt, String(ticker || '').toUpperCase(),
    String(contractType || '').toLowerCase(),
    Math.round(Number(contractCost) || 0)].join('|');
}

const off = runReplay(trades, DEFAULT_ASSUMPTIONS);
const on = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, timeDecay: true });

const offByKey = new Map(off.rows.map((r) => [replayKey(r.entry_at, r.ticker, r.contract_type, r.contractCost), r]));
const onByKey = new Map(on.rows.map((r) => [replayKey(r.entry_at, r.ticker, r.contract_type, r.contractCost), r]));

const tradeByKey = new Map(trades.map((t) => [replayKey(t.entry_at, t.ticker, t.contract_type, t.premium * 100), t]));

const offGross = off.summary.endingEquity - off.summary.startingEquity;
const onGross = on.summary.endingEquity - on.summary.startingEquity;

let pnlDiffersCount = 0;
const decayByBucket = {};
let decayAppliesCount = 0;
let tp3SameDayNoDecay = 0;

for (const [key, onRow] of onByKey) {
  const offRow = offByKey.get(key);
  const trade = tradeByKey.get(key);
  if (!offRow || !trade) continue;

  const bucket = deriveBucket(trade);
  if (decayApplies(trade, bucket)) {
    decayAppliesCount += 1;
    decayByBucket[bucket] = (decayByBucket[bucket] || 0) + 1;
  }
  if (bucket === 'TP3' && !decayApplies(trade, 'TP3')) tp3SameDayNoDecay += 1;

  if (onRow.accepted && offRow.accepted && Math.abs(onRow.pnl - offRow.pnl) > 1e-6) {
    pnlDiffersCount += 1;
  }
}

console.log('Decay smoke — 206-trade fixture');
console.log(`  off gross: $${offGross.toFixed(2)}`);
console.log(`  on gross:  $${onGross.toFixed(2)} (delta ${(onGross - offGross).toFixed(2)})`);
console.log(`  decayApplies count: ${decayAppliesCount}`);
console.log(`  decay by bucket: ${JSON.stringify(decayByBucket)}`);
console.log(`  rows where on/off P&L differs (matched by replayKey): ${pnlDiffersCount}`);
console.log(`  direction: on < off when decay applies: ${onGross < offGross}`);
console.log(`  TP3 same-day no-decay candidates: ${tp3SameDayNoDecay}`);
// Subtractive decay should trim returns, not flip a winning book negative.
const stillPositive = onGross > 0;
process.exit(onGross < offGross && decayAppliesCount > 0 && stillPositive ? 0 : 1);

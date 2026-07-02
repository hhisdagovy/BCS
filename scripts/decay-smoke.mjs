// Smoke: timeDecay on vs off for the 206-trade fixture.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runReplay, DEFAULT_ASSUMPTIONS, decayApplies } from '../assets/js/bcs-replay.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const trades = JSON.parse(readFileSync(join(here, 'replay-fixture-206.json'), 'utf8'));

const off = runReplay(trades, DEFAULT_ASSUMPTIONS);
const on = runReplay(trades, { ...DEFAULT_ASSUMPTIONS, timeDecay: true });

const offGross = off.summary.endingEquity - off.summary.startingEquity;
const onGross = on.summary.endingEquity - on.summary.startingEquity;

let decayedRows = 0;
let tpSameDay = 0;
for (let i = 0; i < on.rows.length; i += 1) {
  if (Math.abs(on.rows[i].pnl - off.rows[i].pnl) > 1e-6) decayedRows += 1;
  if (on.rows[i].bucket === 'TP3' && !decayApplies(trades[i], 'TP3')) tpSameDay += 1;
}

console.log('Decay smoke — 206-trade fixture');
console.log(`  off gross: $${offGross.toFixed(2)}`);
console.log(`  on gross:  $${onGross.toFixed(2)} (delta ${(onGross - offGross).toFixed(2)})`);
console.log(`  rows with decay adjustment: ${decayedRows}`);
console.log(`  direction: on < off when decay applies to forced/multi-day rows: ${onGross < offGross}`);
console.log(`  TP3 same-day no-decay candidates in fixture: ${tpSameDay}`);
process.exit(onGross < offGross ? 0 : 1);
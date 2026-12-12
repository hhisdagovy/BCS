import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openingRecord, withCandles } from '../assets/js/pages/index-opening.mjs';

// Archive fixture + original Dec 9 entry card. Update prices differ from planned prices.
const { row, sessions } = JSON.parse(readFileSync(new URL(
    '../assets/animations/signal-journey/crm-tp3.json', import.meta.url)));
const entry = { ...row, play_entry: 178.72, play_stop: 180.32,
    play_tp1: 176.72, play_tp2: 175.12, play_tp3: 172.72 };
const model = openingRecord(entry);
const days = sessions.map(s => s.bars);
const replay = withCandles(model, days);
assert.deepEqual(replay.plan, [180.32, 178.72, 176.72, 175.12, 172.72]);
assert.deepEqual(replay.events.map(e => e.price.toFixed(2)), ['178.72', '177.16', '175.59', '172.67']);
assert.deepEqual(replay.events.map(e => e.time), ['10:30 AM', '12:10 PM', '2:20 PM', '9:50 AM']);
assert.deepEqual(replay.events.slice(1).map(e => e.multiple), ['+1.25R', '+2.25R', '+3.75R']);
assert(replay.stops.every((t, i) => i ? t > replay.stops[i - 1] : t === 0));
assert.equal(withCandles(model, [days[0], []]), null);
assert.equal(withCandles(model, [days[0], days[1].slice(0, 4)]), null);
const bars = replay.groups.flatMap(g => g.bars);
for (const event of replay.events) {
    assert(bars.slice(0, event.count).every(b => b[0] + 60000 <= event.ms));
    assert(bars.slice(event.count).every(b => b[0] + 60000 > event.ms));
}
const extra = [model.close, 1, 2, 1, 2];
const shuffled = withCandles(model, [days[0], [extra, ...days[1], days[1][0]].reverse()]);
assert.deepEqual(shuffled.groups, replay.groups);

// Synthetic permutations for validation only. No invented trades ship on the page.
for (const patch of [{ status: 'Open' }, { exit_reason: null }, { tp1_at: null },
    { expiration: '2026-12-08' }, { play_entry: 100 }, { play_tp2: null },
    { play_stop: null }, { tp2_price: 0 }, { tp2_at: row.timestamp }, { exit_price: null }]) {
    assert.equal(openingRecord({ ...entry, ...patch }), null);
}
const noHits = { ...entry, tp1_at: null, tp2_at: null, tp1_price: null, tp2_price: null };
assert.equal(openingRecord(noHits), null);
assert.equal(openingRecord({ ...noHits, exit_reason: 'Initial Stop Hit' }).events.length, 2);
assert.equal(openingRecord({ ...entry, exit_reason: 'Trailing Stop Hit' }).category.key, 'trailing');
for (const exit_reason of ['SPY End Of Day Close', 'Thursday Force Close', 'Friday Force Close', '15:50 ET management cutoff']) {
    const result = openingRecord({ ...noHits, exit_reason, play_entry: null, contract_type: 'Call',
        play_stop: 177, play_tp1: 179, play_tp2: 180, play_tp3: 181 });
    assert.equal(result.category.key, 'session');
    assert.equal(result.events.length, 2);
}
console.log('Homepage opening plans, event order, exits and candle boundaries passed.');

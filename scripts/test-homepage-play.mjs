import assert from 'node:assert/strict';
import { preparePlay, tradingDates } from '../assets/js/pages/index-play.mjs';

// Small, explicitly synthetic test inputs verify ordering, not trading results.
const row = {
    timestamp: '2026-09-25T19:58:20Z', closed_at: '2026-09-28T13:33:20Z',
    price: 100, tp1_at: '2026-09-28T13:31:20Z', tp1_price: 99,
    tp2_at: '2026-09-28T13:31:23Z', tp2_price: 99, exit_price: 98
};
const t = value => Date.parse(value);
const candle = (time, close = 100) => [t(time), 100, 102, 97, close, 1000];
const bars = [
    candle('2026-09-25T19:57:00Z'), // Before the signal; must never appear.
    candle('2026-09-25T19:59:00Z'),
    candle('2026-09-28T13:30:00Z', 99),
    candle('2026-09-28T13:31:00Z', 99),
    candle('2026-09-28T13:32:00Z', 98),
    candle('2026-09-28T13:33:00Z', 98), // Includes prices after close; excluded.
    [t('2026-09-28T13:32:00Z'), 100, NaN, 97, 98],
    candle('2026-09-28T13:32:00Z', 98) // Duplicate data cannot double a candle.
];
const play = preparePlay(row, bars.reverse());
assert.equal(play.bars.length, 4);
assert.ok(play.bars.every((bar, i) => bar.time >= play.entry && bar.time + 60000 <= play.close && (!i || bar.time > play.bars[i - 1].time)));
assert.deepEqual(tradingDates(play.entry, play.close), ['2026-09-25', '2026-09-28']);
for (const event of play.events) {
    assert.ok(Math.abs(play.timeAt(event.position) - event.time) < 1);
    assert.ok(play.timeAt(Math.max(0, event.position - 0.001)) < event.time, 'Target must not activate before its recorded hit');
}
assert.ok(play.events[0].position < play.events[1].position, 'Same-minute logged targets preserve their order');
assert.equal(play.events[2].position, 1);
assert.ok(play.position(t('2026-09-28T13:30:00Z')) < 0.5, 'Weekend is compressed instead of consuming the playback');
const flat = preparePlay({ ...row, price: 100, tp1_price: 100, tp2_price: 100, exit_price: 100 }, [candle('2026-09-28T13:31:00Z')]);
assert.equal(flat.bars.length, 1);
const empty = preparePlay(row, []);
assert.equal(empty.bars.length, 0);
assert.equal(empty.events[0].price, 99, 'Provider failure retains only recorded prices');
assert.throws(() => preparePlay({ ...row, tp2_at: '2026-09-25T19:50:00Z' }, bars));
for (const price of [null, undefined, '', ' ', 0, -1, Infinity]) assert.throws(() => preparePlay({ ...row, tp1_price: price }, bars), 'Missing price must never become a fake zero');
assert.throws(() => tradingDates(t('2026-09-01T14:00:00Z'), play.close));
assert.deepEqual(tradingDates(t('2026-11-02T04:30:00Z'), t('2026-11-02T15:00:00Z')), ['2026-11-02'], 'Eastern session dates survive the DST boundary');
assert.deepEqual(tradingDates(t('2026-09-04T14:00:00Z'), t('2026-09-08T15:00:00Z')), ['2026-09-04', '2026-09-08'], 'Labor Day does not request missing holiday candles');
assert.deepEqual(tradingDates(t('2026-04-02T14:00:00Z'), t('2026-04-06T15:00:00Z')), ['2026-04-02', '2026-04-06'], 'Good Friday is closed');
assert.deepEqual(tradingDates(t('2026-11-25T14:00:00Z'), t('2026-11-27T15:00:00Z')), ['2026-11-25', '2026-11-27'], 'Thanksgiving closes, half-day remains a session');
console.log('Homepage play data and milestone checks passed.');

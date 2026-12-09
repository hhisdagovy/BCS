import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scannerOpenPnl } from '../assets/js/bcs-options-pricing.mjs';

const fetchedAt = Date.parse('2026-12-09T16:10:00Z');
const enteredAt = Date.parse('2026-12-09T15:00:00Z');
const quote = { source: 'stored', bid: 2.75, ask: 3.25, last: 3.5, age_min: 2 };
const run = (overrides = {}) => scannerOpenPnl({entry: 2, enteredAt, fetchedAt, now: fetchedAt, quote, ...overrides});

test('a fresh exact-contract premium yields estimated dollars per contract', () => {
  assert.deepEqual(run(), {dollars: 100, mark: 3, markedAt: fetchedAt - 120_000, fresh: true});
});

test('a previously recorded mark stays visible but never stays fresh', () => {
  const result = run({now: fetchedAt + 9 * 60_000});
  assert.equal(result.dollars, 100);
  assert.equal(result.fresh, false);
});

test('no modeled, crossed, missing-age, pre-entry or invalid marks slip through', () => {
  for (const invalid of [
    null,
    {...quote, source: 'modeled'},
    {...quote, bid: 4, ask: 3},
    {...quote, age_min: null},
    {...quote, age_min: 90},
    {...quote, age_min: -1},
    {...quote, bid: null, ask: null, last: null},
  ]) assert.equal(run({quote: invalid}), null);
  assert.equal(run({entry: null}), null);
});

test('a missing or zero bid does not create a fake midpoint', () => {
  assert.equal(run({quote:{...quote,bid:0,mid:1.625}}).mark, 3.5);
});

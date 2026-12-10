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

test('open alerts use the verified opening premium on both REST and Supabase paths', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const js = readFileSync(new URL('../assets/js/backend-signals.js', import.meta.url), 'utf8');
  const compact = js.slice(js.indexOf('    function finiteAlertNumber'), js.indexOf('    /* ── Render (applies active filter'));
  const normalize = js.slice(js.indexOf('    function normalizeSupabaseRow'), js.indexOf('    /* ── Normalize flat'));
  const { compactAlertRow, normalizeSupabaseRow } = runInNewContext(
    compact + normalize + '\n({ compactAlertRow, normalizeSupabaseRow })',
    {
      Date: { now: () => fetchedAt },
      parseSignalDate: value => value == null ? undefined : new Date(value),
      signalIsClosed: s => s.status === 'Closed',
      stockUpper: value => value.toUpperCase(),
      window: {},
      getStatusMeta: s => ({ label: s.status }),
      _loadPricing: async () => ({ scannerOpenPnl, yearsToExpiry: () => 1 }),
      _storedQuoteFor: async () => quote,
      _liveQuoteCache: { 7: { fetchedAt } },
    }
  );

  const rest = {
    id: 7, stock: 'MSFT', status: 'TP2', timestamp: new Date(enteredAt).toISOString(),
    entry_premium_real: null, entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live',
    contract: { type: 'Put', strike: 480, expiration: '2026-12-11', premium: '2.00' },
  };
  const supabase = normalizeSupabaseRow({
    ...rest, premium: '2.00', strike: 480, expiration: '2026-12-11', contract_type: 'Put',
  });
  for (const signal of [rest, supabase]) {
    const row = compactAlertRow(signal);
    assert.equal(row.entryPremium, 2);
    assert.equal((await row.readOpenPnl()).dollars, 100);
  }
  assert.equal(compactAlertRow({...rest, entry_premium_real: 2.50}).entryPremium, 2.5);
  assert.equal(compactAlertRow({...rest, entry_premium_source: 'lastPrice', entry_premium_origin: 'moomoo_store'}).entryPremium, 2);
  for (const override of [
    { entry_premium_origin: null },
    { entry_premium_origin: 'yahoo' },
    { entry_premium_source: 'bs_model' },
    { entry_premium_source: null },
    { premium_modeled: true },
    { contract: { ...rest.contract, premium: '' } },
    { contract: { ...rest.contract, premium: 0 } },
  ]) {
    const row = compactAlertRow({...rest, ...override});
    assert.equal(row.entryPremium, null);
    assert.equal(row.readOpenPnl, null);
  }
  const closed = compactAlertRow({...rest, status: 'Closed', realized_pnl: -50});
  assert.equal(closed.entryPremium, null);
  assert.equal(closed.readOpenPnl, null);
  assert.equal(closed.pnl, -50);
});

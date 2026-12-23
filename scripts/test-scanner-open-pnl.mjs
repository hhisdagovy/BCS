import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

function loadCompact() {
  const js = readFileSync(new URL('../assets/js/backend-signals.js', import.meta.url), 'utf8');
  const compact = js.slice(js.indexOf('    function finiteAlertNumber'), js.indexOf('    /* ── Render (applies active filter'));
  const normalize = js.slice(js.indexOf('    function normalizeSupabaseRow'), js.indexOf('    /* ── Normalize flat'));
  return runInNewContext(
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
}

test('open alerts use the verified opening premium on both REST and Supabase paths', async () => {
  const { compactAlertRow, normalizeSupabaseRow } = loadCompact();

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
  // The detail may display a stored premium with its per-leg label, but
  // none of these may price the open P&L estimate: only a proven real
  // entry does that.
  for (const [override, entryPremium, entryPremiumKind] of [
    [{ entry_premium_origin: null }, 2, null],
    [{ entry_premium_origin: 'yahoo' }, 2, null],
    [{ entry_premium_source: 'bs_model' }, 2, 'modeled'],
    [{ entry_premium_source: null }, 2, null],
    [{ premium_modeled: true }, 2, 'real'],
    [{ contract: { ...rest.contract, premium: '' } }, null, null],
    [{ contract: { ...rest.contract, premium: 0 } }, 0, 'real'],
  ]) {
    const row = compactAlertRow({...rest, ...override});
    assert.equal(row.entryPremium, entryPremium);
    assert.equal(row.entryPremiumKind, entryPremiumKind);
    assert.equal(row.readOpenPnl, null);
  }
  const closed = compactAlertRow({...rest, status: 'Closed', realized_pnl: -50});
  assert.equal(closed.entryPremium, 2);
  assert.equal(closed.entryPremiumKind, 'real');
  assert.equal(closed.exitPremium, null);
  assert.equal(closed.readOpenPnl, null);
  assert.equal(closed.pnl, -50);
  assert.equal(closed.pnlEstimated, false);
  assert.equal(closed.pnlMissing, null);
});

test('closed detail falls back per leg when the real pair is nulled', () => {
  const { compactAlertRow, normalizeSupabaseRow } = loadCompact();
  // The December 23rd, 2026 CRM put: real entry premium 2.885, modeled
  // exit premium 2.595 with no live quote at the close, so the engine
  // nulled both _real fields and realized P&L. The detail used to read
  // "Not recorded" twice over premiums the row plainly holds.
  const crm = compactAlertRow(normalizeSupabaseRow({
    id: 11, stock: 'CRM', status: 'Closed', contract_type: 'Put',
    strike: 250, expiration: '2026-12-26', premium: 2.885,
    timestamp: '2026-12-23T14:30:00Z', closed_at: '2026-12-23T15:00:00Z',
    entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live',
    exit_premium: 2.595, exit_premium_source: 'bs_model',
    entry_premium_real: null, exit_premium_real: null,
    realized_pnl: null, premium_modeled: true,
  }));
  assert.equal(crm.entryPremium, 2.885);
  assert.equal(crm.entryPremiumKind, 'real');
  assert.equal(crm.exitPremium, 2.595);
  assert.equal(crm.exitPremiumKind, 'modeled');
  // The list derives the dollars from the two stored premiums and
  // marks them estimated, since the exit leg is modeled. It used to
  // print a bare dash here (December 23rd, 2026 screenshot).
  assert.equal(crm.pnl, -29);
  assert.equal(crm.pnlEstimated, true);
  assert.equal(crm.pnlMissing, null);

  const base = {
    id: 12, stock: 'CRM', status: 'Closed', timestamp: '2026-12-23T14:30:00Z',
    closed_at: '2026-12-23T15:00:00Z',
    contract: { type: 'Put', strike: 250, expiration: '2026-12-26', premium: 2 },
  };
  // The reverse split labels each leg from its own fields too.
  const reverse = compactAlertRow({ ...base,
    entry_premium_source: 'bs_model', entry_premium_origin: null,
    exit_premium: 3, exit_premium_source: 'lastPrice',
    exit_premium_origin: 'moomoo_store', premium_modeled: true });
  assert.equal(reverse.entryPremiumKind, 'modeled');
  assert.equal(reverse.exitPremium, 3);
  assert.equal(reverse.exitPremiumKind, 'real');
  assert.equal(reverse.pnl, 100);
  assert.equal(reverse.pnlEstimated, true);

  // A present _real pair wins over the stored fallbacks.
  const pair = compactAlertRow({ ...base,
    entry_premium_real: 2.5, exit_premium_real: 3.5, exit_premium: 3,
    entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live',
    exit_premium_source: 'midpoint', exit_premium_origin: 'moomoo_live' });
  assert.equal(pair.entryPremium, 2.5);
  assert.equal(pair.entryPremiumKind, 'real');
  assert.equal(pair.exitPremium, 3.5);
  assert.equal(pair.exitPremiumKind, 'real');
  // Two proven real legs derive a settled figure with no estimate
  // label, even when realized_pnl itself is absent.
  assert.equal(pair.pnl, 100);
  assert.equal(pair.pnlEstimated, false);

  // Unproven provenance shows the stored number with no kind word, and
  // a row with no premiums at all still reads "Not recorded".
  const unproven = compactAlertRow({ ...base, exit_premium: 1.25 });
  assert.equal(unproven.entryPremium, 2);
  assert.equal(unproven.entryPremiumKind, null);
  assert.equal(unproven.exitPremium, 1.25);
  assert.equal(unproven.exitPremiumKind, null);
  // Unprovenanced legs still price the row, but only as an estimate.
  assert.equal(unproven.pnl, -75);
  assert.equal(unproven.pnlEstimated, true);
  const bare = compactAlertRow({ ...base,
    contract: { ...base.contract, premium: null } });
  assert.equal(bare.entryPremium, null);
  assert.equal(bare.exitPremium, null);
  assert.equal(bare.pnl, null);
  assert.equal(bare.pnlMissing, 'premiums');

  // A missing leg names itself instead of leaving a bare dash, and
  // the engine's settled figure always wins over the arithmetic.
  const noExit = compactAlertRow({ ...base,
    entry_premium_source: 'midpoint', entry_premium_origin: 'moomoo_live' });
  assert.equal(noExit.pnl, null);
  assert.equal(noExit.pnlMissing, 'exit');
  const noEntry = compactAlertRow({ ...base,
    contract: { ...base.contract, premium: null }, exit_premium: 1.25 });
  assert.equal(noEntry.pnl, null);
  assert.equal(noEntry.pnlMissing, 'entry');
  const settled = compactAlertRow({ ...base, exit_premium: 3, realized_pnl: -50 });
  assert.equal(settled.pnl, -50);
  assert.equal(settled.pnlEstimated, false);
  assert.equal(settled.pnlMissing, null);
  // A worthless exit is a real zero, not a missing premium.
  const worthless = compactAlertRow({ ...base, exit_premium: 0,
    exit_premium_source: 'bs_model' });
  assert.equal(worthless.pnl, -200);
  assert.equal(worthless.pnlEstimated, true);

  // The workspace paints the kind word on each leg label.
  const workspace = readFileSync(
    new URL('../assets/js/pages/dashboard-workspace.mjs', import.meta.url), 'utf8');
  assert.match(workspace, /premiumLabel\('Entry premium',row\.entryPremium,row\.entryPremiumKind\)/);
  assert.match(workspace, /premiumLabel\('Exit premium',row\.exitPremium,row\.exitPremiumKind\)/);
  const labelFn = workspace.slice(workspace.indexOf('const premiumLabel='),
    workspace.indexOf('summary.append(tickerLogo'));
  const premiumLabel = runInNewContext(labelFn + '\npremiumLabel');
  assert.equal(premiumLabel('Entry premium', crm.entryPremium, crm.entryPremiumKind),
    'Entry premium · real');
  assert.equal(premiumLabel('Exit premium', crm.exitPremium, crm.exitPremiumKind),
    'Exit premium · modeled');
  assert.equal(premiumLabel('Exit premium', null, 'modeled'), 'Exit premium');
  assert.equal(premiumLabel('Entry premium', 2, null), 'Entry premium');

  // The list labels a derived figure as an estimate and names a
  // missing premium; the bare dash empty state is gone.
  assert.match(workspace, /row\.pnlEstimated\?'P&L est\.'/);
  assert.match(workspace, /'No exit premium'/);
  assert.match(workspace, /'No entry premium'/);
  assert.doesNotMatch(workspace, /setAlertPnl\(value,row\.pnl,row\.closed\?'—'/);
});

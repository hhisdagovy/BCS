// Tests for the dark-pool sweep page: bucket filtering, history attach,
// 5-day recap, and the date picker view. Pure helpers only, no DOM, no
// network. Fixtures mirror the live sweep payload shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  filterEntries,
  attachHistory,
  historyEntries,
  historyDates,
  dateEntries,
  dateBodyHTML,
  formatDateLabel,
  rowHTML,
  tableBodyHTML,
  maxAbsActivity,
  fillPct,
  bucketTop,
  buySellCell,
  paginateRows,
  pageRangeText,
  pageLabelText,
  PAGE_SIZES,
  DEFAULT_PAGE_SIZE,
  trendBandSVG,
  hasTopMoverTrend,
  summaryLeader,
} from '../assets/js/pages/dark-pool-render.js';

const SWEEP_SYMBOLS = {
  AAPL: { bucket: 'large', price: 354.07, change_pct: 1.43, dark_shares: 17120337, dark_pool_activity_pct: 10.36 },
  MSFT: { bucket: 'large', price: 496.13, change_pct: 0.74, dark_shares: 7691547, dark_pool_activity_pct: -16.62 },
  MIDX: { bucket: 'mid', price: 45.0, change_pct: 2.1, dark_shares: 500000, dark_pool_activity_pct: 42.0 },
  FORM: { bucket: 'small', price: 73.3, change_pct: -10.14, dark_shares: 869722, dark_pool_activity_pct: 115.52 },
  PAYC: { bucket: 'small', price: 242.86, change_pct: -0.13, dark_shares: 141337, dark_pool_activity_pct: -32.37 },
  LEGC: { price: 100.0, change_pct: 0.5, market_cap: 15e9, dark_shares: 100000, dark_pool_activity_pct: 5.0 },
  UNKN: { price: 10.0, change_pct: 0.0, dark_shares: 1000, dark_pool_activity_pct: 1.0 },
};

function entries() {
  return Object.keys(SWEEP_SYMBOLS).map((s) => ({ symbol: s, data: SWEEP_SYMBOLS[s] }));
}

function historyFor(sharesByDate) {
  return Object.keys(sharesByDate)
    .sort()
    .map((date) => ({
      date,
      dark_shares: sharesByDate[date],
      dark_pool_activity_pct: sharesByDate[date] > 1000000 ? 10.0 : -5.0,
    }));
}

const HISTORY = {
  symbols: {
    AAPL: historyFor({
      '2026-11-16': 15000000, '2026-11-17': 16000000, '2026-11-18': 14000000,
      '2026-11-19': 17000000, '2026-11-20': 18000000, '2026-11-23': 17120337,
    }),
    MSFT: historyFor({
      '2026-11-16': 7000000, '2026-11-17': 8000000, '2026-11-18': 6000000,
      '2026-11-19': 9000000, '2026-11-20': 7500000, '2026-11-23': 7691547,
    }),
    FORM: historyFor({
      '2026-11-18': 800000, '2026-11-19': 900000, '2026-11-20': 850000, '2026-11-23': 869722,
    }),
  },
};

test('cap filter uses the bucket field', () => {
  const all = entries();
  assert.deepEqual(
    filterEntries(all, { cap: 'large' }).map((e) => e.symbol).sort(),
    ['AAPL', 'LEGC', 'MSFT'],
  );
  assert.deepEqual(
    filterEntries(all, { cap: 'mid' }).map((e) => e.symbol),
    ['MIDX'],
  );
  assert.deepEqual(
    filterEntries(all, { cap: 'small' }).map((e) => e.symbol).sort(),
    ['FORM', 'PAYC'],
  );
  assert.equal(filterEntries(all, { cap: 'all' }).length, 7);
});

test('cap filter falls back to market cap when bucket is absent', () => {
  const legacy = [
    { symbol: 'BIG', data: { market_cap: 25e9 } },
    { symbol: 'MED', data: { market_cap: 5e9 } },
    { symbol: 'SML', data: { market_cap: 1e9 } },
    { symbol: 'NONE', data: {} },
  ];
  assert.deepEqual(filterEntries(legacy, { cap: 'large' }).map((e) => e.symbol), ['BIG']);
  assert.deepEqual(filterEntries(legacy, { cap: 'mid' }).map((e) => e.symbol), ['MED']);
  assert.deepEqual(filterEntries(legacy, { cap: 'small' }).map((e) => e.symbol), ['SML']);
  assert.equal(filterEntries(legacy, { cap: 'all' }).length, 4);
});

test('unknown capitalization stays in All and never counts as small', () => {
  const all = entries();
  assert.ok(!filterEntries(all, { cap: 'small' }).some((e) => e.symbol === 'UNKN'));
  assert.ok(filterEntries(all, { cap: 'all' }).some((e) => e.symbol === 'UNKN'));
});

test('attachHistory adds history without mutating the inputs', () => {
  const all = entries();
  const attached = attachHistory(all, HISTORY);
  assert.equal(attached[0].data.history.length, 6);
  assert.equal(all[0].data.history, undefined);
  assert.equal(attached.find((e) => e.symbol === 'FORM').data.history.length, 4);
  assert.deepEqual(attachHistory(all, {}).find((e) => e.symbol === 'AAPL').data.history, []);
});

test('historyDates returns the sorted unique dates', () => {
  const attached = attachHistory(entries(), HISTORY);
  assert.deepEqual(historyDates(attached), [
    '2026-11-16', '2026-11-17', '2026-11-18',
    '2026-11-19', '2026-11-20', '2026-11-23',
  ]);
});

test('5-day recap keeps the default view and drops short histories', () => {
  const attached = attachHistory(entries(), HISTORY);
  const recap = historyEntries(attached);
  assert.deepEqual(recap.map((r) => r.symbol).sort(), ['AAPL', 'MSFT']);
  assert.equal(recap.find((r) => r.symbol === 'AAPL').history.length, 5);
  assert.equal(recap.find((r) => r.symbol === 'AAPL').history[0].date, '2026-11-17');
});

test('date view ranks the recent date by activity', () => {
  const attached = attachHistory(entries(), HISTORY);
  const rows = dateEntries(attached, '2026-11-23', {});
  assert.deepEqual(rows.map((r) => r.symbol), ['AAPL', 'MSFT', 'FORM']);
  assert.equal(rows[0].dark_shares, 17120337);
  assert.equal(rows[0].dark_pool_activity_pct, 10.0);
});

test('date view works for an older date and leaves out missing symbols', () => {
  const attached = attachHistory(entries(), HISTORY);
  const rows = dateEntries(attached, '2026-11-16', {});
  assert.deepEqual(rows.map((r) => r.symbol), ['AAPL', 'MSFT']);
});

test('date view respects the cap filter', () => {
  const attached = attachHistory(entries(), HISTORY);
  const rows = dateEntries(attached, '2026-11-23', { cap: 'small' });
  assert.deepEqual(rows.map((r) => r.symbol), ['FORM']);
});

test('date view is empty for a date with no session', () => {
  const attached = attachHistory(entries(), HISTORY);
  assert.deepEqual(dateEntries(attached, '2026-11-22', {}), []);
  assert.deepEqual(dateEntries(attached, 'not-a-date', {}), []);
  assert.deepEqual(dateEntries(attached, '', {}), []);
});

test('date table renders ticker, cap label, shares, and activity', () => {
  const attached = attachHistory(entries(), HISTORY);
  const html = dateBodyHTML(dateEntries(attached, '2026-11-23', {}));
  assert.match(html, /AAPL/);
  assert.match(html, /Large/);
  assert.match(html, /Small/);
  assert.match(html, /17\.1M/);
  assert.match(html, /\+10\.00%/);
  const escaped = dateBodyHTML([{ symbol: 'A<B', bucket: 'mid', dark_shares: 1000, dark_pool_activity_pct: 1 }]);
  assert.match(escaped, /A&lt;B/);
  assert.doesNotMatch(escaped, /A<B/);
});

test('rows without a sparkline show the missing marker, never a fake chart', () => {
  const html = rowHTML('AAPL', SWEEP_SYMBOLS.AAPL);
  assert.match(html, /dp-missing/);
  assert.doesNotMatch(html, /<svg/);
});

test('date labels come from the payload date, never hardcoded', () => {
  assert.equal(formatDateLabel('2026-11-23'), 'Nov 23, 2026');
  assert.equal(formatDateLabel('2026-01-05'), 'Jan 5, 2026');
  assert.equal(formatDateLabel('bogus'), '—');
});

function numberedRows(n) {
  return Array.from({ length: n }, (_, i) => ({ symbol: 'S' + (i + 1), data: {} }));
}

test('pagination slices the first page and counts 1,506 rows at the default size', () => {
  assert.deepEqual(PAGE_SIZES, [25, 50, 100]);
  assert.equal(DEFAULT_PAGE_SIZE, 50);
  const info = paginateRows(numberedRows(1506), 1, 50);
  assert.equal(info.rows.length, 50);
  assert.equal(info.rows[0].symbol, 'S1');
  assert.equal(info.rows[49].symbol, 'S50');
  assert.equal(info.totalPages, 31);
  assert.equal(info.start, 1);
  assert.equal(info.end, 50);
  assert.equal(pageRangeText(info), '1-50 of 1,506 symbols');
  assert.equal(pageLabelText(info), 'Page 1 of 31');
});

test('pagination last page is partial and the range text uses thousands separators', () => {
  const info = paginateRows(numberedRows(1506), 31, 50);
  assert.equal(info.rows.length, 6);
  assert.equal(info.rows[0].symbol, 'S1501');
  assert.equal(info.rows[5].symbol, 'S1506');
  assert.equal(info.start, 1501);
  assert.equal(info.end, 1506);
  assert.equal(pageRangeText(info), '1,501-1,506 of 1,506 symbols');
  assert.equal(pageLabelText(info), 'Page 31 of 31');
});

test('pagination page sizes 25 and 100 change the page count', () => {
  assert.equal(paginateRows(numberedRows(1506), 1, 25).totalPages, 61);
  assert.equal(paginateRows(numberedRows(1506), 1, 100).totalPages, 16);
  assert.equal(paginateRows(numberedRows(1506), 1, 100).rows.length, 100);
});

test('pagination clamps a stale page instead of rendering empty', () => {
  const rows = numberedRows(503);
  const clamped = paginateRows(rows, 31, 50);
  assert.equal(clamped.page, 11);
  assert.equal(clamped.rows.length, 3);
  assert.equal(clamped.rows[0].symbol, 'S501');
  assert.equal(paginateRows(rows, 0, 50).page, 1);
  assert.equal(paginateRows(rows, -4, 50).page, 1);
});

test('pagination falls back to the default size for an unknown size', () => {
  const info = paginateRows(numberedRows(1506), 1, 999);
  assert.equal(info.totalPages, 31);
  assert.equal(info.rows.length, 50);
});

test('pagination on zero rows reports an empty range', () => {
  const info = paginateRows([], 1, 50);
  assert.deepEqual(info.rows, []);
  assert.equal(info.totalPages, 1);
  assert.equal(info.start, 0);
  assert.equal(info.end, 0);
  assert.equal(pageRangeText(info), '0 of 0 symbols');
  assert.equal(pageLabelText(info), 'Page 1 of 1');
});

test('filter then page: a cap change lands on page 1 of the filtered set', () => {
  const all = entries();
  const large = filterEntries(all, { cap: 'large' });
  const info = paginateRows(large, 1, 50);
  assert.equal(info.total, 3);
  assert.equal(info.totalPages, 1);
  assert.deepEqual(info.rows.map((e) => e.symbol).sort(), ['AAPL', 'LEGC', 'MSFT']);
});

test('dashboard section headers match the shared row cell order', () => {
  const sectionSrc = readFileSync(
    new URL('../assets/js/pages/dark-pool-section.js', import.meta.url), 'utf8',
  );
  const block = sectionSrc.match(/const COLUMNS = \[([\s\S]*?)\];/);
  assert.ok(block, 'section COLUMNS block found');
  const keys = [...block[1].matchAll(/key: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(keys, [
    'symbol', 'dark_pool_activity_pct', 'dark_buy_pct', 'price', 'change_pct',
    'change_abs', 'sparkline', 'dark_shares',
  ]);
  const html = rowHTML('SPY', {
    dark_pool_activity_pct: 2.77, price: 718.78, change_pct: -0.49,
    change_abs: -3.51, dark_shares: 1000,
  });
  assert.ok(html.indexOf('+2.77%') < html.indexOf('$718.78'), 'activity cell precedes price cell');
  assert.ok(html.indexOf('$718.78') < html.indexOf('-0.49%'), 'price cell precedes day % cell');
  const buyHtml = rowHTML('SPY', {
    dark_pool_activity_pct: 2.77, dark_buy_pct: 62.4, price: 718.78,
    change_pct: -0.49, change_abs: -3.51, dark_shares: 1000,
  }, '', { buySell: true });
  assert.ok(buyHtml.indexOf('+2.77%') < buyHtml.indexOf('62% buy'), 'buy cell follows activity cell');
  assert.ok(buyHtml.indexOf('62% buy') < buyHtml.indexOf('$718.78'), 'buy cell precedes price cell');
});

const TREND = {
  symbol: 'FORM', activity_pct: 115.52,
  dark_shares: [800000, 900000, 850000, 869722, 1200000, 1100000],
};

test('trend band renders the top mover callout and an area chart', () => {
  const html = trendBandSVG(TREND);
  assert.match(html, /FORM \+116%/);
  assert.match(html, /<svg/);
  assert.match(html, /<polygon/);
  assert.match(html, /<polyline/);
  assert.match(html, /dp-trend-dot/);
  assert.match(html, /dp-trend-callout/);
});

test('trend band hides when the field is missing or invalid', () => {
  assert.equal(trendBandSVG(null), '');
  assert.equal(trendBandSVG(undefined), '');
  assert.equal(trendBandSVG({}), '');
  assert.equal(trendBandSVG({ symbol: 'X', activity_pct: 5, dark_shares: [1] }), '');
  assert.equal(trendBandSVG({ symbol: 'X', activity_pct: null, dark_shares: [1, 2] }), '');
  assert.equal(hasTopMoverTrend({}), false);
  assert.equal(hasTopMoverTrend({ top_mover_trend: null }), false);
  assert.equal(hasTopMoverTrend({ top_mover_trend: TREND }), true);
  assert.equal(hasTopMoverTrend({ top_mover_trend: { symbol: 'X', activity_pct: 5, dark_shares: [1] } }), false);
});

test('trend band callout sits on the peak side, never off the edge', () => {
  const latePeak = trendBandSVG(TREND);
  assert.match(latePeak, /translate\(-100%, -50%\)/);
  const earlyPeak = trendBandSVG({ symbol: 'EARLY', activity_pct: 42.4, dark_shares: [5000000, 100000, 200000, 150000] });
  assert.match(earlyPeak, /EARLY \+42%/);
  assert.doesNotMatch(earlyPeak, /translate\(-100%, -50%\)/);
});

test('trend band escapes the symbol, never raw markup', () => {
  const html = trendBandSVG({ symbol: 'A<B', activity_pct: 5, dark_shares: [1, 2, 3] });
  assert.match(html, /A&lt;B/);
  assert.doesNotMatch(html, /A<B/);
});

test('summary leader is the ticker only, never a percentage', () => {
  assert.equal(summaryLeader(entries()), 'FORM');
  assert.doesNotMatch(summaryLeader(entries()), /%/);
  assert.equal(summaryLeader([]), '—');
  assert.equal(summaryLeader([{ symbol: 'A', data: {} }]), '—');
});

test('dark-pool page carries the chart band markup and the new sub copy', () => {
  const html = readFileSync(
    new URL('../trade-desk.html', import.meta.url), 'utf8',
  );
  for (const id of ['dp-trend', 'dp-trend-chart', 'dp-trend-caption-left', 'dp-trend-caption-right']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing #' + id);
  }
  assert.match(html, /Off-exchange volume, ranked\. The tape shows the spike before the story\./);
  assert.doesNotMatch(html, /Track off-exchange volume across the market\./);
});

// 1C-1 fill rows (dashboard section only): tonight's real top 10, Nov 25.
const TOP10_1C1 = [
  ['NVDA', 22.19, 155.38, -5.86], ['CRM', 18.37, 193.26, 4.21],
  ['SPCX', 9.89, 125.81, -5.65], ['SPY', 2.77, 718.78, -0.49],
  ['NFLX', -1.90, 58.87, 1.33], ['AVGO', -3.53, 301.08, -3.98],
  ['JPM', -3.58, 317.10, 0.14], ['QQQ', -5.65, 638.10, -1.99],
  ['TSM', -7.09, 349.20, -3.96], ['AMD', -9.52, 413.27, -8.86],
].map(([symbol, activity, price, change]) => ({
  symbol,
  data: { dark_pool_activity_pct: activity, price, change_pct: change },
}));

test('fill width is |activity| relative to the largest on display', () => {
  assert.equal(maxAbsActivity(TOP10_1C1), 22.19);
  assert.equal(fillPct(22.19, 22.19), 100);
  assert.equal(fillPct(18.37, 22.19), 82.8);
  assert.equal(fillPct(9.89, 22.19), 44.6);
  assert.equal(fillPct(2.77, 22.19), 12.5);
  assert.equal(fillPct(-9.52, 22.19), 42.9);
  assert.equal(fillPct(-1.90, 22.19), 8.6);
  assert.equal(fillPct(null, 22.19), 0);
  assert.equal(fillPct(5, 0), 0);
  assert.equal(fillPct(0, 22.19), 0);
  assert.equal(maxAbsActivity([]), 0);
  assert.equal(maxAbsActivity([{ symbol: 'X', data: {} }]), 0);
  assert.equal(maxAbsActivity([{ symbol: 'N', data: { dark_pool_activity_pct: -32.37 } }]), 32.37);
});

test('fill rows carry the tone class and the --dp-fill width, max row full', () => {
  const html = tableBodyHTML(TOP10_1C1, { fill: true });
  const rows = html.split(/(?=<tr)/).filter(Boolean);
  assert.equal(rows.length, 10);
  const rowFor = (sym) => rows.find((r) => r.includes('>' + sym + '<'));
  assert.match(rowFor('NVDA'), /dp-fill-row dp-fill-up/);
  assert.match(rowFor('NVDA'), /--dp-fill:100%/);
  assert.match(rowFor('AMD'), /dp-fill-row dp-fill-down/);
  assert.match(rowFor('AMD'), /--dp-fill:42\.9%/);
  assert.match(rowFor('SPY'), /--dp-fill:12\.5%/);
  assert.match(rowFor('CRM'), /--dp-fill:82\.8%/);
  assert.match(rowFor('NFLX'), /dp-fill-row dp-fill-down/);
  assert.match(rowFor('NFLX'), /--dp-fill:8\.6%/);
});

test('a null activity never fills, and the plain table is untouched', () => {
  const nullRow = tableBodyHTML(
    [{ symbol: 'X', data: { dark_pool_activity_pct: null, price: 1 } }], { fill: true });
  assert.doesNotMatch(nullRow, /dp-fill/);
  assert.doesNotMatch(nullRow, /--dp-fill/);
  const plain = tableBodyHTML(TOP10_1C1);
  assert.doesNotMatch(plain, /dp-fill/);
  assert.doesNotMatch(plain, /--dp-fill/);
  assert.equal((plain.match(/<tr/g) || []).length, 10);
});

test('dashboard section wires the fill and the buy/sell column in', () => {
  const sectionSrc = readFileSync(
    new URL('../assets/js/pages/dark-pool-section.js', import.meta.url), 'utf8',
  );
  assert.match(sectionSrc, /tableBodyHTML\(rows, \{ fill: true, buySell: true \}\)/);
});

test('mobile header labels are the four short strings, in row order', () => {
  const sectionSrc = readFileSync(
    new URL('../assets/js/pages/dark-pool-section.js', import.meta.url), 'utf8',
  );
  const block = sectionSrc.match(/const COLUMNS = \[([\s\S]*?)\];/);
  assert.ok(block, 'section COLUMNS block found');
  // The four columns visible at 390px (columns 5+ hide at 768px). Buy %
  // takes the third slot, so Day % moves off phones.
  const cols = [...block[1].matchAll(/\{ key: '([^']+)', label: '([^']+)'(?:, short: '([^']+)')?/g)]
    .map((m) => ({ key: m[1], label: m[2], short: m[3] || null }));
  const mobile = cols.slice(0, 4).map((c) => c.short || c.label);
  assert.deepEqual(mobile, ['Ticker', 'Activity', 'Buy %', 'Price']);
  assert.ok(cols[1].label === 'Unusual Activity', 'desktop keeps the full label');
  assert.match(sectionSrc, /dp-th-full/, 'renderHead emits the full-label span');
  assert.match(sectionSrc, /dp-th-short/, 'renderHead emits the short-label span');
});

test('fill CSS: compact header on phones, edge marker and sign colors present', () => {
  const css = readFileSync(
    new URL('../assets/css/pages/dashboard.css', import.meta.url), 'utf8',
  );
  // The header is back on phones with short labels; it must NOT be hidden.
  assert.ok(!css.includes('#dash-darkpool thead { display: none; }'), 'thead no longer hidden on phones');
  const shortRule = '#dash-darkpool .dp-th-short { display: inline; }';
  const shortAt = css.indexOf(shortRule);
  assert.ok(shortAt !== -1, 'short labels shown on phones');
  const mediaAt = css.lastIndexOf('@media', shortAt);
  assert.ok(mediaAt !== -1 && css.slice(mediaAt, shortAt).includes('768px'), 'short-label rule sits inside the 768px block');
  assert.ok(css.includes('.dash-darkpool .dp-th-short { display: none; }'), 'short labels hidden above 768px');
  assert.ok(css.includes('#dash-darkpool .dp-th-full { display: none; }'), 'full labels hidden on phones');
  assert.ok(css.includes('rgba(74,222,128,0.14)'), 'up wash present');
  assert.ok(css.includes('rgba(248,113,113,0.14)'), 'down wash present');
  assert.ok(css.includes('rgba(74,222,128,0.55)'), 'up edge marker present');
  assert.ok(css.includes('rgba(248,113,113,0.55)'), 'down edge marker present');
  assert.ok(css.includes('tr.dp-fill-up .dp-act span'), 'up activity color rule present');
  assert.ok(css.includes('tr.dp-fill-down .dp-act span'), 'down activity color rule present');
  assert.ok(css.includes('.dash-darkpool .dp-table th:nth-child(n+5)'), 'Change column hidden on phones');
  const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  assert.match(html, /<a class="ddp-view-all" href="\/trade-desk\.html#activity">Full monitor ↗<\/a>/);
});

test('buy/sell cell renders the bar and the lean, never a fake number', () => {
  const buy = buySellCell({ dark_buy_pct: 62.4 }, { bar: true });
  assert.match(buy, /62% buy/);
  assert.match(buy, /dp-buysell-bar/);
  assert.match(buy, /width:62\.4%/);
  assert.match(buy, /dp-up/);
  const sell = buySellCell({ dark_buy_pct: 41.0 }, { bar: true });
  assert.match(sell, /59% sell/);
  assert.match(sell, /width:41.0%/);
  assert.match(sell, /dp-down/);
  // Hamza's case (2026-12-01): a 6% buy reads "94% sell", never "6% sell".
  const heavySell = buySellCell({ dark_buy_pct: 6 }, { bar: true });
  assert.match(heavySell, /94% sell/);
  assert.match(heavySell, /width:6.0%/);
  const even = buySellCell({ dark_buy_pct: 50 }, { bar: true });
  assert.match(even, /50% even/);
  assert.doesNotMatch(even, /dp-up|dp-down/);
  assert.match(buySellCell({}), /dp-missing/);
  assert.match(buySellCell({ dark_buy_pct: null }), /dp-missing/);
  assert.match(buySellCell({ dark_buy_pct: 'n/a' }), /dp-missing/);
  assert.match(buySellCell({ dark_buy_pct: 140 }, { bar: true }), /100% buy/);
});

test('buy/sell cell without the bar keeps the percentage and its color', () => {
  const buy = buySellCell({ dark_buy_pct: 65.2 });
  assert.match(buy, /65% buy/);
  assert.match(buy, /dp-up/);
  assert.doesNotMatch(buy, /dp-buysell-bar/);
  const sell = buySellCell({ dark_buy_pct: 48.1 });
  assert.match(sell, /52% sell/);
  assert.match(sell, /dp-down/);
  assert.doesNotMatch(sell, /dp-buysell-bar/);
});

test('monitor rows drop the buy/sell bar, the full page keeps it', () => {
  const entries = [
    { symbol: 'QQQ', data: { dark_pool_activity_pct: 54.36, dark_buy_pct: 48.1, price: 650.99 } },
    { symbol: 'AVGO', data: { dark_pool_activity_pct: 22.25, dark_buy_pct: 65.2, price: 312.34 } },
  ];
  const monitor = tableBodyHTML(entries, { fill: true, buySell: true });
  assert.doesNotMatch(monitor, /dp-buysell-bar/);
  assert.match(monitor, /52% sell/);
  assert.match(monitor, /65% buy/);
  const page = tableBodyHTML(entries, { buySell: true, buySellBar: true });
  assert.match(page, /dp-buysell-bar/);
  assert.match(page, /52% sell/);
  assert.match(page, /65% buy/);
});

test('bucket top 10: bluechip passes through, caps rank by activity', () => {
  const entries = [
    { symbol: 'KVUE', data: { bucket: 'large', dark_pool_activity_pct: 297.13 } },
    { symbol: 'NTNX', data: { bucket: 'mid', dark_pool_activity_pct: 409.1 } },
    { symbol: 'URBN', data: { bucket: 'small', dark_pool_activity_pct: 622.94 } },
    { symbol: 'HPQ', data: { bucket: 'large', dark_pool_activity_pct: 293.05 } },
    { symbol: 'QQQ', data: { dark_pool_activity_pct: 54.36 } },
    { symbol: 'LXP', data: { bucket: 'small', dark_pool_activity_pct: null } },
  ];
  assert.deepEqual(
    bucketTop(entries, 'bluechip', 3).map((e) => e.symbol),
    ['URBN', 'NTNX', 'KVUE'],
    'bluechip keeps every entry, highest activity first',
  );
  assert.deepEqual(
    bucketTop(entries, 'large', 10).map((e) => e.symbol),
    ['KVUE', 'HPQ'],
    'large keeps only its bucket',
  );
  assert.deepEqual(
    bucketTop(entries, 'mid', 10).map((e) => e.symbol),
    ['NTNX'],
    'mid keeps only its bucket',
  );
  assert.deepEqual(
    bucketTop(entries, 'small', 10).map((e) => e.symbol),
    ['URBN', 'LXP'],
    'small keeps its bucket, null activity sinks last',
  );
});

test('monitor bucket selector is wired: four segments, sweep fetched lazily', () => {
  const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  const seg = html.match(/<div class="dp-bucket-seg"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(seg, 'bucket segment present in dashboard.html');
  for (const b of ['bluechip', 'large', 'mid', 'small']) {
    assert.match(seg[1], new RegExp('data-bucket="' + b + '"'), b + ' segment present');
  }
  assert.match(seg[1], /data-bucket="bluechip"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-bucket="bluechip"/);
  assert.match(seg[1], /class="dp-bucket-btn is-active"[^>]*data-bucket="bluechip"/);
  const section = readFileSync(
    new URL('../assets/js/pages/dark-pool-section.js', import.meta.url), 'utf8',
  );
  assert.match(section, /bucketTop\(source, state\.bucket, TOP_N\)/);
  assert.match(section, /fetch\(FLASK_BASE \+ '\/api\/darkpool\/sweep'/);
  assert.match(section, /state\.sweepEntries/);
  const css = readFileSync(
    new URL('../assets/css/pages/dark-pool.css', import.meta.url), 'utf8',
  );
  assert.match(css, /\.dp-bucket-btn\.is-active \{\s*background: var\(--primary-gold\);/);
});

test('buy/sell colors resolve on the dashboard without .dp-wrap scope', () => {
  const css = readFileSync(
    new URL('../assets/css/pages/dark-pool.css', import.meta.url), 'utf8',
  );
  // The buysell cell renders on the dashboard monitor, outside .dp-wrap
  // where --dp-positive is undefined, so its colors must be literals,
  // the dashboard green/red, not the sweep-page var.
  assert.ok(css.includes('.dp-buysell-buy { display: block; height: 100%; background: #4ade80; }'), 'buy segment is literal dashboard green');
  assert.ok(css.includes('background: #f87171; vertical-align: middle; margin-right: 8px; }'), 'track is literal dashboard red');
  assert.ok(css.includes('.dp-buysell .dp-up { color: #4ade80; }'), 'buy label is literal dashboard green');
  assert.ok(css.includes('.dp-buysell .dp-down { color: #f87171; }'), 'sell label is literal dashboard red');
  assert.equal((css.match(/var\(--dp-positive\)/g) || []).length, 1, 'only the global .dp-up rule still references the var');
  assert.ok(css.includes('--dp-positive: #82b697;'), 'sweep-page variable definition untouched');
  assert.ok(css.includes('.dp-up { color: var(--dp-positive); }'), 'sweep activity column keeps the sweep green');
});

test('fill rows keep the locked fill and gain the buy cell', () => {
  const buys = [46.2, 69.3, 55.0, 50.0, 41.0, 62.0, 48.0, 53.2, 60.0, 44.0];
  const rows = TOP10_1C1.map((e, i) => ({
    symbol: e.symbol,
    data: Object.assign({}, e.data, { dark_buy_pct: buys[i] }),
  }));
  const html = tableBodyHTML(rows, { fill: true, buySell: true });
  const parts = html.split(/(?=<tr)/).filter(Boolean);
  assert.equal(parts.length, 10);
  const rowFor = (sym) => parts.find((r) => r.includes('>' + sym + '<'));
  assert.match(rowFor('NVDA'), /dp-fill-row dp-fill-up/);
  assert.match(rowFor('NVDA'), /--dp-fill:100%/);
  assert.match(rowFor('NVDA'), /54% sell/);
  assert.match(rowFor('AMD'), /dp-fill-row dp-fill-down/);
  assert.match(rowFor('AMD'), /56% sell/);
  assert.match(rowFor('CRM'), /69% buy/);
  assert.match(rowFor('SPY'), /50% even/);
  assert.match(rowFor('NFLX'), /59% sell/);
});

test('sweep rows render the buy cell from the sweep feed itself', () => {
  const html = rowHTML('NVDA', {
    dark_pool_activity_pct: 19.69, dark_buy_pct: 45.6, price: 100, dark_shares: 1000,
  }, '', { buySell: true });
  assert.match(html, /54% sell/);
  const missing = rowHTML('ZZZZ', {
    dark_pool_activity_pct: 1.0, price: 100, dark_shares: 1000,
  }, '', { buySell: true });
  assert.match(missing, /dp-missing/);
});

test('sweep table headers match the shared row cell order', () => {
  const appSrc = readFileSync(
    new URL('../assets/js/pages/dark-pool-app.js', import.meta.url), 'utf8',
  );
  const block = appSrc.match(/const COLUMNS = \[([\s\S]*?)\];/);
  assert.ok(block, 'app COLUMNS block found');
  const keys = [...block[1].matchAll(/key: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(keys, [
    'symbol', 'dark_pool_activity_pct', 'dark_buy_pct', 'price', 'change_pct',
    'change_abs', 'sparkline', 'dark_shares',
  ]);
  assert.match(appSrc, /tableBodyHTML\(info\.rows, \{ buySell: true, buySellBar: true \}\)/);
  assert.match(appSrc, /if \(Number\.isFinite\(Number\(entry\.data\.dark_buy_pct\)\)\) return;/);
});

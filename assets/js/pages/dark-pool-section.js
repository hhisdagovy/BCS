// Dark Pool section for the member dashboard.
// Lazy-loaded via lazy-widget-loader.js (root: #dash-darkpool), so the dashboard
// renders first and never waits on this data. Reuses the same /api/darkpool
// source and the same dp-* visual language as dark-pool.html.
// Copy style: short declarative sentences, no em dashes, numbers over adjectives.
import {
  sortEntries,
  tableBodyHTML,
  asOfLabel,
} from '/assets/js/pages/dark-pool-render.js';

const FLASK_BASE = 'https://api.bluechipsignals.online';

// Dashboard shows only the top 10 by dark pool activity, not the full 20.
const TOP_N = 10;

const state = {
  entries: [],
  sortKey: 'dark_pool_activity_pct',
  sortDir: 'desc',
  tab: 'daily',
};

const COLUMNS = [
  { key: 'symbol', label: 'Ticker' },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'change_pct', label: 'Day %', numeric: true },
  { key: 'change_abs', label: 'Change', numeric: true },
  { key: 'dark_pool_activity_pct', label: 'Dark Pool Activity', numeric: true },
  { key: 'sparkline', label: 'Trend', sortable: false },
  { key: 'call_ratio', label: 'Call Ratio', numeric: true },
  { key: 'market_cap', label: 'Mkt Cap', numeric: true },
  { key: 'dark_shares', label: 'Dark Volume', numeric: true },
];

function el(id) {
  return document.getElementById(id);
}

function setStatus(kind) {
  el('ddp-loading').hidden = kind !== 'loading';
  el('ddp-error').hidden = kind !== 'error';
  el('ddp-weekly-note').hidden = !(kind === 'ok' && state.tab === 'weekly');
  el('ddp-table-card').hidden = kind !== 'ok' || state.tab !== 'daily';
}

function renderHead() {
  el('ddp-head-row').innerHTML = COLUMNS.map(function (c) {
    const active = state.sortKey === c.key;
    const arrow = active ? (state.sortDir === 'asc' ? ' \u25B2' : ' \u25BC') : '';
    const sortable = c.sortable === false ? '' : ' data-sort="' + c.key + '"';
    const cls = ['dp-col-' + c.key];
    if (c.sortable === false) cls.push('dp-nosort');
    if (active) cls.push('dp-sorted');
    if (c.numeric) cls.push('dp-num');
    return '<th class="' + cls.join(' ') + '"' + sortable + '>' + c.label + arrow + '</th>';
  }).join('');
}

function renderBody() {
  // Rank the full universe by dark pool activity, keep the top 10,
  // then sort that subset by the active column.
  const universe = sortEntries(state.entries, 'dark_pool_activity_pct', 'desc')
    .slice(0, TOP_N);
  const rows = sortEntries(universe, state.sortKey, state.sortDir);
  el('ddp-body').innerHTML = tableBodyHTML(rows);
  renderHead();
  el('ddp-scope').textContent = 'Top ' + universe.length + ' of ' + state.entries.length;
}

function wireSorting() {
  el('ddp-head-row').addEventListener('click', function (ev) {
    const th = ev.target.closest('th[data-sort]');
    if (!th) return;
    const key = th.getAttribute('data-sort');
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      state.sortKey = key;
      state.sortDir = key === 'symbol' ? 'asc' : 'desc';
    }
    renderBody();
  });
}

function wireTabs() {
  var tabs = document.querySelectorAll('#dash-darkpool .dp-tab');
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.tab = btn.getAttribute('data-tab');
      tabs.forEach(function (b) {
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      setStatus('ok');
    });
  });
}

async function loadData() {
  setStatus('loading');
  try {
    const res = await fetch(FLASK_BASE + '/api/darkpool', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const payload = await res.json();
    const symbols = payload.symbols || {};
    state.entries = Object.keys(symbols).map(function (s) {
      return { symbol: s, data: symbols[s] || {} };
    });
    const label = asOfLabel(payload);
    el('ddp-asof').textContent = label
      ? 'Off-exchange tape prints through ' + label + '.'
      : 'Off-exchange tape prints.';
    el('ddp-method').textContent = payload.method
      ? payload.method + ' Estimated from public trade prints. Not true dark-pool venue data.'
      : 'Estimated from public trade prints. Not true dark-pool venue data.';
    renderBody();
    setStatus('ok');
  } catch (err) {
    console.error('[DarkPool] dashboard section load failed', err);
    setStatus('error');
  }
}

wireSorting();
wireTabs();
loadData();

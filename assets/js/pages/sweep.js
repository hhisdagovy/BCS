// Market Sweep page: unusual dark pool activity across large/mid/small caps.
// Data: /api/darkpool/sweep (same Flask host as /api/darkpool). Append
// ?mock=1 to load the checked-in fixture for local development.
// Copy style: short declarative sentences, no em dashes.
import { getSupabase } from '/src/lib/supabase-browser.js';
import {
  fetchMemberState,
  evaluateMemberStateAccess,
} from '/assets/js/supabase-member-access.js';
import {
  redirectToLogin,
  redirectToAccountIssue,
  redirectToInactiveAccount,
  checkPageMaintenance,
} from '/assets/js/supabase-auth-check.js';
import {
  fmtPrice,
  fmtSigned,
  fmtCompact,
  fmtMarketCap,
  valueClass,
  escapeHTML,
  sortEntries,
  asOfLabel,
} from '/assets/js/pages/dark-pool-render.js';

const FLASK_BASE = 'https://api.bluechipsignals.online';
const PAGE_SIZE = 50;

// Minimum dark shares to qualify, per bucket. Keeps thin names from
// topping the ranking on a doubled tiny average.
const MIN_VOL = { large: 500000, mid: 200000, small: 100000 };
const BUCKET_LABEL = { large: 'Large cap', mid: 'Mid cap', small: 'Small cap' };

const state = {
  entries: [],
  bucket: 'large',
  sortKey: 'dark_pool_activity_pct',
  sortDir: 'desc',
  page: 0,
};

const COLUMNS = [
  { key: 'symbol', label: 'Ticker' },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'change_pct', label: 'Day %', numeric: true },
  { key: 'dark_pool_activity_pct', label: 'Dark Pool Activity', numeric: true },
  { key: 'dark_shares', label: 'Dark Volume', numeric: true },
  { key: 'dark_shares_avg20', label: 'Avg Volume', numeric: true },
  { key: 'market_cap', label: 'Mkt Cap', numeric: true },
];

function el(id) {
  return document.getElementById(id);
}

function setStatus(kind) {
  el('sw-loading').hidden = kind !== 'loading';
  el('sw-error').hidden = kind !== 'error';
  const show = kind === 'ok';
  el('sw-table-card').hidden = !show;
  el('sw-pager').hidden = !show;
}

function qualified() {
  const minVol = MIN_VOL[state.bucket];
  return state.entries.filter(function (e) {
    return (
      e.data.bucket === state.bucket &&
      e.data.dark_pool_activity_pct !== null &&
      e.data.dark_pool_activity_pct !== undefined &&
      (e.data.dark_shares || 0) >= minVol
    );
  });
}

function renderHead() {
  el('sw-head-row').innerHTML = COLUMNS.map(function (c) {
    const active = state.sortKey === c.key;
    const arrow = active ? (state.sortDir === 'asc' ? ' \u25B2' : ' \u25BC') : '';
    const cls = ['dp-col-' + c.key];
    if (active) cls.push('dp-sorted');
    if (c.numeric) cls.push('dp-num');
    return '<th class="' + cls.join(' ') + '" data-sort="' + c.key + '">' + c.label + arrow + '</th>';
  }).join('');
}

function sweepRowHTML(symbol, d) {
  d = d || {};
  return (
    '<tr>' +
    '<td class="dp-ticker">' + escapeHTML(symbol) + '</td>' +
    '<td class="dp-num">' + fmtPrice(d.price) + '</td>' +
    '<td class="dp-num ' + valueClass(d.change_pct) + '">' + fmtSigned(d.change_pct, 2, '%') + '</td>' +
    '<td class="dp-num dp-act ' + valueClass(d.dark_pool_activity_pct) + '">' +
      fmtSigned(d.dark_pool_activity_pct, 2, '%') + '</td>' +
    '<td class="dp-num">' + fmtCompact(d.dark_shares) + '</td>' +
    '<td class="dp-num">' + fmtCompact(d.dark_shares_avg20) + '</td>' +
    '<td class="dp-num">' + fmtMarketCap(d.market_cap) + '</td>' +
    '</tr>'
  );
}

function renderBody() {
  const rows = sortEntries(qualified(), state.sortKey, state.sortDir);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (state.page >= pages) state.page = pages - 1;
  const slice = rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
  el('sw-body').innerHTML = slice.map(function (e) {
    return sweepRowHTML(e.symbol, e.data);
  }).join('');
  renderHead();

  el('sw-page-label').textContent =
    rows.length === 0 ? 'No qualifying names' : 'Page ' + (state.page + 1) + ' of ' + pages;
  el('sw-prev').disabled = state.page === 0;
  el('sw-next').disabled = state.page >= pages - 1;

  const inBucket = state.entries.filter(function (e) {
    return e.data.bucket === state.bucket;
  }).length;
  el('sw-guard').textContent =
    BUCKET_LABEL[state.bucket] + ' names with ' + fmtCompact(MIN_VOL[state.bucket]) +
    '+ dark shares today. ' + rows.length + ' of ' + inBucket + ' qualify.';

  ['large', 'mid', 'small'].forEach(function (b) {
    const n = state.entries.filter(function (e) { return e.data.bucket === b; }).length;
    const c = el('sw-count-' + b);
    if (c) c.textContent = n ? '(' + n + ')' : '';
  });
}

function wireSorting() {
  el('sw-head-row').addEventListener('click', function (ev) {
    const th = ev.target.closest('th[data-sort]');
    if (!th) return;
    const key = th.getAttribute('data-sort');
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      state.sortKey = key;
      state.sortDir = key === 'symbol' ? 'asc' : 'desc';
    }
    state.page = 0;
    renderBody();
  });
}

function wireTabs() {
  document.querySelectorAll('.dp-tabs .dp-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.bucket = btn.getAttribute('data-bucket');
      state.page = 0;
      document.querySelectorAll('.dp-tabs .dp-tab').forEach(function (b) {
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      renderBody();
    });
  });
}

function wirePager() {
  el('sw-prev').addEventListener('click', function () {
    if (state.page > 0) { state.page -= 1; renderBody(); }
  });
  el('sw-next').addEventListener('click', function () {
    state.page += 1; renderBody();
  });
}

function dataURL() {
  const mock = new URLSearchParams(window.location.search).get('mock');
  if (mock) return '/assets/js/pages/sweep-fixture.json';
  return FLASK_BASE + '/api/darkpool/sweep';
}

async function loadData() {
  setStatus('loading');
  try {
    const res = await fetch(dataURL(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const payload = await res.json();
    const symbols = payload.symbols || {};
    state.entries = Object.keys(symbols).map(function (s) {
      return { symbol: s, data: symbols[s] || {} };
    });
    const label = asOfLabel(payload);
    el('sw-asof').textContent = label
      ? 'Off-exchange tape prints through ' + label + '.'
      : 'Off-exchange tape prints.';
    el('sw-method').textContent = payload.method
      ? payload.method + ' Estimated from public trade prints. Not true dark-pool venue data.'
      : 'Estimated from public trade prints. Not true dark-pool venue data.';
    renderBody();
    setStatus('ok');
  } catch (err) {
    console.error('[Sweep] load failed', err);
    setStatus('error');
  }
}

async function init() {
  try {
    const supabase = await getSupabase();
    const { session, state: memberState } = await fetchMemberState(supabase);
    if (!session) {
      redirectToLogin('login.html');
      return;
    }
    const access = evaluateMemberStateAccess(memberState, { requireSetup: true });
    if (access.status === 'setup_incomplete' || access.status === 'pending_channel_selection') {
      window.location.href = 'welcome-setup.html';
      return;
    }
    if (access.status === 'inactive') {
      await redirectToInactiveAccount('login.html');
      return;
    }
    if (access.status === 'missing_profile' || access.status === 'account_issue') {
      await redirectToAccountIssue('login.html');
      return;
    }
    const maintenance = await checkPageMaintenance('sweep');
    if (maintenance) return;
    document.documentElement.classList.remove('bcs-auth-pending');
    wireSorting();
    wireTabs();
    wirePager();
    loadData();
  } catch (err) {
    console.error('[Sweep] init failed', err);
    redirectToLogin('login.html');
  }
}

init();

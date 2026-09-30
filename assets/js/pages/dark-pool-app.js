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
  sortEntries,
  tableBodyHTML,
  asOfLabel,
} from '/assets/js/pages/dark-pool-render.js';

const FLASK_BASE = 'https://api.bluechipsignals.online';

const state = {
  entries: [],
  sortKey: 'dark_pool_activity_pct',
  sortDir: 'desc',
  tab: 'daily',
  method: '',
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
  el('dp-loading').hidden = kind !== 'loading';
  el('dp-error').hidden = kind !== 'error';
  el('dp-weekly-note').hidden = !(kind === 'ok' && state.tab === 'weekly');
  el('dp-table-card').hidden = kind !== 'ok' || state.tab !== 'daily';
}

function renderHead() {
  el('dp-head-row').innerHTML = COLUMNS.map(function (c) {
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
  const rows = sortEntries(state.entries, state.sortKey, state.sortDir);
  el('dp-body').innerHTML = tableBodyHTML(rows);
  renderHead();
}

function wireSorting() {
  el('dp-head-row').addEventListener('click', function (ev) {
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
  document.querySelectorAll('.dp-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.tab = btn.getAttribute('data-tab');
      document.querySelectorAll('.dp-tab').forEach(function (b) {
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
    state.method = payload.method || '';
    const label = asOfLabel(payload);
    el('dp-asof').textContent = label
      ? 'Off-exchange tape prints through ' + label + '.'
      : 'Off-exchange tape prints.';
    el('dp-method').textContent = state.method
      ? state.method + ' Estimated from public trade prints. Not true dark-pool venue data.'
      : 'Estimated from public trade prints. Not true dark-pool venue data.';
    renderBody();
    setStatus('ok');
  } catch (err) {
    console.error('[DarkPool] load failed', err);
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
    if (await checkPageMaintenance('dark-pool', 'maintenance.html', false)) return;
    document.documentElement.classList.remove('bcs-auth-pending');
    wireSorting();
    wireTabs();
    await loadData();
  } catch (err) {
    document.documentElement.classList.remove('bcs-auth-pending');
    console.error('[DarkPool] init error', err);
    setStatus('error');
  }
}

init();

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
  filterEntries,
  historyEntries,
  historyBodyHTML,
  attachHistory,
  historyDates,
  dateEntries,
  dateBodyHTML,
  formatDateLabel,
  paginateRows,
  pageRangeText,
  pageLabelText,
  DEFAULT_PAGE_SIZE,
  fmtCompact,
  trendBandSVG,
  hasTopMoverTrend,
  summaryLeader,
} from '/assets/js/pages/dark-pool-render.js?v=20261201-buysell-label';
import { loadingGate, loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';

const FLASK_BASE = 'https://api.bluechipsignals.online';

const state = {
  entries: [],
  sortKey: 'dark_pool_activity_pct',
  sortDir: 'desc',
  tab: 'daily',
  method: '',
  status: 'loading',
  cap: 'all',
  direction: 'all',
  query: '',
  historyLoaded: false,
  historyLoading: false,
  historyError: false,
  selectedDate: '',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
  datePage: 1,
};

const COLUMNS = [
  { key: 'symbol', label: 'Ticker' },
  { key: 'dark_pool_activity_pct', label: 'Dark Pool Activity', numeric: true },
  { key: 'dark_buy_pct', label: 'Buy %', numeric: true },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'change_pct', label: 'Day %', numeric: true },
  { key: 'change_abs', label: 'Change', numeric: true },
  { key: 'sparkline', label: 'Trend', sortable: false },
  { key: 'dark_shares', label: 'Dark Volume', numeric: true },
];

function el(id) {
  return document.getElementById(id);
}

function setStatus(kind) {
  state.status = kind;
  el('dp-loading').hidden = kind !== 'loading';
  el('dp-error').hidden = kind !== 'error';
  el('dp-summary').hidden = kind !== 'ok' || !state.entries.length;
  el('dp-table-card').hidden = kind !== 'ok';
  el('dp-empty').hidden = true;
  // While the snapshot is out, the weekly panel says nothing at all. It
  // used to show its "history is not available yet" note during the
  // load, which is a claim about five sessions nobody had checked.
  if (kind !== 'ok') {
    el('dp-weekly-card').hidden = true;
    el('dp-weekly-note').hidden = kind === 'loading';
    el('dp-weekly-count').textContent = kind === 'loading' ? '' : 'Snapshot unavailable';
  }
  el('dp-count').textContent = kind === 'error' ? 'Snapshot unavailable' : '';
  if (kind === 'error') {
    const box = el('dp-error');
    box.className = '';
    box.innerHTML = loadingError('Unusual activity is unavailable right now.', {
      detail: 'The latest snapshot could not be loaded.',
      retry: 'Try again',
    });
    box.querySelector('[data-bcs-retry]')
      ?.addEventListener('click', () => { void loadData(); }, { once: true });
  }
  if (kind === 'ok') renderBody();
}

function renderHead() {
  // The plan action owns the last column, after Dark Volume, so the
  // ticker cell reads clean. It exists only where planning does.
  const columns = state.onPlan
    ? [...COLUMNS, { key: 'plan', label: 'Plan', sortable: false }]
    : COLUMNS;
  el('dp-head-row').innerHTML = columns.map(function (c) {
    const active = state.sortKey === c.key;
    const arrow = active ? '<span class="dp-sort-arrow" aria-hidden="true">' + (state.sortDir === 'asc' ? '↑' : '↓') + '</span>' : '';
    const cls = ['dp-col-' + c.key];
    if (c.sortable === false) cls.push('dp-nosort');
    if (active) cls.push('dp-sorted');
    if (c.numeric) cls.push('dp-num');
    const sort = c.sortable === false ? '' : ' aria-sort="' + (active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none') + '"';
    const label = c.sortable === false ? c.label : '<button type="button" data-sort="' + c.key + '">' + c.label + arrow + '</button>';
    return '<th scope="col" class="' + cls.join(' ') + '"' + sort + '>' + label + '</th>';
  }).join('');
}

function renderBody() {
  if (state.status !== 'ok') return;
  const rows = sortEntries(filterEntries(state.entries, state), state.sortKey, state.sortDir);
  const info = paginateRows(rows, state.page, state.pageSize);
  state.page = info.page;
  el('dp-body').innerHTML = tableBodyHTML(info.rows, { buySell: true, buySellBar: true });
  if (state.onPlan) {
    [...el('dp-body').rows].forEach((row,index) => {
      const symbol = info.rows[index]?.symbol;
      const cell = row.insertCell(-1);
      cell.className = 'dp-plan-cell';
      if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol || '')) return;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'desk-activity-plan'; button.dataset.deskPlan = symbol;
      button.textContent = 'Plan';
      button.setAttribute('aria-label','Start a plan for ' + symbol);
      cell.append(button);
    });
  }
  el('dp-count').textContent = pageRangeText(info);
  el('dp-table-card').hidden = !rows.length;
  el('dp-empty').hidden = !!rows.length;
  el('dp-empty-title').textContent = state.entries.length ? 'No symbols match these filters.' : 'No activity to display.';
  el('dp-empty-copy').textContent = state.entries.length ? 'Try another ticker, market cap, or price direction.' : 'The latest snapshot does not contain any symbols.';
  el('dp-clear').hidden = !state.entries.length;
  renderPager(info);
  renderHead();
}

function renderPager(info) {
  el('dp-pager').hidden = info.total === 0;
  el('dp-page-label').textContent = pageLabelText(info);
  el('dp-prev-page').disabled = info.page <= 1;
  el('dp-next-page').disabled = info.page >= info.totalPages;
  el('dp-page-size').value = String(state.pageSize);
}

function renderDatePager(info) {
  el('dp-date-pager').hidden = info.total === 0;
  el('dp-date-page-label').textContent = pageLabelText(info);
  el('dp-date-prev-page').disabled = info.page <= 1;
  el('dp-date-next-page').disabled = info.page >= info.totalPages;
  el('dp-date-page-size').value = String(state.pageSize);
}

function renderRecap() {
  const rows = historyEntries(state.entries);
  el('dp-weekly-body').innerHTML = historyBodyHTML(rows);
  el('dp-weekly-card').hidden = !rows.length;
  el('dp-weekly-note').hidden = !!rows.length;
  el('dp-weekly-count').textContent = rows.length + ' symbols · Ranked by total shares';
}

function renderDateView() {
  const rows = dateEntries(state.entries, state.selectedDate, state);
  const info = paginateRows(rows, state.datePage, state.pageSize);
  state.datePage = info.page;
  el('dp-date-body').innerHTML = dateBodyHTML(info.rows);
  el('dp-date-card').hidden = !rows.length;
  el('dp-date-empty').hidden = !!rows.length;
  el('dp-date-count').textContent = rows.length
    ? pageRangeText(info) + ' · ' + formatDateLabel(state.selectedDate)
    : 'No activity recorded for ' + formatDateLabel(state.selectedDate);
  el('dp-date-clear').hidden = false;
  renderDatePager(info);
}

function renderWeekly() {
  if (state.historyError) {
    el('dp-weekly-card').hidden = true;
    el('dp-date-card').hidden = true;
    el('dp-date-empty').hidden = true;
    el('dp-date-pager').hidden = true;
    el('dp-weekly-note').hidden = true;
    el('dp-weekly-count').textContent = 'History unavailable';
    const box = el('dp-weekly-loading');
    box.innerHTML = loadingError('Weekly history could not load.', {
      detail: 'The daily rankings still work.',
      retry: 'Try again',
    });
    box.querySelector('[data-bcs-retry]')?.addEventListener('click', () => {
      state.historyError = false;
      void loadHistory();
    }, { once: true });
    return;
  }
  if (state.historyLoading) {
    el('dp-weekly-card').hidden = true;
    el('dp-date-card').hidden = true;
    el('dp-date-empty').hidden = true;
    el('dp-date-pager').hidden = true;
    el('dp-weekly-note').hidden = true;
    el('dp-weekly-count').textContent = '';
    return;
  }
  if (!state.historyLoaded) return;
  el('dp-weekly-loading').innerHTML = '';
  if (state.selectedDate) {
    el('dp-weekly-card').hidden = true;
    el('dp-weekly-note').hidden = true;
    renderDateView();
  } else {
    el('dp-date-card').hidden = true;
    el('dp-date-empty').hidden = true;
    el('dp-date-pager').hidden = true;
    el('dp-date-clear').hidden = true;
    el('dp-date-count').textContent = '';
    renderRecap();
  }
}

async function loadHistory() {
  if (state.historyLoaded || state.historyLoading) return;
  state.historyLoading = true;
  el('dp-weekly-loading').innerHTML = '';
  renderWeekly();
  const gate = loadingGate(() => {
    el('dp-weekly-loading').innerHTML = loadingMarkup('rows', { note: 'Weekly history' });
  });
  try {
    const res = await fetch(FLASK_BASE + '/api/darkpool/sweep-history', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const payload = await res.json();
    state.entries = attachHistory(state.entries, payload);
    const dates = historyDates(state.entries);
    const input = el('dp-history-date');
    if (dates.length) {
      input.min = dates[0];
      input.max = dates[dates.length - 1];
    }
    input.disabled = false;
    state.historyLoaded = true;
  } catch (err) {
    console.error('[DarkPool] history load failed', err);
    state.historyError = true;
  }
  await gate.done();
  state.historyLoading = false;
  renderWeekly();
}

function wireHistory() {
  el('dp-history-date').addEventListener('change', function () {
    state.selectedDate = this.value;
    state.datePage = 1;
    renderWeekly();
  });
  el('dp-date-clear').addEventListener('click', function () {
    state.selectedDate = '';
    state.datePage = 1;
    el('dp-history-date').value = '';
    renderWeekly();
    el('dp-history-date').focus();
  });
}

function renderSummary() {
  const entries = state.entries;
  el('dp-total').textContent = entries.length.toLocaleString('en-US');
  const volumes = entries.map(e => e.data.dark_shares).filter(v => v != null && Number.isFinite(Number(v)));
  el('dp-volume').textContent = volumes.length ? fmtCompact(volumes.reduce((sum, v) => sum + Number(v), 0)) : '—';
  el('dp-leader').textContent = summaryLeader(entries);
  const up = entries.filter(e => e.data.change_pct != null && Number(e.data.change_pct) > 0).length;
  const down = entries.filter(e => e.data.change_pct != null && Number(e.data.change_pct) < 0).length;
  el('dp-breadth').textContent = entries.some(e => e.data.change_pct != null) ? up + ' / ' + down : '—';
}

function wireSorting() {
  el('dp-head-row').addEventListener('click', function (ev) {
    const button = ev.target.closest('[data-sort]');
    if (!button) return;
    const key = button.getAttribute('data-sort');
    if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    else { state.sortKey = key; state.sortDir = key === 'symbol' ? 'asc' : 'desc'; }
    state.page = 1;
    renderBody();
    el('dp-head-row').querySelector('[data-sort="' + key + '"]').focus({ preventScroll: true });
  });
}

function selectTab(btn) {
  state.tab = btn.getAttribute('data-tab');
  document.querySelectorAll('.dp-tab').forEach(function (b) {
    b.setAttribute('aria-selected', String(b === btn));
    b.tabIndex = b === btn ? 0 : -1;
  });
  el('dp-daily-panel').hidden = state.tab !== 'daily';
  el('dp-weekly-panel').hidden = state.tab !== 'weekly';
  if (state.tab === 'weekly' && state.status === 'ok') loadHistory();
}

function wireTabs() {
  const tabs = [...document.querySelectorAll('.dp-tab')];
  tabs.forEach(function (btn, index) {
    btn.addEventListener('click', () => selectTab(btn));
    btn.addEventListener('keydown', function (ev) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
      ev.preventDefault();
      const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : (index + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  });
}

function wireFilters() {
  document.querySelectorAll('[data-cap]').forEach(btn => btn.addEventListener('click', function () {
    state.cap = btn.dataset.cap;
    document.querySelectorAll('[data-cap]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    state.page = 1;
    renderBody();
  }));
  el('dp-search').addEventListener('input', function () { state.query = this.value; state.page = 1; renderBody(); });
  el('dp-direction').addEventListener('change', function () { state.direction = this.value; state.page = 1; renderBody(); });
  el('dp-clear').addEventListener('click', function () {
    state.query = ''; state.direction = 'all'; state.page = 1;
    el('dp-search').value = ''; el('dp-direction').value = 'all';
    document.querySelector('[data-cap="all"]').click();
    el('dp-search').focus();
  });
  el('dp-retry').addEventListener('click', loadData);
}

function wirePagination() {
  el('dp-prev-page').addEventListener('click', function () {
    if (state.page <= 1) return;
    state.page -= 1;
    renderBody();
  });
  el('dp-next-page').addEventListener('click', function () {
    state.page += 1;
    renderBody();
  });
  el('dp-date-prev-page').addEventListener('click', function () {
    if (state.datePage <= 1) return;
    state.datePage -= 1;
    renderWeekly();
  });
  el('dp-date-next-page').addEventListener('click', function () {
    state.datePage += 1;
    renderWeekly();
  });
  [el('dp-page-size'), el('dp-date-page-size')].forEach(function (select) {
    select.addEventListener('change', function () {
      state.pageSize = Number(this.value);
      state.page = 1;
      state.datePage = 1;
      renderBody();
      renderWeekly();
    });
  });
}

function renderTrend(payload) {
  const band = el('dp-trend');
  if (!hasTopMoverTrend(payload)) { band.hidden = true; return; }
  const trend = payload.top_mover_trend;
  el('dp-trend-chart').innerHTML = trendBandSVG(trend);
  el('dp-trend-chart').setAttribute('aria-label', 'Dark shares for ' + trend.symbol + ' over the last ' + trend.dark_shares.length + ' sessions');
  el('dp-trend-caption-left').textContent = 'Dark shares, ' + trend.dark_shares.length + ' sessions';
  el('dp-trend-caption-right').textContent = state.entries.length.toLocaleString('en-US') + ' symbols';
  band.hidden = false;
}

// The sweep feed now carries the tick-rule buy/sell split for every symbol.
// The 20-symbol feed only patches rows the sweep feed has no split for.
// Fail-soft: a failed fetch leaves those rows blank, never blocks the
// rankings table.
async function mergeBuySell() {
  try {
    const res = await fetch(FLASK_BASE + '/api/darkpool', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!res.ok) return;
    const payload = await res.json();
    const symbols = payload.symbols || {};
    state.entries.forEach(function (entry) {
      if (Number.isFinite(Number(entry.data.dark_buy_pct))) return;
      const d = symbols[entry.symbol];
      if (d && Number.isFinite(Number(d.dark_buy_pct))) entry.data.dark_buy_pct = Number(d.dark_buy_pct);
    });
  } catch (_) {
    // Buy/sell split stays unavailable; the column shows an em dash.
  }
}

async function loadData() {
  // The desk holds the whole panel for the first mount, so this skeleton
  // is mostly the retry's. Either way the table waits as a table now,
  // not as a sentence. There is no quiet refresh here to protect: the
  // snapshot loads once per mount, and a retry only runs after a failure
  // left nothing on screen.
  el('dp-loading').innerHTML = '';
  setStatus('loading');
  el('dp-trend').hidden = true;
  const gate = loadingGate(() => {
    el('dp-loading').innerHTML = loadingMarkup('rows', { note: 'Unusual activity' });
  });
  try {
    const res = await fetch(FLASK_BASE + '/api/darkpool/sweep', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const payload = await res.json();
    const symbols = payload.symbols;
    if (!symbols || typeof symbols !== 'object' || Array.isArray(symbols)) throw new Error('Invalid snapshot');
    state.entries = Object.keys(symbols).map(function (s) {
      return { symbol: s, data: symbols[s] || {} };
    });
    await mergeBuySell();
    state.page = 1;
    const label = asOfLabel(payload);
    el('dp-asof').textContent = label
      ? label
      : 'Date unavailable';
    el('dp-method').textContent = state.method
      ? state.method + ' Estimated from public trade prints. Venue attribution is unavailable.'
      : 'Estimated from public trade prints. Venue attribution is unavailable. Buy share is a tick-rule estimate of the buy/sell lean in dark prints. It shows a lean, not proof of accumulation or distribution.';
    renderSummary();
    renderTrend(payload);
    await gate.done();
    setStatus('ok');
    if (state.tab === 'weekly') loadHistory();
  } catch (err) {
    console.error('[DarkPool] load failed', err);
    el('dp-asof').textContent = 'Snapshot unavailable';
    await gate.done();
    setStatus('error');
  }
}

export async function initDarkPool({ onPlan = null } = {}) {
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
    const ticker = (new URLSearchParams(location.search).get('activity') || '').toUpperCase();
    if (/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)) {
      state.query = ticker;
      el('dp-search').value = ticker;
    }
    if (typeof onPlan === 'function') {
      el('dp-body').addEventListener('click', event => {
        const button = event.target.closest('button[data-desk-plan]');
        if (button) onPlan(button.dataset.deskPlan);
      });
      state.onPlan = onPlan;
    }
    wireSorting();
    wireTabs();
    wireFilters();
    wirePagination();
    wireHistory();
    await loadData();
  } catch (err) {
    document.documentElement.classList.remove('bcs-auth-pending');
    console.error('[DarkPool] init error', err);
    setStatus('error');
  }
}

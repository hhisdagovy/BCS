// Unusual Activity Monitor section for the member dashboard.
// Lazy-loaded via lazy-widget-loader.js (root: #dash-darkpool), so the dashboard
// renders first and never waits on this data. Reuses the same /api/darkpool
// source and the same dp-* visual language as dark-pool.html.
// Copy style: short declarative sentences, no em dashes, numbers over adjectives.
import {
  bucketTop,
  sortEntries,
  tableBodyHTML,
} from '/assets/js/pages/dark-pool-render.js?v=20261201-buysell-label';

const FLASK_BASE = 'https://api.bcs.ad';

// Dashboard shows only the top 10 by unusual activity, not the full 20.
const TOP_N = 10;

const state = {
  entries: [],
  sweepEntries: null,
  sweepLoading: false,
  bucket: 'bluechip',
  sortKey: 'dark_pool_activity_pct',
  sortDir: 'desc',
  tab: 'daily',
};

const COLUMNS = [
  { key: 'symbol', label: 'Ticker' },
  // short: the label phones show. 'Unusual Activity' crowded the header
  // at 390px, so the mobile header swaps to 'Activity' (see renderHead
  // and the 768px block in dashboard.css). Desktop keeps the full label.
  { key: 'dark_pool_activity_pct', label: 'Unusual Activity', short: 'Activity', numeric: true },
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
  el('ddp-loading').hidden = kind !== 'loading';
  el('ddp-error').hidden = kind !== 'error';
  el('ddp-weekly-note').hidden = true;
  el('ddp-table-card').hidden = kind !== 'ok';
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
    const label = c.short
      ? '<span class="dp-th-full">' + c.label + '</span><span class="dp-th-short">' + c.short + '</span>'
      : c.label;
    return '<th class="' + cls.join(' ') + '"' + sortable + '>' + label + arrow + '</th>';
  }).join('');
}

function renderBody() {
  // Rank the bucket's universe by unusual activity, keep the top 10,
  // then sort that subset by the active column. Blue Chip is the 20
  // tracked symbols; the other buckets read the sweep, fetched lazily.
  const source = state.bucket === 'bluechip' ? state.entries : (state.sweepEntries || []);
  const universe = bucketTop(source, state.bucket, TOP_N);
  const rows = sortEntries(universe, state.sortKey, state.sortDir);
  el('ddp-body').innerHTML = tableBodyHTML(rows, { fill: true, buySell: true });
  renderHead();
}

function setBucket(bucket) {
  state.bucket = bucket;
  const label = {bluechip:'Blue Chip',large:'Large Cap',mid:'Mid Cap',small:'Small Cap'}[bucket];
  const current = el('ddp-cap-current'), menu = el('ddp-cap');
  if (label && current) current.textContent = label;
  if (menu?.open) {
    menu.open=false;
    menu.querySelector('summary')?.focus({preventScroll:true});
  }
  document.querySelectorAll('#dash-darkpool .dp-bucket-btn').forEach(function (b) {
    const on = b.getAttribute('data-bucket') === bucket;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

async function loadSweep() {
  if (state.sweepEntries || state.sweepLoading) return;
  state.sweepLoading = true;
  try {
    const res = await fetch(FLASK_BASE + '/api/darkpool/sweep', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const payload = await res.json();
    const symbols = payload.symbols || {};
    state.sweepEntries = Object.keys(symbols).map(function (s) {
      return { symbol: s, data: symbols[s] || {} };
    });
  } catch (err) {
    console.error('[UnusualActivity] sweep load failed', err);
    throw err;
  } finally {
    state.sweepLoading = false;
  }
}

function wireBuckets() {
  const seg = document.getElementById('dash-darkpool');
  if (!seg) return;
  seg.addEventListener('click', async function (ev) {
    const btn = ev.target.closest('.dp-bucket-btn');
    if (!btn) return;
    const bucket = btn.getAttribute('data-bucket');
    if (bucket === state.bucket) { setBucket(bucket); return; }
    const prev = state.bucket;
    setBucket(bucket);
    if (bucket !== 'bluechip' && !state.sweepEntries) {
      el('ddp-loading').hidden = false;
      try {
        await loadSweep();
      } catch (err) {
        el('ddp-loading').hidden = true;
        setBucket(prev);
        return;
      }
      el('ddp-loading').hidden = true;
    }
    renderBody();
  });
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
    renderBody();
    setStatus('ok');
  } catch (err) {
    // A fetch aborted by the auth redirect (dashboard loads this lazy
    // section, then redirects to login before the fetch finishes) is
    // teardown, not a broken section. The page is hidden by then, so stay
    // silent instead of logging a page error that fails the member E2E.
    if (document.visibilityState !== 'hidden') {
      console.error('[UnusualActivity] dashboard section load failed', err);
    }
    setStatus('error');
  }
}

wireSorting();
wireBuckets();
loadData();

const mobileCapMenu = el('ddp-cap');
if (mobileCapMenu) {
  document.addEventListener('pointerdown', event => {
    if (mobileCapMenu.open && !mobileCapMenu.contains(event.target)) mobileCapMenu.open=false;
  });
  mobileCapMenu.addEventListener('keydown',event=>{
    if(event.key==='Escape' && mobileCapMenu.open) {
      event.preventDefault();mobileCapMenu.open=false;mobileCapMenu.querySelector('summary').focus();
    }
  });
}

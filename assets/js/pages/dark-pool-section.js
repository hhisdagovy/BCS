// Unusual Activity Monitor section for the member dashboard.
// Lazy-loaded via lazy-widget-loader.js (root: #dash-darkpool), so the dashboard
// renders first and never waits on this data. Reuses the same /api/darkpool
// source and the same dp-* visual language as dark-pool.html.
// Copy style: short declarative sentences, no em dashes, numbers over adjectives.
import {
  bucketTop,
  sortEntries,
  fmtCompact,
} from '/assets/js/pages/dark-pool-render.js?v=20261201-buysell-label';

const FLASK_BASE = 'https://api.bcs.ad';

// Dashboard shows only the five highest activity readings in each cap group.
const TOP_N = 5;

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
  { key:'symbol', label:'Ticker' },
  { key:'dark_pool_activity_pct', label:'Activity' },
  { key:'change_pct', label:'Day %' },
];
function el(id) { return document.getElementById(id); }
const present = value => value !== '' && value != null && Number.isFinite(Number(value));
const pct = n => present(n) ? (Number(n)>0?'+':'')+Number(n).toFixed(2)+'%' : '—';
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const cell = (row,text) => {const td=row.insertCell();td.textContent=text;return td;};
let expandedSymbol = '';

function setStatus(kind) {
  el('ddp-loading').hidden = kind !== 'loading';
  el('ddp-error').hidden = kind !== 'error';
  el('ddp-weekly-note').hidden = true;
  el('ddp-table-card').hidden = kind !== 'ok';
}

function renderHead() {
  const head=el('ddp-head-row');
  head.replaceChildren(...COLUMNS.map(c=>{
    const th=document.createElement('th'),button=document.createElement('button');
    const active=c.key===state.sortKey;
    th.scope='col';th.className='dp-col-'+c.key;th.dataset.sort=c.key;
    th.setAttribute('aria-sort',active?(state.sortDir==='asc'?'ascending':'descending'):'none');
    button.type='button';button.textContent=c.label+(active?(state.sortDir==='asc'?' ↑':' ↓'):'');
    th.append(button);return th;
  }));
}

function renderBody() {
  const source=state.bucket==='bluechip'?state.entries:state.sweepEntries||[];
  const universe=bucketTop(source,state.bucket,TOP_N);
  const rows=sortEntries(universe,state.sortKey,state.sortDir),body=el('ddp-body');
  body.replaceChildren();
  if (!rows.length) { const td=cell(body.insertRow(),'No activity in this group.');td.colSpan=3; }
  rows.forEach(entry=>{
    const {symbol,data:d}=entry; const row=body.insertRow();
    const ticker=cell(row,'');const pick=document.createElement('button');
    pick.className='db-symbol-pick';pick.type='button';pick.textContent=symbol;
    pick.setAttribute('aria-expanded',String(expandedSymbol===symbol));
    pick.addEventListener('click',()=>{
      expandedSymbol=expandedSymbol===symbol?'':symbol;renderBody();
      [...body.querySelectorAll('.db-symbol-pick')].find(node=>node.textContent===symbol)?.focus({preventScroll:true});
    });ticker.append(pick);
    for (const value of [d.dark_pool_activity_pct,d.change_pct]) {
      const td=cell(row,pct(value));
      if (present(value)) td.dataset.tone=Number(value)<0?'down':'up';
    }
    if (expandedSymbol!==symbol) return;
    const detail=body.insertRow();detail.className='db-flow-detail';
    const td=cell(detail,'');td.colSpan=3;
    const line=document.createElement('section'),context=document.createElement('span'),chart=document.createElement('button');
    const volume=d.dark_shares ?? d.dark_volume;
    const parts=[];
    if (present(d.price)) parts.push(money.format(Number(d.price)));
    if (present(volume)) parts.push(fmtCompact(Number(volume))+' dark shares');
    if (present(d.dark_buy_pct) && Number(d.dark_buy_pct)>=0 && Number(d.dark_buy_pct)<=100) {
      const buy=Number(d.dark_buy_pct);
      parts.push((buy>=50?buy:100-buy).toFixed(0)+'% est. '+(buy===50?'even':buy>50?'buy':'sell'));
    }
    context.textContent=parts.join(' · ') || 'No additional figures for this row.';
    chart.type='button';chart.textContent='Open '+symbol+' chart ↗';
    chart.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('bcs:dashboard-symbol',{detail:{symbol,scroll:true}})));
    line.append(context,chart);td.append(line);
  });
  renderHead();
}

function setBucket(bucket) {
  state.bucket = bucket;
  expandedSymbol = '';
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

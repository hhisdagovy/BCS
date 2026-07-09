/**
 * Member Earnings Calendar — dates + BCS scenarios + fenced historical context.
 * Auth pattern matches trade-planner-app.js (bundle member / staff / demo).
 */
import { FINNHUB_API, POLYGON_API_KEY } from '/assets/js/config.js';
import { getSupabase } from '/src/lib/supabase-browser.js';
import {
  checkPageMaintenance,
  redirectToAccountIssue,
  redirectToInactiveAccount,
  fetchMemberState,
  evaluateMemberStateAccess,
  isStaffUser
} from '/assets/js/supabase-auth-check.js';
import {
  EQUITY_TICKERS,
  SIGNAL_PAGES,
  GUIDE_PAGES,
  METHODOLOGY_FENCE,
  SPY_NOTE,
  getScenario,
  upcomingList,
  indexDailyBars,
  buildEventStudy,
  formatPct,
  plannerHref,
  daysUntil
} from '/assets/js/bcs-earnings-core.mjs';

const UPCOMING_CACHE = 'bcs_earnings_upcoming_v1';
const HISTORY_CACHE = 'bcs_earnings_history_v1';
const BARS_CACHE_PREFIX = 'bcs_earn_bars_';
const CACHE_TTL = 12 * 60 * 60 * 1000;
const HISTORY_LOOKBACK_DAYS = 800;
const MAX_PRINTS = 8;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function pastStr(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

function futureStr(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

function loadCache(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (Date.now() - obj.ts > CACHE_TTL) return null;
    return obj.data;
  } catch (_) {
    return null;
  }
}

function saveCache(key, data) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) {}
}

async function fetchEarningsRange(from, to) {
  const url =
    'https://finnhub.io/api/v1/calendar/earnings' +
    '?from=' +
    from +
    '&to=' +
    to +
    '&token=' +
    FINNHUB_API;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Earnings calendar unavailable (' + res.status + ')');
  const json = await res.json();
  return Array.isArray(json && json.earningsCalendar) ? json.earningsCalendar : [];
}

/** Next upcoming date per equity ticker. */
async function fetchUpcomingMap() {
  const cached = loadCache(UPCOMING_CACHE);
  if (cached) return cached;
  const calendar = await fetchEarningsRange(todayStr(), futureStr(120));
  const results = {};
  calendar
    .filter((e) => EQUITY_TICKERS.includes(e.symbol) && e.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((e) => {
      if (!results[e.symbol]) results[e.symbol] = e.date;
    });
  saveCache(UPCOMING_CACHE, results);
  return results;
}

/** Past earnings dates per ticker (newest first, capped). */
async function fetchHistoryDates() {
  const cached = loadCache(HISTORY_CACHE);
  if (cached) return cached;
  const calendar = await fetchEarningsRange(pastStr(HISTORY_LOOKBACK_DAYS), todayStr());
  const byTicker = Object.create(null);
  EQUITY_TICKERS.forEach((t) => {
    byTicker[t] = [];
  });
  calendar
    .filter((e) => EQUITY_TICKERS.includes(e.symbol) && e.date)
    .sort((a, b) => b.date.localeCompare(a.date))
    .forEach((e) => {
      const list = byTicker[e.symbol];
      if (list.length < MAX_PRINTS && !list.includes(e.date)) list.push(e.date);
    });
  saveCache(HISTORY_CACHE, byTicker);
  return byTicker;
}

async function fetchDailyBars(ticker) {
  const key = BARS_CACHE_PREFIX + ticker;
  const cached = loadCache(key);
  if (cached) return cached;
  const from = pastStr(HISTORY_LOOKBACK_DAYS + 30);
  const to = todayStr();
  const url =
    'https://api.polygon.io/v2/aggs/ticker/' +
    encodeURIComponent(ticker) +
    '/range/1/day/' +
    from +
    '/' +
    to +
    '?adjusted=true&sort=asc&limit=50000&apiKey=' +
    POLYGON_API_KEY;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Price history unavailable for ' + ticker + ' (' + res.status + ')');
  const data = await res.json();
  const bars = Array.isArray(data.results) ? data.results : [];
  saveCache(key, bars);
  return bars;
}

function urgencyClass(u) {
  if (u === 'today' || u === 'imminent') return 'ec-urgent';
  if (u === 'near') return 'ec-near';
  return '';
}

function renderList(items) {
  const root = document.getElementById('ec-list');
  if (!root) return;
  if (!items.length) {
    root.innerHTML =
      '<div class="ec-empty">No upcoming earnings dates for covered equities in the next window. Check back later or open a signal channel.</div>';
    return;
  }
  root.innerHTML = items
    .map((e) => {
      const label =
        e.days === 0 ? 'TODAY' : e.days === 1 ? '1 day' : e.days + ' days';
      return (
        '<button type="button" class="ec-chip ' +
        urgencyClass(e.urgency) +
        '" data-ticker="' +
        e.ticker +
        '">' +
        '<span class="ec-chip-ticker">' +
        e.ticker +
        '</span>' +
        '<span class="ec-chip-date">' +
        e.date +
        '</span>' +
        '<span class="ec-chip-days">' +
        label +
        '</span>' +
        '</button>'
      );
    })
    .join('');

  root.querySelectorAll('[data-ticker]').forEach((btn) => {
    btn.addEventListener('click', () => selectTicker(btn.getAttribute('data-ticker')));
  });
}

function renderSpyNote() {
  const el = document.getElementById('ec-spy-note');
  if (el) el.textContent = SPY_NOTE;
}

function renderScenario(ticker, nextDate) {
  const host = document.getElementById('ec-scenario');
  if (!host) return;
  const sc = getScenario(ticker);
  if (!sc) {
    host.innerHTML = '<p class="ec-muted">No scenario playbook for this ticker.</p>';
    return;
  }
  const days = nextDate != null ? daysUntil(nextDate) : null;
  const when =
    nextDate == null
      ? 'Next date unavailable'
      : days === 0
        ? 'Reports today (' + nextDate + ')'
        : days > 0
          ? 'Reports in ' + days + 'd · ' + nextDate
          : 'Last listed · ' + nextDate;

  host.innerHTML =
    '<div class="ec-scenario-head">' +
    '<div>' +
    '<p class="ec-label">Pre-earnings scenarios</p>' +
    '<h2 class="ec-h2">' +
    ticker +
    '</h2>' +
    '<p class="ec-when">' +
    when +
    '</p>' +
    '<p class="ec-focus">' +
    sc.focus +
    '</p>' +
    '</div>' +
    '<div class="ec-head-actions">' +
    '<a class="ec-btn" href="' +
    (SIGNAL_PAGES[ticker] || '#') +
    '">Signal channel</a>' +
    '<a class="ec-btn ec-btn-ghost" href="' +
    (GUIDE_PAGES[ticker] || '#') +
    '">Deep guide</a>' +
    '</div>' +
    '</div>' +
    '<div class="ec-scenario-grid">' +
    renderSide('Bullish', sc.bullish, ticker, 'Long') +
    renderSide('Bearish', sc.bearish, ticker, 'Short') +
    '</div>' +
    '<p class="ec-scenario-disclaimer">Playbooks are educational frameworks for planning. They are not live Algo signals and not a recommendation to buy or sell.</p>';
}

function renderSide(label, side, ticker, planDir) {
  return (
    '<article class="ec-side ec-side-' +
    label.toLowerCase() +
    '">' +
    '<header>' +
    '<span class="ec-side-tag">' +
    label +
    '</span>' +
    '<h3>' +
    side.title +
    '</h3>' +
    '</header>' +
    '<p class="ec-side-thesis">' +
    side.thesis +
    '</p>' +
    '<dl class="ec-side-dl">' +
    '<div><dt>Setup</dt><dd>' +
    side.setup +
    '</dd></div>' +
    '<div><dt>Invalidation</dt><dd>' +
    side.invalidation +
    '</dd></div>' +
    '<div><dt>Risk</dt><dd>' +
    side.riskNote +
    '</dd></div>' +
    '</dl>' +
    '<a class="ec-btn ec-btn-small" href="' +
    plannerHref(ticker, planDir) +
    '">Open in planner</a>' +
    '</article>'
  );
}

function renderHistory(ticker, study, errorMsg) {
  const host = document.getElementById('ec-history');
  if (!host) return;

  if (errorMsg) {
    host.innerHTML =
      '<p class="ec-label">Historical context</p>' +
      '<p class="ec-empty">' +
      errorMsg +
      '</p>' +
      '<p class="ec-fence">' +
      METHODOLOGY_FENCE +
      '</p>';
    return;
  }

  const s = study.summary;
  const rows = study.rows
    .slice()
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  const stats =
    s.n === 0
      ? '<p class="ec-empty">Not enough paired price bars to build an event study yet.</p>'
      : '<div class="ec-stat-grid">' +
        '<div class="ec-stat"><span class="ec-stat-label">Prints</span><span class="ec-stat-val">' +
        s.n +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Median 1-session</span><span class="ec-stat-val">' +
        formatPct(s.median) +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Mean 1-session</span><span class="ec-stat-val">' +
        formatPct(s.mean) +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">|Median| range</span><span class="ec-stat-val">' +
        formatPct(s.absMedian).replace('+', '') +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Up sessions</span><span class="ec-stat-val">' +
        formatPct(s.pctPositive, 0) +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Down sessions</span><span class="ec-stat-val">' +
        formatPct(s.pctNegative, 0) +
        '</span></div>' +
        '</div>';

  const table =
    rows.length === 0
      ? ''
      : '<div class="ec-table-wrap"><table class="ec-table">' +
        '<thead><tr><th>Earnings date</th><th>Reaction session</th><th>1-session move</th></tr></thead><tbody>' +
        rows
          .map((r) => {
            const cls = r.movePct > 0 ? 'pos' : r.movePct < 0 ? 'neg' : '';
            return (
              '<tr><td>' +
              r.eventDate +
              '</td><td>' +
              r.reactionDate +
              '</td><td class="' +
              cls +
              '">' +
              formatPct(r.movePct) +
              '</td></tr>'
            );
          })
          .join('') +
        '</tbody></table></div>';

  host.innerHTML =
    '<p class="ec-label">Historical context · ' +
    ticker +
    '</p>' +
    stats +
    table +
    '<p class="ec-fence">' +
    METHODOLOGY_FENCE +
    '</p>';
}

let _upcoming = {};
let _historyDates = {};
let _selected = null;

async function selectTicker(ticker) {
  _selected = ticker;
  document.querySelectorAll('#ec-list [data-ticker]').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-ticker') === ticker);
  });
  const nextDate = _upcoming[ticker] || null;
  renderScenario(ticker, nextDate);

  const histHost = document.getElementById('ec-history');
  if (histHost) {
    histHost.innerHTML =
      '<p class="ec-label">Historical context · ' +
      ticker +
      '</p><p class="ec-muted">Loading event study…</p>';
  }

  try {
    const dates = (_historyDates[ticker] || []).slice(0, MAX_PRINTS);
    const bars = await fetchDailyBars(ticker);
    const study = buildEventStudy(indexDailyBars(bars), dates);
    renderHistory(ticker, study, null);
  } catch (err) {
    renderHistory(ticker, { rows: [], summary: { n: 0 } }, err.message || 'History unavailable');
  }
}

async function loadCalendar() {
  const status = document.getElementById('ec-status');
  try {
    if (status) status.textContent = 'Loading earnings dates…';
    const [upcoming, history] = await Promise.all([fetchUpcomingMap(), fetchHistoryDates()]);
    _upcoming = upcoming;
    _historyDates = history;
    const items = upcomingList(upcoming);
    renderList(items);
    renderSpyNote();
    if (status) {
      status.textContent =
        items.length +
        ' upcoming · ' +
        EQUITY_TICKERS.length +
        ' equities tracked · SPY excluded from earnings prints';
    }
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('ticker') || '').toUpperCase();
    const first = EQUITY_TICKERS.includes(q)
      ? q
      : items[0]
        ? items[0].ticker
        : EQUITY_TICKERS[0];
    await selectTicker(first);
  } catch (err) {
    if (status) status.textContent = 'Could not load earnings calendar';
    const root = document.getElementById('ec-list');
    if (root) {
      root.innerHTML =
        '<div class="ec-empty">Earnings dates unavailable right now. ' +
        (err && err.message ? err.message : '') +
        ' Try refresh. Chip row on the dashboard may still show cached dates.</div>';
    }
  }
}

/* ---- Auth (mirrors trade planner) ---- */
window.logout = async function () {
  try {
    const supabase = await getSupabase();
    await supabase.auth.signOut();
    localStorage.removeItem('bluechip_logged_in');
    localStorage.removeItem('bluechip_user_email');
    localStorage.removeItem('bluechip_is_admin');
    sessionStorage.removeItem('bluechip_logged_in');
    sessionStorage.removeItem('bluechip_user_email');
    window.location.replace('login.html');
  } catch (err) {
    console.error('Logout error:', err);
  }
};

window.addEventListener('pageshow', async (e) => {
  if (!e.persisted) return;
  const supabase = await getSupabase();
  const { data } = await supabase.auth.getSession();
  if (!data?.session) window.location.replace('login.html');
});

async function init() {
  const supabase = await getSupabase();
  const { data: sess } = await supabase.auth.getSession();
  const user = sess?.session?.user;
  if (!user) {
    window.location.href = 'login.html';
    return;
  }
  try {
    let staff = false;
    try {
      staff = await isStaffUser(supabase);
    } catch (_) {}

    if (user.user_metadata?.is_demo === true) {
      document.documentElement.classList.remove('bcs-auth-pending');
      await loadCalendar();
      return;
    }

    if (staff) {
      if (await checkPageMaintenance('earnings-calendar', 'maintenance.html', true)) return;
      document.documentElement.classList.remove('bcs-auth-pending');
      await loadCalendar();
      return;
    }

    const { state } = await fetchMemberState(supabase);
    const accessResult = evaluateMemberStateAccess(state, {
      requireSetup: true,
      planType: 'bundle'
    });

    if (accessResult.status === 'setup_incomplete') {
      window.location.href = 'welcome-setup.html';
      return;
    }
    if (accessResult.status === 'inactive') {
      await redirectToInactiveAccount('login.html');
      return;
    }
    if (accessResult.status === 'plan_mismatch') {
      window.location.href = 'upgrade.html';
      return;
    }
    if (accessResult.status === 'missing_profile' || accessResult.status === 'account_issue') {
      await redirectToAccountIssue('login.html');
      return;
    }
    if (await checkPageMaintenance('earnings-calendar', 'maintenance.html', false)) return;
  } catch (e) {
    console.error('Plan check error:', e);
  }
  document.documentElement.classList.remove('bcs-auth-pending');
  await loadCalendar();
}

init();

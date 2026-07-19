/**
 * Earnings blotter — board first, inspect one name.
 *
 * Client: busy BCS member. Service need: which print is next, typical move,
 * posture, lock a plan. Not a marketing page, not a dual-card research layout.
 */
import { FINNHUB_API, POLYGON_API_KEY } from '/assets/js/config.js';
import { getSupabase } from '/src/lib/supabase-browser.js';
import {
  checkPageMaintenance,
  redirectToAccountIssue,
  redirectToInactiveAccount,
  fetchMemberState,
  evaluateMemberStateAccess,
  isStaffUser, redirectToLogin } from '/assets/js/supabase-auth-check.js';
import {
  EQUITY_TICKERS,
  TICKER_NAMES,
  SIGNAL_PAGES,
  GUIDE_PAGES,
  METHODOLOGY_FENCE,
  SPY_NOTE,
  getScenario,
  postureForDays,
  historyPlainEnglish,
  indexDailyBars,
  buildEventStudy,
  formatPct,
  plannerHref,
  daysUntil,
  urgencyFromDays
} from '/assets/js/bcs-earnings-core.mjs';

const UPCOMING_CACHE = 'bcs_earnings_upcoming_v3';
const HISTORY_CACHE = 'bcs_earnings_history_v3';
const BARS_CACHE_PREFIX = 'bcs_earn_bars_v3_';
const SUMMARY_CACHE = 'bcs_earn_summary_v3';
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
    'https://finnhub.io/api/v1/calendar/earnings?from=' +
    from +
    '&to=' +
    to +
    '&token=' +
    FINNHUB_API;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Dates unavailable (' + res.status + ')');
  const json = await res.json();
  return Array.isArray(json && json.earningsCalendar) ? json.earningsCalendar : [];
}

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
  if (!res.ok) throw new Error('History unavailable (' + res.status + ')');
  const data = await res.json();
  const bars = Array.isArray(data.results) ? data.results : [];
  saveCache(key, bars);
  return bars;
}

function countdownLabel(days) {
  if (days == null || !Number.isFinite(days)) return '—';
  if (days < 0) return '—';
  if (days === 0) return 'Today';
  if (days === 1) return '1d';
  return days + 'd';
}

function formatPrettyDate(dateStr) {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
  } catch (_) {
    return dateStr;
  }
}

/** Full board: all 5 equities, sorted by soonest print. */
function buildBoard(upcomingMap) {
  return EQUITY_TICKERS.map((ticker) => {
    const date = upcomingMap[ticker] || null;
    const days = date ? daysUntil(date) : null;
    const urgency =
      days != null && days >= 0 ? urgencyFromDays(days) : 'none';
    return {
      ticker,
      name: TICKER_NAMES[ticker] || ticker,
      date,
      days: days != null && days >= 0 ? days : null,
      urgency,
      posture: postureForDays(days != null && days >= 0 ? days : null)
    };
  }).sort((a, b) => {
    if (a.days == null && b.days == null) return a.ticker.localeCompare(b.ticker);
    if (a.days == null) return 1;
    if (b.days == null) return -1;
    return a.days - b.days || a.ticker.localeCompare(b.ticker);
  });
}

let _upcoming = {};
let _historyDates = {};
let _board = [];
let _selected = null;
let _summaries = loadCache(SUMMARY_CACHE) || {};

function renderTape(board) {
  const main = document.getElementById('ec-nextup-main');
  const sub = document.getElementById('ec-nextup-sub');
  const jump = document.getElementById('ec-nextup-jump');
  const onDeck = document.getElementById('ec-stat-ondeck');
  const nextStat = document.getElementById('ec-stat-next');
  const dated = board.filter((r) => r.days != null);
  if (onDeck) onDeck.textContent = String(dated.length);

  if (!main || !sub) return;
  const next = dated[0];
  if (!next) {
    main.textContent = 'None scheduled';
    sub.textContent = 'Dates update when the calendar feed has them';
    if (nextStat) nextStat.textContent = '—';
    if (jump) jump.hidden = true;
    return;
  }
  main.textContent = next.ticker + ' · ' + countdownLabel(next.days);
  sub.textContent =
    next.name + ' · ' + formatPrettyDate(next.date) + ' · ' + next.posture.label;
  if (nextStat) nextStat.textContent = next.ticker;
  if (jump) {
    jump.hidden = false;
    jump.onclick = (e) => {
      e.preventDefault();
      selectTicker(next.ticker);
      document.getElementById('ec-board')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
}

function histCellHtml(ticker) {
  const s = _summaries[ticker];
  if (!s || !s.n) {
    return '<span class="muted">—</span>';
  }
  const cls = s.median > 0.15 ? 'pos' : s.median < -0.15 ? 'neg' : '';
  return (
    '<span class="' +
    cls +
    '">' +
    formatPct(s.median) +
    '</span>' +
    ' <span class="muted">n=' +
    s.n +
    '</span>'
  );
}

function renderBoard() {
  const body = document.getElementById('ec-blotter-body');
  if (!body) return;
  if (!_board.length) {
    body.innerHTML = '<tr><td colspan="6" class="ec-empty-row">No names on the board.</td></tr>';
    return;
  }
  body.innerHTML = _board
    .map((row) => {
      const daysCls =
        row.days != null && row.days <= 7 ? 'ec-days hot' : 'ec-days';
      const active = _selected === row.ticker ? ' is-active' : '';
      return (
        '<tr class="' +
        active.trim() +
        '" data-ticker="' +
        row.ticker +
        '" data-urgency="' +
        row.urgency +
        '" tabindex="0" role="button" aria-selected="' +
        (_selected === row.ticker ? 'true' : 'false') +
        '">' +
        '<td><span class="ec-sym">' +
        row.ticker +
        '</span><span class="ec-name">' +
        row.name +
        '</span></td>' +
        '<td>' +
        formatPrettyDate(row.date) +
        '</td>' +
        '<td><span class="' +
        daysCls +
        '">' +
        countdownLabel(row.days) +
        '</span></td>' +
        '<td class="ec-posture-cell">' +
        (row.date ? row.posture.label : '—') +
        '</td>' +
        '<td class="ec-hist-cell ec-col-hist">' +
        histCellHtml(row.ticker) +
        '</td>' +
        '<td class="ec-col-act"><span class="ec-row-open">' +
        (_selected === row.ticker ? 'Open' : 'View') +
        '</span></td>' +
        '</tr>'
      );
    })
    .join('');

  body.querySelectorAll('tr[data-ticker]').forEach((tr) => {
    const go = () => selectTicker(tr.getAttribute('data-ticker'));
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });
}

function barsHtml(rows) {
  if (!rows.length) return '<p class="ec-more-body">No paired history yet.</p>';
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.movePct)));
  return (
    '<div class="ec-bars">' +
    rows
      .map((r) => {
        const pct = Math.min(50, (Math.abs(r.movePct) / maxAbs) * 50);
        const dir = r.movePct >= 0 ? 'pos' : 'neg';
        return (
          '<div class="ec-bar-row">' +
          '<span class="ec-bar-date">' +
          r.eventDate.slice(0, 7) +
          '</span>' +
          '<div class="ec-bar-track"><span class="ec-bar-fill ' +
          dir +
          '" style="width:' +
          pct +
          '%"></span></div>' +
          '<span class="ec-bar-pct ' +
          dir +
          '">' +
          formatPct(r.movePct, 1) +
          '</span>' +
          '</div>'
        );
      })
      .join('') +
    '</div>'
  );
}

function renderPlays(ticker) {
  const wrap = document.getElementById('ec-plays-wrap');
  const host = document.getElementById('ec-plays');
  if (!wrap || !host) return;
  const sc = getScenario(ticker);
  if (!sc) {
    wrap.hidden = true;
    host.innerHTML = '';
    return;
  }
  wrap.hidden = false;

  function card(kind, tag, side, planDir) {
    return (
      '<article class="ec-play ec-play-' +
      kind +
      '">' +
      '<span class="ec-play-tag">' +
      tag +
      '</span>' +
      '<h3>' +
      side.title +
      '</h3>' +
      '<p>' +
      side.thesis +
      '</p>' +
      '<details class="ec-more">' +
      '<summary>Setup, kill &amp; risk</summary>' +
      '<div class="ec-more-body"><ul>' +
      '<li><strong>Setup:</strong> ' +
      side.setup +
      '</li>' +
      '<li><strong>Kill:</strong> ' +
      side.invalidation +
      '</li>' +
      '<li><strong>Risk:</strong> ' +
      side.riskNote +
      '</li>' +
      '</ul></div>' +
      '</details>' +
      '<a class="ec-play-cta" href="' +
      plannerHref(ticker, planDir) +
      '">Lock this plan</a>' +
      '</article>'
    );
  }

  host.innerHTML =
    card('rip', 'If it rips', sc.bullish, 'Long') +
    card('dump', 'If it dumps', sc.bearish, 'Short');
}

function renderInspect(ticker, study, histError) {
  const host = document.getElementById('ec-inspect');
  if (!host) return;
  const row = _board.find((r) => r.ticker === ticker);
  if (!row) {
    host.hidden = true;
    return;
  }
  host.hidden = false;

  const s = study && study.summary ? study.summary : { n: 0 };
  const rows =
    study && study.rows
      ? study.rows
          .slice()
          .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
          .slice(0, 6)
      : [];

  const meta =
    row.date == null
      ? 'Print date not confirmed'
      : formatPrettyDate(row.date) +
        ' · in ' +
        countdownLabel(row.days).toLowerCase() +
        ' · ' +
        row.posture.label;

  const stats = histError
    ? '<p class="ec-more-body">' + histError + '</p>'
    : s.n === 0
      ? '<p class="ec-more-body">History still loading or empty.</p>'
      : '<div class="ec-stat-strip">' +
        '<span class="ec-pill">Prints<b>' +
        s.n +
        '</b></span>' +
        '<span class="ec-pill">Typical<b>' +
        formatPct(s.median) +
        '</b></span>' +
        '<span class="ec-pill">Higher<b>' +
        (s.pctPositive != null ? Math.round(s.pctPositive) + '%' : '—') +
        '</b></span>' +
        '</div>' +
        barsHtml(rows);

  host.innerHTML =
    '<div class="ec-inspect-head">' +
    '<p class="ec-inspect-title">' +
    ticker +
    '<span>' +
    (TICKER_NAMES[ticker] || '') +
    '</span></p>' +
    '<p class="ec-inspect-meta">' +
    meta +
    '</p>' +
    '</div>' +
    '<div class="ec-inspect-grid">' +
    '<div class="ec-inspect-pane">' +
    '<p class="ec-pane-label">Posture</p>' +
    '<p class="ec-posture-line">' +
    row.posture.summary +
    '</p>' +
    '<details class="ec-more">' +
    '<summary>Prep steps</summary>' +
    '<div class="ec-more-body"><ul>' +
    row.posture.steps.map((x) => '<li>' + x + '</li>').join('') +
    '</ul></div>' +
    '</details>' +
    '<div class="ec-actions">' +
    '<a class="primary" href="' +
    plannerHref(ticker, 'Long') +
    '">Plan long</a>' +
    '<a href="' +
    plannerHref(ticker, 'Short') +
    '">Plan short</a>' +
    '<a href="' +
    (SIGNAL_PAGES[ticker] || '#') +
    '">Signal</a>' +
    '<a href="' +
    (GUIDE_PAGES[ticker] || '#') +
    '">Guide</a>' +
    '</div>' +
    '</div>' +
    '<div class="ec-inspect-pane">' +
    '<p class="ec-pane-label">Day after the print</p>' +
    stats +
    '<details class="ec-more">' +
    '<summary>How to read this</summary>' +
    '<div class="ec-more-body"><p>' +
    historyPlainEnglish(s) +
    '</p><p class="ec-fence">' +
    METHODOLOGY_FENCE +
    '</p></div>' +
    '</details>' +
    '</div>' +
    '</div>';
}

async function loadSummary(ticker) {
  try {
    const dates = (_historyDates[ticker] || []).slice(0, MAX_PRINTS);
    if (!dates.length) return null;
    const bars = await fetchDailyBars(ticker);
    const study = buildEventStudy(indexDailyBars(bars), dates);
    _summaries[ticker] = study.summary;
    saveCache(SUMMARY_CACHE, _summaries);
    return study;
  } catch (_) {
    return null;
  }
}

async function selectTicker(ticker) {
  _selected = ticker;
  renderBoard();

  const host = document.getElementById('ec-inspect');
  if (host) {
    host.hidden = false;
    host.innerHTML =
      '<div class="ec-inspect-head"><p class="ec-inspect-title">' +
      ticker +
      '</p><p class="ec-inspect-meta">Loading…</p></div>';
  }

  let study = null;
  let err = null;
  try {
    const dates = (_historyDates[ticker] || []).slice(0, MAX_PRINTS);
    const bars = await fetchDailyBars(ticker);
    study = buildEventStudy(indexDailyBars(bars), dates);
    _summaries[ticker] = study.summary;
    saveCache(SUMMARY_CACHE, _summaries);
    renderBoard();
  } catch (e) {
    err = e.message || 'History unavailable';
  }
  renderInspect(ticker, study, err);
  renderPlays(ticker);
}

async function prefetchSummaries() {
  // Warm typical-move column without blocking first paint of dates
  for (const t of EQUITY_TICKERS) {
    if (_summaries[t] && _summaries[t].n) continue;
    await loadSummary(t);
    renderBoard();
  }
}

async function loadCalendar() {
  const status = document.getElementById('ec-status');
  const spy = document.getElementById('ec-spy-note');
  if (spy) spy.textContent = SPY_NOTE;

  try {
    if (status) status.textContent = 'Pulling dates…';
    const [upcoming, history] = await Promise.all([
      fetchUpcomingMap(),
      fetchHistoryDates()
    ]);
    _upcoming = upcoming;
    _historyDates = history;
    _board = buildBoard(upcoming);
    renderTape(_board);
    renderBoard();
    const dated = _board.filter((r) => r.days != null).length;
    if (status) {
      status.textContent =
        dated + ' of ' + EQUITY_TICKERS.length + ' with a dated print · SPY is macro, not earnings';
    }
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('ticker') || '').toUpperCase();
    const first = EQUITY_TICKERS.includes(q)
      ? q
      : _board.find((r) => r.days != null)?.ticker || EQUITY_TICKERS[0];
    await selectTicker(first);
    prefetchSummaries();
  } catch (err) {
    if (status) status.textContent = 'Could not load dates';
    const body = document.getElementById('ec-blotter-body');
    if (body) {
      body.innerHTML =
        '<tr><td colspan="6" class="ec-empty-row">' +
        (err.message || 'Unavailable') +
        ' — refresh and try again.</td></tr>';
    }
  }
}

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
  if (!data?.session) { redirectToLogin('login.html'); return; }
});

async function init() {
  const supabase = await getSupabase();
  const { data: sess } = await supabase.auth.getSession();
  const user = sess?.session?.user;
  if (!user) {
    redirectToLogin('login.html');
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

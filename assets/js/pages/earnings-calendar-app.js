/**
 * Earnings Desk — member decision surface for catalyst risk.
 *
 * Client (mental image): busy BCS bundle member with 60 seconds of attention.
 * Service need: when is the next print on my names, how big do moves usually run,
 * what posture do I take, and can I lock a plan — not an event-study research page.
 *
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
  TICKER_NAMES,
  SIGNAL_PAGES,
  GUIDE_PAGES,
  METHODOLOGY_FENCE,
  SPY_NOTE,
  getScenario,
  upcomingList,
  buildTimelineRail,
  postureForDays,
  historyPlainEnglish,
  indexDailyBars,
  buildEventStudy,
  formatPct,
  plannerHref,
  daysUntil
} from '/assets/js/bcs-earnings-core.mjs';

const UPCOMING_CACHE = 'bcs_earnings_upcoming_v2';
const HISTORY_CACHE = 'bcs_earnings_history_v2';
const BARS_CACHE_PREFIX = 'bcs_earn_bars_v2_';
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

function countdownLabel(days) {
  if (days == null) return '—';
  if (days === 0) return 'Today';
  if (days === 1) return '1 day';
  return days + ' days';
}

function formatPrettyDate(dateStr) {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  } catch (_) {
    return dateStr;
  }
}

function renderNextUp(items) {
  const main = document.getElementById('ec-nextup-main');
  const sub = document.getElementById('ec-nextup-sub');
  const jump = document.getElementById('ec-nextup-jump');
  const onDeck = document.getElementById('ec-stat-ondeck');
  const nextStat = document.getElementById('ec-stat-next');
  if (onDeck) onDeck.textContent = String(items.length);
  if (!main || !sub) return;
  if (!items.length) {
    main.textContent = 'No print on deck';
    sub.textContent = 'Check back as dates firm up';
    if (nextStat) nextStat.textContent = '—';
    if (jump) jump.hidden = true;
    return;
  }
  const n = items[0];
  main.textContent = n.ticker + ' · ' + countdownLabel(n.days);
  sub.textContent =
    (n.name || n.ticker) + ' · ' + formatPrettyDate(n.date) + ' · ' + n.posture.label;
  if (nextStat) nextStat.textContent = n.ticker;
  if (jump) {
    jump.hidden = false;
    jump.onclick = (e) => {
      e.preventDefault();
      selectTicker(n.ticker);
      document.getElementById('ec-desk')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
}

function renderRail(items) {
  const root = document.getElementById('ec-rail');
  if (!root) return;
  const rail = buildTimelineRail(items, new Date(), 14);
  root.innerHTML = rail
    .map((day) => {
      const cls =
        'ec-day' +
        (day.isToday ? ' is-today' : '') +
        (day.events.length ? ' has-event' : '');
      const pills = day.events
        .map(
          (e) =>
            '<button type="button" class="ec-day-pill' +
            (_selected === e.ticker ? ' active' : '') +
            '" data-ticker="' +
            e.ticker +
            '">' +
            e.ticker +
            '</button>'
        )
        .join('');
      return (
        '<div class="' +
        cls +
        '" data-date="' +
        day.date +
        '">' +
        '<span class="ec-day-wd">' +
        day.weekday +
        '</span>' +
        '<span class="ec-day-num">' +
        day.dayNum +
        '</span>' +
        '<div class="ec-day-tickers">' +
        pills +
        '</div>' +
        '</div>'
      );
    })
    .join('');

  root.querySelectorAll('[data-ticker]').forEach((btn) => {
    btn.addEventListener('click', () => selectTicker(btn.getAttribute('data-ticker')));
  });
}

function renderTickerRow(items) {
  const root = document.getElementById('ec-list');
  if (!root) return;
  if (!items.length) {
    root.innerHTML =
      '<p class="ec-empty">No upcoming earnings dates in the window. Dates update when Finnhub publishes them.</p>';
    return;
  }
  root.innerHTML = items
    .map((e) => {
      const label = e.days === 0 ? 'TODAY' : e.days === 1 ? '1d' : e.days + 'd';
      return (
        '<button type="button" class="ec-chip ' +
        urgencyClass(e.urgency) +
        (_selected === e.ticker ? ' active' : '') +
        '" data-ticker="' +
        e.ticker +
        '">' +
        '<span class="ec-chip-ticker">' +
        e.ticker +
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

function renderFocus(ticker, nextDate) {
  const host = document.getElementById('ec-scenario');
  if (!host) return;
  const days = nextDate != null ? daysUntil(nextDate) : null;
  const posture = postureForDays(days);
  const name = TICKER_NAMES[ticker] || ticker;
  const dateLine =
    nextDate == null
      ? 'Date not confirmed yet'
      : formatPrettyDate(nextDate) +
        (days != null && days >= 0 ? ' · ' + countdownLabel(days).toLowerCase() : '');

  host.innerHTML =
    '<div class="ec-focus-head">' +
    '<div>' +
    '<p class="ec-label">Focus</p>' +
    '<p class="ec-focus-ticker">' +
    ticker +
    '</p>' +
    '<p class="ec-focus-name">' +
    name +
    '</p>' +
    '</div>' +
    '<div class="ec-countdown">' +
    '<p class="ec-countdown-num">' +
    countdownLabel(days) +
    '</p>' +
    '<p class="ec-countdown-sub">' +
    dateLine +
    '</p>' +
    '</div>' +
    '</div>' +
    '<div class="ec-posture">' +
    '<span class="ec-posture-tag">Posture · ' +
    posture.label +
    '</span>' +
    '<p class="ec-posture-summary">' +
    posture.summary +
    '</p>' +
    '<details class="ec-more">' +
    '<summary>Prep steps</summary>' +
    '<div class="ec-more-body"><ul>' +
    posture.steps.map((s) => '<li>' + s + '</li>').join('') +
    '</ul></div>' +
    '</details>' +
    '</div>' +
    '<div class="ec-focus-actions">' +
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
    '</div>';
}

function renderPlays(ticker) {
  const host = document.getElementById('ec-plays');
  if (!host) return;
  const sc = getScenario(ticker);
  if (!sc) {
    host.innerHTML = '';
    return;
  }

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

function renderHistory(ticker, study, errorMsg) {
  const host = document.getElementById('ec-history');
  if (!host) return;

  if (errorMsg) {
    host.innerHTML =
      '<p class="ec-label">How it usually moves</p>' +
      '<h2 class="ec-hist-title">Day after</h2>' +
      '<p class="ec-empty">' +
      errorMsg +
      '</p>';
    return;
  }

  const s = study.summary;
  const rows = study.rows
    .slice()
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
    .slice(0, 6);

  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.movePct)));

  const bars =
    rows.length === 0
      ? '<p class="ec-empty">No paired history yet.</p>'
      : '<div class="ec-bars">' +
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
        '</div>';

  const stats =
    s.n === 0
      ? ''
      : '<div class="ec-stat-row">' +
        '<div class="ec-stat"><span class="ec-stat-label">Prints</span><span class="ec-stat-val">' +
        s.n +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Typical</span><span class="ec-stat-val">' +
        formatPct(s.median) +
        '</span></div>' +
        '<div class="ec-stat"><span class="ec-stat-label">Higher</span><span class="ec-stat-val">' +
        (s.pctPositive != null ? Math.round(s.pctPositive) + '%' : '—') +
        '</span></div>' +
        '</div>';

  host.innerHTML =
    '<p class="ec-label">How it usually moves</p>' +
    '<h2 class="ec-hist-title">Day after the print</h2>' +
    stats +
    bars +
    '<details class="ec-more">' +
    '<summary>Read the context</summary>' +
    '<div class="ec-more-body">' +
    '<p>' +
    historyPlainEnglish(s) +
    '</p>' +
    '<p class="ec-fence" style="border:0;padding:0.4rem 0 0;margin:0.4rem 0 0">' +
    METHODOLOGY_FENCE +
    '</p>' +
    '</div>' +
    '</details>';
}

let _upcoming = {};
let _historyDates = {};
let _items = [];
let _selected = null;

async function selectTicker(ticker) {
  _selected = ticker;
  document.querySelectorAll('[data-ticker]').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-ticker') === ticker);
  });

  const nextDate = _upcoming[ticker] || null;
  renderFocus(ticker, nextDate);
  renderPlays(ticker);
  renderRail(_items);
  renderTickerRow(_items);

  const histHost = document.getElementById('ec-history');
  if (histHost) {
    histHost.innerHTML =
      '<p class="ec-label">How it usually moves</p>' +
      '<p class="ec-muted">Loading reaction history…</p>';
  }

  try {
    const dates = (_historyDates[ticker] || []).slice(0, MAX_PRINTS);
    const bars = await fetchDailyBars(ticker);
    const study = buildEventStudy(indexDailyBars(bars), dates);
    renderHistory(ticker, study, null);
  } catch (err) {
    renderHistory(
      ticker,
      { rows: [], summary: { n: 0 } },
      err.message || 'History unavailable right now'
    );
  }
}

async function loadCalendar() {
  const status = document.getElementById('ec-status');
  const spy = document.getElementById('ec-spy-note');
  if (spy) spy.textContent = SPY_NOTE;

  try {
    if (status) status.textContent = 'Pulling dates…';
    const [upcoming, history] = await Promise.all([fetchUpcomingMap(), fetchHistoryDates()]);
    _upcoming = upcoming;
    _historyDates = history;
    _items = upcomingList(upcoming);
    renderNextUp(_items);
    renderRail(_items);
    renderTickerRow(_items);
    if (status) {
      status.textContent =
        _items.length +
        ' on deck · ' +
        EQUITY_TICKERS.length +
        ' equities · SPY uses macro days, not earnings';
    }
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('ticker') || '').toUpperCase();
    const first = EQUITY_TICKERS.includes(q)
      ? q
      : _items[0]
        ? _items[0].ticker
        : EQUITY_TICKERS[0];
    await selectTicker(first);
  } catch (err) {
    if (status) status.textContent = 'Could not load dates';
    const root = document.getElementById('ec-list');
    if (root) {
      root.innerHTML =
        '<p class="ec-empty">Dates unavailable right now. ' +
        (err && err.message ? err.message : '') +
        ' Refresh and try again.</p>';
    }
  }
}

/* ---- Auth ---- */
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

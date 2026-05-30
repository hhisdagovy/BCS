// bls-data.js -  Live economic data: CPI, Core CPI, PPI (BLS) + Fed funds rate (FRED)
import { BLS_API_KEY, FRED_API_KEY } from './config.js';

const KEY       = BLS_API_KEY;
const FRED_KEY  = FRED_API_KEY;
const CACHE_KEY = 'bls_econ_v5'; // v5: adds release calendar (FRED)
const CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

// Shown only if the FRED fetch fails (e.g. key not injected in local dev).
// Keep current so a degraded card is still roughly accurate, not stale-wrong.
const FED_FALLBACK = { range: '3.50–3.75%', since: null };

// Ticker profile — the reuse dial (see docs/econ-monitor-rules-engine.md).
// 'broad-index' is the SPY baseline; Stage 5 will let each guide pass its own.
const PROFILE = { ticker: 'SPY', sensitivity: 'broad-index' };

// BLS series → card element IDs. `weight` drives the macro-bias rollup:
// Core CPI ×3 (what the Fed targets), Headline CPI ×2, PPI ×1 (leading, noisy).
const SERIES = [
  {
    id:      'CUUR0000SA0',     // Headline CPI, not seasonally adjusted
    valueId: 'econ-cpi-value',
    dateId:  'econ-cpi-date',
    trendId: 'econ-cpi-trend',
    interpId:'econ-cpi-interp',
    weight:  2,
  },
  {
    id:      'CUUR0000SA0L1E',  // Core CPI (ex food & energy), not seasonally adjusted
    valueId: 'econ-core-value',
    dateId:  'econ-core-date',
    trendId: 'econ-core-trend',
    interpId:'econ-core-interp',
    weight:  3,
  },
  {
    id:      'WPSFD4',          // PPI Final Demand, not seasonally adjusted
    valueId: 'econ-ppi-value',
    dateId:  'econ-ppi-date',
    trendId: 'econ-ppi-trend',
    interpId:'econ-ppi-interp',
    weight:  1,
  },
];

/* ──────────────────────────────────────────────────────────────
   RULES ENGINE  (Stage 2)
   Turns a live reading into a Bullish / Neutral / Bearish call for
   the ticker. Thresholds anchored to the Fed's 2% target; tunable.
   ────────────────────────────────────────────────────────────── */

// Level vs the Fed's 2% target, and month-over-month direction of Y/Y.
function classifyInflation(yoyStr, deltaStr) {
  const v = parseFloat(yoyStr);

  let level;                              // distance from the 2% target
  if (v < 2.5)       level = 'cool';      // basically at target
  else if (v <= 3.0) level = 'inline';    // gray zone
  else               level = 'hot';       // clearly above

  let dir = 'flat';                       // trend of the Y/Y rate
  if (deltaStr !== null && deltaStr !== undefined) {
    const d = parseFloat(deltaStr);
    if (d > 0.1)       dir = 'accel';
    else if (d < -0.1) dir = 'cooling';
  }

  return INFLATION_MATRIX[`${level}_${dir}`] || INFLATION_MATRIX.inline_flat;
}

// score: +1 bearish / 0 neutral / -1 bullish (feeds the weighted rollup)
const INFLATION_MATRIX = {
  cool_accel:     { score:  0, tone: 'neutral', label: 'Neutral',            note: 'Below target but ticking up' },
  cool_flat:      { score: -1, tone: 'bullish', label: 'Bullish · tailwind', note: 'At target and steady' },
  cool_cooling:   { score: -1, tone: 'bullish', label: 'Bullish · tailwind', note: 'At target and falling' },
  inline_accel:   { score:  1, tone: 'bearish', label: 'Bearish · headwind', note: 'Above target and rising' },
  inline_flat:    { score:  0, tone: 'neutral', label: 'Neutral',            note: 'Slightly hot, holding steady' },
  inline_cooling: { score: -1, tone: 'bullish', label: 'Bullish · tailwind', note: 'Cooling toward target' },
  hot_accel:      { score:  1, tone: 'bearish', label: 'Bearish · headwind', note: 'Hot and accelerating' },
  hot_flat:       { score:  1, tone: 'bearish', label: 'Bearish · headwind', note: 'Running hot' },
  hot_cooling:    { score:  0, tone: 'neutral', label: 'Mixed',              note: 'Hot but improving' },
};

// Fed funds level vs the ~2.5–3% neutral rate → policy backdrop colour.
function fedContext(range) {
  const m = /([\d.]+)[^\d]+([\d.]+)/.exec(range || '');
  if (!m) return null;
  const mid = (parseFloat(m[1]) + parseFloat(m[2])) / 2;
  if (mid > 3.25)  return { tone: 'bearish', label: 'Restrictive'   };
  if (mid >= 2.25) return { tone: 'neutral', label: 'Neutral'       };
  return                  { tone: 'bullish', label: 'Accommodative' };
}

// Weighted rollup → one stance for the whole page.
function rollup(signals) {
  const sum = signals.reduce((acc, s) => acc + s.score * s.weight, 0);
  const t   = PROFILE.ticker;

  if (sum >= 2) {
    return { tone: 'bearish', label: `Bearish for ${t}`,
      note: `Inflation is running above the Fed's 2% target, which keeps rate cuts on hold and pressures ${t}. Trade defensively into data.` };
  }
  if (sum <= -2) {
    return { tone: 'bullish', label: `Bullish for ${t}`,
      note: `Inflation is at or near target and cooling, opening the door to rate cuts. That backdrop supports ${t}.` };
  }
  return { tone: 'neutral', label: `Neutral for ${t}`,
    note: `Inflation signals are mixed. Macro isn't the main driver for ${t} right now — lean on technicals.` };
}

document.addEventListener('DOMContentLoaded', async () => {
  // Try cache first
  const cached = getCache();
  if (cached) {
    renderAll(cached, true);
    return;
  }

  // Fetch live
  const data = await fetchAll();
  if (data) {
    setCache(data);
    renderAll(data, false);
  } else {
    renderError();
  }
});

/* ── Fetch ── */
async function fetchAll() {
  const now       = new Date();
  const endYear   = now.getFullYear();
  const startYear = endYear - 2; // 2 years → ensures 14+ monthly data points

  const results = {};

  try {
    for (const s of SERIES) {
      const url = [
        'https://api.bls.gov/publicAPI/v2/timeseries/data/',
        s.id,
        `?startyear=${startYear}&endyear=${endYear}`,
        `&registrationKey=${KEY}`,
      ].join('');

      const res  = await fetch(url);
      if (!res.ok) continue;
      const json = await res.json();
      if (json.status !== 'REQUEST_SUCCEEDED') continue;

      const pts = json.Results.series[0].data; // newest first
      if (pts.length < 13) continue;

      // YoY % for latest data point
      const curr = parseFloat(pts[0].value);
      const yr0  = parseFloat(pts[12].value);  // same month last year
      const yoy  = ((curr - yr0) / yr0) * 100;

      // YoY % for previous month (trend comparison)
      let prevYoy  = null;
      let delta    = null;
      if (pts.length >= 14) {
        const prev = parseFloat(pts[1].value);
        const yr1  = parseFloat(pts[13].value);
        prevYoy    = ((prev - yr1) / yr1) * 100;
        delta      = yoy - prevYoy;
      }

      results[s.id] = {
        yoy:   yoy.toFixed(1),
        delta: delta !== null ? delta.toFixed(2) : null,
        date:  `${pts[0].periodName} ${pts[0].year}`,
      };
    }
  } catch {
    // BLS failed — still try Fed below before giving up.
  }

  // Fed funds rate (FRED) — independent of BLS so one failing doesn't sink the other
  const fed = await fetchFedRate();
  if (fed) results.fed = fed;

  // Upcoming release calendar (FRED) — next CPI / PPI / jobs dates
  const calendar = await fetchCalendar();
  if (calendar) results.calendar = calendar;

  return Object.keys(results).length > 0 ? results : null;
}

/* ── Upcoming release dates (FRED) ── */
// FRED release IDs: 10 = CPI, 46 = PPI, 50 = Employment Situation (NFP)
const RELEASES = [
  { key: 'cpi',  id: 10, name: 'CPI & Core CPI', icon: 'fa-receipt' },
  { key: 'ppi',  id: 46, name: 'PPI',            icon: 'fa-industry' },
  { key: 'jobs', id: 50, name: 'Jobs Report',    icon: 'fa-briefcase' },
];

async function fetchCalendar() {
  const today = new Date().toISOString().slice(0, 10);
  const out   = [];

  try {
    for (const r of RELEASES) {
      const url = 'https://api.stlouisfed.org/fred/release/dates'
        + `?release_id=${r.id}&api_key=${FRED_KEY}&file_type=json`
        + `&include_release_dates_with_no_data=true&sort_order=asc`
        + `&realtime_start=${today}&limit=6`;

      const res = await fetch(url);
      if (!res.ok) continue;
      const dates = ((await res.json()).release_dates || []).map(d => d.date);
      const next  = dates.find(d => d >= today); // first upcoming date
      if (next) out.push({ name: r.name, icon: r.icon, date: next });
    }
  } catch {
    return null;
  }

  out.sort((a, b) => a.date.localeCompare(b.date));
  return out.length ? out : null;
}

/* ── Fed funds target range (FRED) ── */
async function fetchFedRate() {
  const base   = 'https://api.stlouisfed.org/fred/series/observations';
  // ~2 years of daily points: enough to find the last rate change
  const common = `&api_key=${FRED_KEY}&file_type=json&sort_order=desc&limit=750`;

  try {
    const [upRes, loRes] = await Promise.all([
      fetch(`${base}?series_id=DFEDTARU${common}`),
      fetch(`${base}?series_id=DFEDTARL${common}`),
    ]);
    if (!upRes.ok || !loRes.ok) return null;

    const up = (await upRes.json()).observations || [];
    const lo = (await loRes.json()).observations || [];
    const upObs = up.filter(o => o.value !== '.');
    const loObs = lo.filter(o => o.value !== '.');
    if (!upObs.length || !loObs.length) return null;

    const upper = parseFloat(upObs[0].value);
    const lower = parseFloat(loObs[0].value);
    if (Number.isNaN(upper) || Number.isNaN(lower)) return null;

    // Walk back through the daily series to find the last time it changed
    let since = upObs[upObs.length - 1].date;
    for (let i = 1; i < upObs.length; i++) {
      if (parseFloat(upObs[i].value) !== upper) {
        since = upObs[i - 1].date; // first day at the current level
        break;
      }
    }

    return { range: `${lower.toFixed(2)}–${upper.toFixed(2)}%`, since };
  } catch {
    return null;
  }
}

/* ── Render ── */
function renderAll(data, fromCache) {
  const signals = [];

  SERIES.forEach(s => {
    const d = data[s.id];
    if (!d) return;

    const valEl   = document.getElementById(s.valueId);
    const dateEl  = document.getElementById(s.dateId);
    const trendEl = document.getElementById(s.trendId);

    if (valEl) {
      valEl.classList.remove('loading');
      valEl.textContent = d.yoy + '%';
    }
    if (dateEl) dateEl.textContent = d.date;

    // Rules engine: classify this reading and show the call on the card
    const c = classifyInflation(d.yoy, d.delta);
    signals.push({ score: c.score, weight: s.weight });
    const interpEl = document.getElementById(s.interpId);
    if (interpEl) {
      interpEl.className = `data-interp interp-${c.tone}`;
      interpEl.innerHTML = `<span class="interp-label">${c.label}</span><span class="interp-note">${c.note}</span>`;
    }

    if (trendEl && d.delta !== null) {
      const delta   = parseFloat(d.delta);
      const abs     = Math.abs(delta);
      const sign    = delta > 0 ? '+' : '';

      if (abs < 0.05) {
        trendEl.innerHTML =
          '<span class="trend-flat"><i class="fas fa-minus"></i> flat</span>';
      } else if (delta > 0) {
        // Rising inflation → hawkish signal → shown in red
        trendEl.innerHTML =
          `<span class="trend-up"><i class="fas fa-arrow-trend-up"></i> ${sign}${d.delta}pp</span>`;
      } else {
        // Cooling inflation → dovish signal → shown in green
        trendEl.innerHTML =
          `<span class="trend-down"><i class="fas fa-arrow-trend-down"></i> ${d.delta}pp</span>`;
      }
    }
  });

  // Fed funds rate — live range + "since" date, or graceful fallback
  renderFed(data.fed || FED_FALLBACK);

  // Overall macro-bias rollup banner (only if we have at least one reading)
  const bias = signals.length ? rollup(signals) : null;
  if (bias) renderBias(bias);

  // Upcoming release calendar
  renderCalendar(data.calendar);

  // Trade-the-release playbook (current bias + next scheduled event)
  renderPlaybook(bias, data.calendar);

  // Timestamp
  const stamp = document.getElementById('econ-last-updated');
  if (stamp) {
    if (fromCache) {
      stamp.textContent = 'Data from local cache';
    } else {
      const now = new Date();
      stamp.textContent = `Updated ${now.toLocaleString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })}`;
    }
  }
}

function renderFed(fed) {
  const valEl  = document.getElementById('econ-fed-value');
  const dateEl = document.getElementById('econ-fed-date');
  if (valEl) {
    valEl.classList.remove('loading');
    valEl.textContent = fed.range;
  }
  if (dateEl) {
    dateEl.textContent = fed.since
      ? `Target Range · since ${formatMonthYear(fed.since)}`
      : 'Target Range';
  }

  // Policy backdrop badge (Restrictive / Neutral / Accommodative)
  const ctxEl = document.getElementById('econ-fed-interp');
  const ctx   = fedContext(fed.range);
  if (ctxEl && ctx) {
    ctxEl.className = `data-interp interp-${ctx.tone}`;
    ctxEl.innerHTML = `<span class="interp-label">${ctx.label}</span><span class="interp-note">Policy stance vs neutral rate</span>`;
  }
}

// Macro-bias banner at the top of the indicators panel
function renderBias(b) {
  const el = document.getElementById('econ-bias-banner');
  if (!el) return;
  el.className = `econ-bias-banner bias-${b.tone}`;
  el.innerHTML =
    `<span class="econ-bias-pill">${b.label}</span>` +
    `<span class="econ-bias-note">${b.note}</span>`;
}

// Upcoming-release calendar with live countdowns
function renderCalendar(items) {
  const wrap = document.getElementById('econ-calendar');
  if (!wrap) return;
  if (!items || !items.length) {
    wrap.innerHTML = '<p class="econ-cal-empty">Upcoming release dates are unavailable right now.</p>';
    return;
  }
  wrap.innerHTML = items.map(it => {
    const days = daysUntil(it.date);
    const soon = days <= 2 ? ' soon' : '';
    return `<div class="econ-cal-card">
        <span class="econ-cal-icon"><i class="fas ${it.icon}"></i></span>
        <div class="econ-cal-body">
          <span class="econ-cal-name">${it.name}</span>
          <span class="econ-cal-date">${formatFullDate(it.date)}</span>
        </div>
        <span class="econ-cal-countdown${soon}">${countdownLabel(days)}</span>
      </div>`;
  }).join('');
}

/* ──────────────────────────────────────────────────────────────
   PLAYBOOK  (Stage 4)
   Turns the current bias + the next scheduled release into a concrete
   game plan. Tactics adapt to direction and event proximity.
   ────────────────────────────────────────────────────────────── */
function generatePlaybook(bias, calendar) {
  const tone = bias ? bias.tone : 'neutral';
  const next = (calendar && calendar.length) ? calendar[0] : null;
  const days = next ? daysUntil(next.date) : null;
  const t    = PROFILE.ticker;

  // Headline ties the backdrop to the next event
  const toneWord = { bearish: 'bearish', bullish: 'bullish', neutral: 'mixed' }[tone];
  const headline = next
    ? `${next.name} drops ${countdownLabel(days).toLowerCase()}, and the macro backdrop is ${toneWord}. Here is the plan.`
    : `Macro backdrop is ${toneWord}. Here is the plan.`;

  const tactics = [];

  // 1) Event-proximity tactic
  if (days !== null && days <= 5) {
    tactics.push({ icon: 'fa-compress', text:
      `High-impact data within ${days} day${days === 1 ? '' : 's'}. Cut position size 50-70% and expect implied volatility to bid into the print.` });
  } else if (next) {
    tactics.push({ icon: 'fa-calendar-check', text:
      `No binary event for ${days} days. Size normally, but mark the ${next.name} date so it does not catch you positioned wrong.` });
  }

  // 2) Direction tactic, driven by the bias
  if (tone === 'bearish') {
    tactics.push({ icon: 'fa-arrow-trend-down', text:
      `Backdrop favors downside for ${t}. Fade knee-jerk rallies that stall at VWAP or the prior-day high, and lean toward put structures.` });
  } else if (tone === 'bullish') {
    tactics.push({ icon: 'fa-arrow-trend-up', text:
      `Backdrop favors upside for ${t}. Treat dips into support as buyable, and lean toward call structures.` });
  } else {
    tactics.push({ icon: 'fa-arrows-left-right', text:
      `Macro is not the driver right now. Trade the technicals and let the print set direction.` });
  }

  // 3) Volatility and 4) confirmation tactics (always on)
  tactics.push({ icon: 'fa-wave-square', text:
    `Check the weekly ${t} straddle for the implied move before the release, then play the volatility crush after it prints.` });
  tactics.push({ icon: 'fa-hourglass-half', text:
    `Let the first 15-minute candle close before entering. That filters out the algorithmic whipsaw.` });

  return { tone, headline, tactics };
}

function renderPlaybook(bias, calendar) {
  const headEl = document.getElementById('econ-playbook-headline');
  const listEl = document.getElementById('econ-playbook');
  if (!listEl) return;

  const p = generatePlaybook(bias, calendar);
  if (headEl) {
    headEl.className = `playbook-headline tone-${p.tone}`;
    headEl.textContent = p.headline;
  }
  listEl.innerHTML = p.tactics.map(t =>
    `<li><span class="playbook-icon"><i class="fas ${t.icon}"></i></span><span>${t.text}</span></li>`
  ).join('');
}

// Whole-day difference between an ISO date and today
function daysUntil(iso) {
  const target = new Date(iso + 'T00:00:00');
  const now    = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target - now) / 86400000);
}

function countdownLabel(days) {
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `in ${days} days`;
}

// "2026-06-10" → "Wed, Jun 10"
function formatFullDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// "2026-05-07" → "May 2026"
function formatMonthYear(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function renderError() {
  SERIES.forEach(s => {
    const valEl  = document.getElementById(s.valueId);
    const dateEl = document.getElementById(s.dateId);
    if (valEl)  { valEl.classList.remove('loading'); valEl.textContent = 'N/A'; }
    if (dateEl) dateEl.textContent = 'Unavailable';
  });
  // Fed rate has its own source — show the fallback rather than N/A
  renderFed(FED_FALLBACK);
  // Neutralise the bias banner rather than leaving it on "Analyzing…"
  const banner = document.getElementById('econ-bias-banner');
  if (banner) {
    banner.className = 'econ-bias-banner bias-neutral';
    banner.innerHTML = '<span class="econ-bias-pill">Backdrop unavailable</span>' +
      '<span class="econ-bias-note">Live macro data could not be loaded right now.</span>';
  }
  renderCalendar(null);
  const pbHead = document.getElementById('econ-playbook-headline');
  if (pbHead) { pbHead.className = 'playbook-headline tone-neutral'; pbHead.textContent = 'Playbook unavailable until live data loads.'; }
  const pbList = document.getElementById('econ-playbook');
  if (pbList) pbList.innerHTML = '';
  const stamp = document.getElementById('econ-last-updated');
  if (stamp) stamp.textContent = 'Data unavailable -  check BLS API';
}

/* ── Cache helpers ── */
function getCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (Date.now() - obj.ts > CACHE_TTL) return null;
    return obj.data;
  } catch { return null; }
}

function setCache(data) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch { /* storage full */ }
}

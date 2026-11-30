// econ-engine.js — Macro rules engine for BCS guide pages.
//
// Drop-in usage on any ticker's economic guide page:
//   import { initEconMonitor } from '/assets/js/econ-engine.js';
//   initEconMonitor({ ticker: 'NVDA', sensitivity: 'high-beta-growth' });
//
// The host page must include the standard indicator card markup and the
// econ-calendar / econ-playbook / econ-bias-banner element IDs.
// See pages/guides/spy-economic-data.html as the reference implementation.

// Macro data is proxied through the Flask backend (BLS + FRED) to avoid CORS
// and keep API keys server-side.
// Rate: GET /api/fred/rate  → { range, since }
// Calendar: GET /api/fred/calendar → { releases: [{name, icon, date}] }
const FLASK_BASE = 'https://api.bluechipsignals.online';

/* ── Constants ────────────────────────────────────────────────── */

const CACHE_VERSION = 'v8';
const CACHE_TTL     = 12 * 60 * 60 * 1000; // 12 hours

const FED_FALLBACK = { range: '3.50–3.75%', since: '2026-06-17' };

// BLS series → card IDs + rollup weights.
// Core CPI ×3 (what the Fed targets), Headline ×2, PPI ×1 (leading, noisy).
// Mini-graph target lines (Hamza 2026-11-30, Dots + Target). CPI and Core CPI
// measure against the Fed's 2% target. PPI has no target, so its line is
// the 12-month average of its own history, labelled as such. The Fed rate
// measures against the FOMC longer-run neutral rate (~3%).
const MINI_GRAPH_TARGETS = { cpi: 2, core: 2, ppi: 'avg', fed: 3 };

const SERIES = [
  { id: 'CUUR0000SA0',    key: 'cpi',  valueId: 'econ-cpi-value',  dateId: 'econ-cpi-date',  trendId: 'econ-cpi-trend',  interpId: 'econ-cpi-interp',  graphId: 'econ-cpi-graph',  weight: 2 },
  { id: 'CUUR0000SA0L1E', key: 'core', valueId: 'econ-core-value', dateId: 'econ-core-date', trendId: 'econ-core-trend', interpId: 'econ-core-interp', graphId: 'econ-core-graph', weight: 3 },
  { id: 'WPSFD4',         key: 'ppi',  valueId: 'econ-ppi-value',  dateId: 'econ-ppi-date',  trendId: 'econ-ppi-trend',  interpId: 'econ-ppi-interp',  graphId: 'econ-ppi-graph',  weight: 1 },
];

// FRED release IDs for the economic calendar.
const RELEASES = [
  { key: 'cpi',  id: 10, name: 'CPI & Core CPI', icon: 'fa-receipt'  },
  { key: 'ppi',  id: 46, name: 'PPI',            icon: 'fa-industry' },
  { key: 'jobs', id: 50, name: 'Jobs Report',    icon: 'fa-briefcase' },
];

/* ── Profile system ────────────────────────────────────────────
   Pass { ticker, sensitivity } to initEconMonitor().
   sensitivity controls how sharply the rules engine reacts to a
   given reading — high-beta tickers get amplified headwind language.
   Possible values: 'broad-index' | 'high-beta-growth' | 'defensive'
   ─────────────────────────────────────────────────────────────── */
const SENSITIVITY_WEIGHTS = {
  'broad-index':      { rollupBearish: 2,  rollupBullish: -2  },
  'high-beta-growth': { rollupBearish: 1,  rollupBullish: -1  }, // triggers earlier
  'defensive':        { rollupBearish: 4,  rollupBullish: -4  }, // triggers later
};

/* ── Public API ─────────────────────────────────────────────── */

export function initEconMonitor(profile = {}) {
  const config = {
    ticker:      profile.ticker      || 'SPY',
    sensitivity: profile.sensitivity || 'broad-index',
    cacheKey:    `bcs_econ_${profile.ticker || 'spy'}_${CACHE_VERSION}`,
  };

  const boot = async () => {
    const cached = getCache(config.cacheKey);
    if (cached && isComplete(cached)) {
      renderAll(cached, true, config);
      return;
    }

    const data = await fetchAll();
    if (data && isComplete(data)) {
      setCache(config.cacheKey, data);
      renderAll(data, false, config);
    } else if (data) {
      renderAll(data, false, config);
    } else {
      renderError(config);
    }
  };

  // Lazy-loaded modules may run after DOMContentLoaded — run immediately when ready.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { void boot(); });
  } else {
    void boot();
  }
}

/* ── Fetch ──────────────────────────────────────────────────── */

async function fetchAll() {
  const results = {};

  try {
    const res = await fetch(`${FLASK_BASE}/api/econ/inflation`);
    if (res.ok) {
      const json = await res.json();
      if (json.series) Object.assign(results, json.series);
    }
  } catch { /* inflation proxy failed — fed/calendar may still load */ }

  const fed = await fetchFedRate();
  if (fed) results.fed = fed;

  const calendar = await fetchCalendar();
  if (calendar) results.calendar = calendar;

  return Object.keys(results).length > 0 ? results : null;
}

async function fetchFedRate() {
  try {
    const res = await fetch(`${FLASK_BASE}/api/fred/rate`);
    if (!res.ok) return null;
    const json = await res.json();
    if (json.error) return null;
    return { range: json.range, since: json.since, history: json.history };
  } catch { return null; }
}

async function fetchCalendar() {
  try {
    const res = await fetch(`${FLASK_BASE}/api/fred/calendar`);
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.releases || !json.releases.length) return null;
    return json.releases;
  } catch { return null; }
}

/* ── Rules engine ───────────────────────────────────────────── */

// level (vs 2% target) × direction (MoM change in Y/Y) → score + label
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

function classifyInflation(yoyStr, deltaStr) {
  const v     = parseFloat(yoyStr);
  const level = v < 2.5 ? 'cool' : v <= 3.0 ? 'inline' : 'hot';
  let   dir   = 'flat';
  if (deltaStr !== null && deltaStr !== undefined) {
    const d = parseFloat(deltaStr);
    if (d > 0.1) dir = 'accel'; else if (d < -0.1) dir = 'cooling';
  }
  return INFLATION_MATRIX[`${level}_${dir}`] || INFLATION_MATRIX.inline_flat;
}

function fedContext(range) {
  const m = /([\d.]+)[^\d]+([\d.]+)/.exec(range || '');
  if (!m) return null;
  const mid = (parseFloat(m[1]) + parseFloat(m[2])) / 2;
  if (mid > 3.25)  return { tone: 'bearish', label: 'Restrictive'   };
  if (mid >= 2.25) return { tone: 'neutral', label: 'Neutral'       };
  return               { tone: 'bullish', label: 'Accommodative' };
}

function rollup(signals, ticker, sensitivity) {
  const w   = SENSITIVITY_WEIGHTS[sensitivity] || SENSITIVITY_WEIGHTS['broad-index'];
  const sum = signals.reduce((acc, s) => acc + s.score * s.weight, 0);

  if (sum >= w.rollupBearish) {
    return { tone: 'bearish', label: `Bearish for ${ticker}`,
      note: `Inflation is running above the Fed's 2% target, which keeps rate cuts on hold and pressures ${ticker}. Trade defensively into data.` };
  }
  if (sum <= w.rollupBullish) {
    return { tone: 'bullish', label: `Bullish for ${ticker}`,
      note: `Inflation is at or near target and cooling, opening the door to rate cuts. That backdrop supports ${ticker}.` };
  }
  return { tone: 'neutral', label: `Neutral for ${ticker}`,
    note: `Inflation signals are mixed. Macro isn't the main driver for ${ticker} right now — lean on technicals.` };
}

function generatePlaybook(bias, calendar, ticker) {
  const tone     = bias ? bias.tone : 'neutral';
  const next     = calendar && calendar.length ? calendar[0] : null;
  const days     = next ? daysUntil(next.date) : null;
  const toneWord = { bearish: 'bearish', bullish: 'bullish', neutral: 'mixed' }[tone];
  const headline = next
    ? `${next.name} drops ${countdownLabel(days).toLowerCase()}, and the macro backdrop is ${toneWord}. Here is the plan.`
    : `Macro backdrop is ${toneWord}. Here is the plan.`;

  const tactics = [];

  if (days !== null && days <= 5) {
    tactics.push({ icon: 'fa-compress', text:
      `High-impact data within ${days} day${days === 1 ? '' : 's'}. Cut position size 50–70% and expect implied volatility to bid into the print.` });
  } else if (next) {
    tactics.push({ icon: 'fa-calendar-check', text:
      `No binary event for ${days} days. Size normally, but mark the ${next.name} date so it does not catch you positioned wrong.` });
  }

  if (tone === 'bearish') {
    tactics.push({ icon: 'fa-arrow-trend-down', text:
      `Backdrop favors downside for ${ticker}. Fade knee-jerk rallies that stall at VWAP or the prior-day high, and lean toward put structures.` });
  } else if (tone === 'bullish') {
    tactics.push({ icon: 'fa-arrow-trend-up', text:
      `Backdrop favors upside for ${ticker}. Treat dips into support as buyable, and lean toward call structures.` });
  } else {
    tactics.push({ icon: 'fa-arrows-left-right', text:
      `Macro is not the driver right now. Trade the technicals and let the print set direction.` });
  }

  tactics.push({ icon: 'fa-wave-square', text:
    `Check the weekly ${ticker} straddle for the implied move before the release, then play the volatility crush after it prints.` });
  tactics.push({ icon: 'fa-hourglass-half', text:
    `Let the first 15-minute candle close before entering. That filters out the algorithmic whipsaw.` });

  return { tone, headline, tactics };
}

/* ── Render ─────────────────────────────────────────────────── */

export function isComplete(data) {
  // A cache entry from before the history field existed has the series
  // IDs but no history; it must not count as complete or the graphs
  // never render (sessionStorage survives a hard refresh).
  return SERIES.every(s => data[s.id] && Array.isArray(data[s.id].history) && data[s.id].history.length >= 2)
    && (!data.fed || (Array.isArray(data.fed.history) && data.fed.history.length >= 2));
}


/* ── Mini graph: dots + target line (Hamza 2026-11-30, mockup #4) ───────
   history: [{label, yoy}, ...] oldest-first (up to 12 prints).
   target: a number (draw a dashed line there), or 'avg' (dashed line at
   the history mean, labelled as the 12-month average), or null (no line).
   Returns an SVG string. Pure: no DOM access, so node tests can import it.
   Dots are r 2.6, the latest dot is gold and r 3.6. Each dot carries a
   <title> with its month and value (native hover/tap tooltip). The target
   label is drawn at a readable size, not the mockup's 8px. */
export function miniGraphSvg(history, target, label) {
  const W = 260, H = 52, PL = 4, PR = 4, PT = 6, PB = 6;
  const pts = (history || []).filter(p => typeof p.yoy === 'number' && Number.isFinite(p.yoy));
  if (pts.length < 2) return '';
  const vals = pts.map(p => p.yoy);
  let tVal = null, tLabel = '';
  if (typeof target === 'number') { tVal = target; tLabel = label || (target + '%'); }
  else if (target === 'avg') { tVal = vals.reduce((a, b) => a + b, 0) / vals.length; tLabel = '12m avg'; }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (tVal !== null) { lo = Math.min(lo, tVal); hi = Math.max(hi, tVal); }
  if (hi - lo < 0.5) { hi += 0.25; lo -= 0.25; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const x = i => PL + (i * (W - PL - PR)) / (pts.length - 1);
  const y = v => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.yoy).toFixed(1)).join(' ');
  const dots = pts.map((p, i) => {
    const last = i === pts.length - 1;
    const r = last ? 3.6 : 2.6;
    const fill = last ? '#c9b037' : 'rgba(255,255,255,0.55)';
    return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.yoy).toFixed(1) + '" r="' + r + '" fill="' + fill + '"><title>' + p.label + ': ' + p.yoy + '%</title></circle>';
  }).join('');
  let targetSvg = '';
  if (tVal !== null) {
    const ty = y(tVal).toFixed(1);
    targetSvg = '<line x1="' + PL + '" y1="' + ty + '" x2="' + (W - PR) + '" y2="' + ty + '" stroke="rgba(201,176,55,0.55)" stroke-width="1" stroke-dasharray="4 3" />'
      + '<text x="' + (W - PR) + '" y="' + (parseFloat(ty) - 4).toFixed(1) + '" text-anchor="end" font-size="9" fill="rgba(201,176,55,0.85)">' + tLabel + '</text>';
  }
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" preserveAspectRatio="none" role="img" aria-label="12-month history">'
    + targetSvg
    + '<path d="' + line + '" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />'
    + dots + '</svg>';
}

function renderMiniGraph(el, history, target, label) {
  if (!el) return;
  el.innerHTML = miniGraphSvg(history, target, label);
}

function renderAll(data, fromCache, config) {
  const signals = [];

  SERIES.forEach(s => {
    const d = data[s.id];
    if (!d) {
      const valEl  = document.getElementById(s.valueId);
      const dateEl = document.getElementById(s.dateId);
      if (valEl)  { valEl.classList.remove('loading'); valEl.textContent = 'N/A'; }
      if (dateEl) dateEl.textContent = 'Unavailable';
      return;
    }

    const valEl   = document.getElementById(s.valueId);
    const dateEl  = document.getElementById(s.dateId);
    const trendEl = document.getElementById(s.trendId);

    if (valEl)  { valEl.classList.remove('loading'); valEl.textContent = d.yoy + '%'; }
    if (dateEl)  dateEl.textContent = d.date;
    renderMiniGraph(document.getElementById(s.graphId), d.history, MINI_GRAPH_TARGETS[s.key], s.key === 'ppi' ? '12m avg' : '2% target');

    const c = classifyInflation(d.yoy, d.delta);
    signals.push({ score: c.score, weight: s.weight });

    const interpEl = document.getElementById(s.interpId);
    if (interpEl) {
      interpEl.className = `data-interp interp-${c.tone}`;
      interpEl.innerHTML = `<span class="interp-label">${c.label}</span><span class="interp-note">${c.note}</span>`;
    }

    if (trendEl && d.delta !== null) {
      const delta = parseFloat(d.delta);
      const abs   = Math.abs(delta);
      const sign  = delta > 0 ? '+' : '';
      if (abs < 0.05) {
        trendEl.innerHTML = '<span class="trend-flat"><i class="fas fa-minus"></i> flat</span>';
      } else if (delta > 0) {
        trendEl.innerHTML = `<span class="trend-up"><i class="fas fa-arrow-trend-up"></i> ${sign}${d.delta}pp</span>`;
      } else {
        trendEl.innerHTML = `<span class="trend-down"><i class="fas fa-arrow-trend-down"></i> ${d.delta}pp</span>`;
      }
    }
  });

  renderFed(data.fed || FED_FALLBACK);

  const bias = signals.length ? rollup(signals, config.ticker, config.sensitivity) : null;
  if (bias) renderBias(bias);

  renderCalendar(data.calendar);
  renderPlaybook(bias, data.calendar, config.ticker);

  const stamp = document.getElementById('econ-last-updated');
  if (stamp) {
    stamp.textContent = fromCache ? 'Data from local cache' : `Updated ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
  }
}

function renderFed(fed) {
  const valEl  = document.getElementById('econ-fed-value');
  const dateEl = document.getElementById('econ-fed-date');
  const bounds = String(fed.range || '').match(/([\d.]+)\s*[–-]\s*([\d.]+)%/);
  const displayRate = bounds
    ? `${((Number(bounds[1]) + Number(bounds[2])) / 2).toFixed(2)}%`
    : fed.range;
  if (valEl)  { valEl.classList.remove('loading'); valEl.textContent = displayRate; }
  if (dateEl) dateEl.textContent = 'Current midpoint';
  renderMiniGraph(document.getElementById('econ-fed-graph'), fed.history, MINI_GRAPH_TARGETS.fed, 'neutral');

  const ctxEl = document.getElementById('econ-fed-interp');
  const ctx   = fedContext(fed.range);
  if (ctxEl && ctx) {
    ctxEl.className = `data-interp interp-${ctx.tone}`;
    ctxEl.innerHTML = `<span class="interp-label">${ctx.label}</span><span class="interp-note">Policy stance vs neutral rate</span>`;
  }
}

function renderBias(b) {
  const el = document.getElementById('econ-bias-banner');
  if (!el) return;
  el.className = `econ-bias-banner bias-${b.tone}`;
  el.innerHTML = `<span class="econ-bias-pill">${b.label}</span><span class="econ-bias-note">${b.note}</span>`;
}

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

function renderPlaybook(bias, calendar, ticker) {
  const headEl = document.getElementById('econ-playbook-headline');
  const listEl = document.getElementById('econ-playbook');
  if (!listEl) return;
  const p = generatePlaybook(bias, calendar, ticker);
  if (headEl) { headEl.className = `playbook-headline tone-${p.tone}`; headEl.textContent = p.headline; }
  listEl.innerHTML = p.tactics.map(t =>
    `<li><span class="playbook-icon"><i class="fas ${t.icon}"></i></span><span>${t.text}</span></li>`
  ).join('');
}

function renderError(config) {
  SERIES.forEach(s => {
    const valEl  = document.getElementById(s.valueId);
    const dateEl = document.getElementById(s.dateId);
    if (valEl)  { valEl.classList.remove('loading'); valEl.textContent = 'N/A'; }
    if (dateEl) dateEl.textContent = 'Unavailable';
  });
  renderFed(FED_FALLBACK);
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
  if (stamp) stamp.textContent = 'Data unavailable — check BLS API';
}

/* ── Helpers ────────────────────────────────────────────────── */

function daysUntil(iso) {
  const target = new Date(iso + 'T00:00:00');
  const now    = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((target - now) / 86400000);
}

function countdownLabel(days) {
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `in ${days} days`;
}

function formatFullDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatMonthYear(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function getCache(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (Date.now() - obj.ts > CACHE_TTL) return null;
    return obj.data;
  } catch { return null; }
}

function setCache(key, data) {
  try { sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data })); } catch { /* storage full */ }
}

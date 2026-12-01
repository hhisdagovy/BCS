// Pure render helpers for the Unusual Activity Monitor member dashboard.
// No DOM access, no imports: safe to unit test in Node.
// Copy style: short declarative sentences, no em dashes, numbers over adjectives.

export function fmtPrice(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "\u2014";
  return "$" + Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtSigned(n, decimals, suffix) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "\u2014";
  const v = Number(n);
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return sign + Math.abs(v).toFixed(decimals) + (suffix || "");
}

export function fmtCompact(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "\u2014";
  const v = Number(n);
  const abs = Math.abs(v);
  if (abs >= 1e9) return (v / 1e9).toFixed(1) + "B";
  if (abs >= 1e6) return (v / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return (v / 1e3).toFixed(1) + "K";
  return String(Math.round(v));
}

export function fmtMarketCap(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "\u2014";
  return "$" + fmtCompact(n);
}

export function valueClass(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "";
  const v = Number(n);
  return v > 0 ? "dp-up" : v < 0 ? "dp-down" : "";
}

export function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

export function sparklineSVG(values, w, h) {
  w = w || 96;
  h = h || 28;
  if (!values || values.length < 2) return "";
  const nums = values.map(Number).filter(function (v) { return Number.isFinite(v); });
  if (nums.length < 2) return "";
  const min = Math.min.apply(null, nums);
  const max = Math.max.apply(null, nums);
  const span = max - min || 1;
  const step = (w - 4) / (nums.length - 1);
  const pts = nums
    .map(function (v, i) {
      const x = (2 + i * step).toFixed(1);
      const y = (h - 3 - ((v - min) / span) * (h - 6)).toFixed(1);
      return x + "," + y;
    })
    .join(" ");
  const area = "2," + h + " " + pts + " " + (w - 2) + "," + h;
  return (
    '<svg class="dp-spark" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true">' +
    '<polygon points="' + area + '" class="dp-spark-fill"/>' +
    '<polyline points="' + pts + '" class="dp-spark-line"/></svg>'
  );
}

export function hasTopMoverTrend(payload) {
  const t = payload && payload.top_mover_trend;
  if (!t || typeof t.symbol !== "string" || !t.symbol) return false;
  if (t.activity_pct === null || t.activity_pct === undefined || !Number.isFinite(Number(t.activity_pct))) return false;
  if (!Array.isArray(t.dark_shares)) return false;
  const nums = t.dark_shares.map(Number).filter(function (v) { return Number.isFinite(v); });
  return nums.length >= 2;
}

// Full-width header chart band for the top mover's dark-shares series.
// Returns "" when the trend is missing or invalid, never a placeholder
// chart. The callout sits on the peak point, offset so it never covers
// the dot or runs off the top edge. The SVG stretches to the container
// width, so the callout and dot are HTML positioned by percentage.
export function trendBandSVG(trend) {
  if (!hasTopMoverTrend({ top_mover_trend: trend })) return "";
  const nums = trend.dark_shares.map(Number).filter(function (v) { return Number.isFinite(v); });
  const w = 640;
  const h = 72;
  const min = Math.min.apply(null, nums);
  const max = Math.max.apply(null, nums);
  const span = max - min || 1;
  const step = (w - 4) / (nums.length - 1);
  const pts = nums
    .map(function (v, i) {
      const x = (2 + i * step).toFixed(1);
      const y = (h - 3 - ((v - min) / span) * (h - 6)).toFixed(1);
      return x + "," + y;
    })
    .join(" ");
  const area = "2," + h + " " + pts + " " + (w - 2) + "," + h;
  let peak = 0;
  nums.forEach(function (v, i) { if (v > nums[peak]) peak = i; });
  const peakXPct = (((2 + peak * step) / w) * 100).toFixed(1);
  const peakYPct = ((h - 3 - ((nums[peak] - min) / span) * (h - 6)) / h * 100).toFixed(1);
  const calloutTopPct = Math.min(Math.max(Number(peakYPct), 10), 88).toFixed(1);
  const callout = escapeHTML(trend.symbol) + " " + fmtSigned(trend.activity_pct, 0, "%");
  const before = Number(peakXPct) > 60;
  const calloutStyle = before
    ? "left:calc(" + peakXPct + "% - 10px);top:" + calloutTopPct + "%;transform:translate(-100%, -50%)"
    : "left:calc(" + peakXPct + "% + 10px);top:" + calloutTopPct + "%;transform:translateY(-50%)";
  return (
    '<svg class="dp-trend-svg" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<polygon points="' + area + '" class="dp-trend-fill"/>' +
    '<polyline points="' + pts + '" class="dp-trend-line" vector-effect="non-scaling-stroke"/></svg>' +
    '<span class="dp-trend-dot" style="left:' + peakXPct + '%;top:' + peakYPct + '%"></span>' +
    '<span class="dp-trend-callout" style="' + calloutStyle + '">' + callout + "</span>"
  );
}

// Highest-activity ticker for the summary row. Ticker only, never a
// percentage: the chart-band callout already carries it.
export function summaryLeader(entries) {
  const ranked = sortEntries(
    (entries || []).filter(function (e) { return e.data && e.data.dark_pool_activity_pct != null; }),
    "dark_pool_activity_pct", "desc");
  return ranked.length ? ranked[0].symbol : "—";
}

function cellValue(entry, key) {
  if (key === "symbol") return entry.symbol;
  const d = entry.data || {};
  return d[key] === undefined ? null : d[key];
}

export function sortEntries(entries, key, dir) {
  const mult = dir === "asc" ? 1 : -1;
  return entries.slice().sort(function (a, b) {
    if (key === "symbol") {
      return (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0) * mult;
    }
    const av = cellValue(a, key);
    const bv = cellValue(b, key);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return (Number(av) - Number(bv)) * mult;
  });
}

export function rowHTML(symbol, d, rowAttrs, opts) {
  d = d || {};
  const buySell = opts && opts.buySell ? buySellCell(d, { bar: !!(opts && opts.buySellBar) }) : "";
  return (
    "<tr" + (rowAttrs || "") + ">" +
    '<td class="dp-ticker">' + escapeHTML(symbol) + "</td>" +
    '<td class="dp-num dp-act"><span>' + fmtSigned(d.dark_pool_activity_pct, 2, "%") + '</span></td>' +
    buySell +
    '<td class="dp-num">' + fmtPrice(d.price) + "</td>" +
    '<td class="dp-num ' + valueClass(d.change_pct) + '">' + fmtSigned(d.change_pct, 2, "%") + "</td>" +
    '<td class="dp-num ' + valueClass(d.change_abs) + '">' + fmtSigned(d.change_abs, 2) + "</td>" +
    '<td class="dp-spark-cell">' + (sparklineSVG(d.sparkline) || '<span class="dp-missing">—</span>') + "</td>" +
    '<td class="dp-num">' + fmtCompact(d.dark_shares) + "</td>" +
    "</tr>"
  );
}

// Top n entries in one bucket by unusual activity, highest first.
// 'bluechip' is the 20 tracked symbols and passes the entries through
// unfiltered; large/mid/small filter on data.bucket. Null activity never
// ranks above a real number, it sinks in sortEntries.
export function bucketTop(entries, bucket, n) {
  const list = (entries || []).filter(function (e) {
    return bucket === 'bluechip' || (e && e.data && e.data.bucket === bucket);
  });
  return sortEntries(list, 'dark_pool_activity_pct', 'desc').slice(0, n);
}

// Largest |activity| among entries, sign-blind. 0 when nothing is finite.
export function maxAbsActivity(entries) {
  let max = 0;
  (entries || []).forEach(function (e) {
    const v = e && e.data ? Number(e.data.dark_pool_activity_pct) : NaN;
    if (Number.isFinite(v)) max = Math.max(max, Math.abs(v));
  });
  return max;
}

// Fill width for one row: |activity| as a percentage of the largest
// |activity| on display, 0 to 100 with one decimal. Null, missing, or
// a zero max never fills, never a fake bar.
export function fillPct(value, maxAbs) {
  const v = Number(value);
  const m = Number(maxAbs);
  if (!Number.isFinite(v) || !Number.isFinite(m) || m <= 0) return 0;
  return Math.min(100, Math.round((Math.abs(v) / m) * 1000) / 10);
}

// Buy/sell lean for one symbol-day, from the tick-rule split in the feed.
// The label names the dominant side with ITS share: a 6% buy prints
// "94% sell", never "6% sell", or the number reads as a small sell side
// when the pressure is almost all sell. The two-segment bar keeps the
// buy share as its green width, so the bar and the label never disagree
// about the split. Null or missing data never invents a lean, it renders
// an em dash.
export function buySellCell(d, opts) {
  const v = d ? d.dark_buy_pct : null;
  if (v === null || v === undefined || !Number.isFinite(Number(v))) {
    return '<td class="dp-num dp-buysell"><span class="dp-missing">—</span></td>';
  }
  const pct = Math.max(0, Math.min(100, Number(v)));
  const lean = pct > 50 ? "buy" : pct < 50 ? "sell" : "even";
  const cls = pct > 50 ? "dp-up" : pct < 50 ? "dp-down" : "";
  const shown = lean === "sell" ? 100 - pct : pct;
  const bar = opts && opts.bar
    ? '<span class="dp-buysell-bar" aria-hidden="true">'
      + '<span class="dp-buysell-buy" style="width:' + pct.toFixed(1) + '%"></span></span>'
    : "";
  return '<td class="dp-num dp-buysell">' + bar
    + '<span class="dp-buysell-label ' + cls + '">' + shown.toFixed(0) + "% " + lean + "</span></td>";
}

export function tableBodyHTML(entries, opts) {
  const fill = !!(opts && opts.fill);
  const buySell = !!(opts && opts.buySell);
  const maxAbs = fill ? maxAbsActivity(entries) : 0;
  return entries
    .map(function (e) {
      const buyOpts = buySell ? { buySell: true, buySellBar: !!(opts && opts.buySellBar) } : undefined;
      if (!fill) return rowHTML(e.symbol, e.data, "", buyOpts);
      const act = e.data ? e.data.dark_pool_activity_pct : null;
      const pct = fillPct(act, maxAbs);
      if (pct <= 0) return rowHTML(e.symbol, e.data, "", buyOpts);
      const tone = Number(act) > 0 ? "up" : "down";
      return rowHTML(e.symbol, e.data,
        ' class="dp-fill-row dp-fill-' + tone + '" style="--dp-fill:' + pct + '%"', buyOpts);
    })
    .join("");
}

export function asOfLabel(payload) {
  if (!payload || !payload.symbols) return "";
  const dates = Object.keys(payload.symbols)
    .map(function (s) { return payload.symbols[s].as_of; })
    .filter(Boolean)
    .sort();
  if (!dates.length) return "";
  const latest = dates[dates.length - 1];
  const parts = latest.split("-");
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return months[Number(parts[1]) - 1] + " " + Number(parts[2]) + ", " + parts[0];
}

// Unknown capitalization stays in All caps; it is never treated as small cap.
function capMatches(d, cap) {
  if (!cap || cap === 'all') return true;
  const bucket = typeof d.bucket === 'string' ? d.bucket.toLowerCase() : '';
  if (bucket === 'large' || bucket === 'mid' || bucket === 'small') {
    return bucket === cap;
  }
  const mcap = d.market_cap == null ? NaN : Number(d.market_cap);
  if (!Number.isFinite(mcap) || mcap <= 0) return false;
  if (cap === 'large') return mcap >= 1e10;
  if (cap === 'mid') return mcap >= 2e9 && mcap < 1e10;
  return mcap < 2e9;
}

export function filterEntries(entries, filters = {}) {
  const query = String(filters.query || '').trim().toUpperCase();
  return entries.filter(function (entry) {
    const d = entry.data || {};
    if (query && !entry.symbol.toUpperCase().includes(query)) return false;
    if (!capMatches(d, filters.cap)) return false;
    if (filters.direction === 'gainers' && !(d.change_pct != null && Number(d.change_pct) > 0)) return false;
    if (filters.direction === 'losers' && !(d.change_pct != null && Number(d.change_pct) < 0)) return false;
    return true;
  });
}

export function capLabel(d) {
  const bucket = d && typeof d.bucket === 'string' ? d.bucket.toLowerCase() : '';
  if (bucket === 'large') return 'Large';
  if (bucket === 'mid') return 'Mid';
  if (bucket === 'small') return 'Small';
  return '—';
}

export function formatDateLabel(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '—';
  const [year, month, day] = isoDate.split('-');
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// Attach a lazily fetched history payload ({symbols: {SYM: [day, ...]}})
// to entries without mutating the inputs. Returns new entries.
export function attachHistory(entries, historyPayload) {
  const bySymbol = (historyPayload && historyPayload.symbols) || {};
  return entries.map(function (entry) {
    const history = Array.isArray(bySymbol[entry.symbol]) ? bySymbol[entry.symbol] : [];
    return { symbol: entry.symbol, data: Object.assign({}, entry.data, { history: history }) };
  });
}

// Sorted unique YYYY-MM-DD dates across all attached histories.
export function historyDates(entries) {
  const dates = {};
  entries.forEach(function (entry) {
    (Array.isArray(entry.data.history) ? entry.data.history : []).forEach(function (h) {
      if (h && /^\d{4}-\d{2}-\d{2}$/.test(h.date)) dates[h.date] = true;
    });
  });
  return Object.keys(dates).sort();
}

// One date's activity per symbol, cap filtered, ranked by activity desc.
// Symbols with no record on that date are left out, never invented.
export function dateEntries(entries, date, filters = {}) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const rows = [];
  entries.forEach(function (entry) {
    const d = entry.data || {};
    if (!capMatches(d, filters.cap)) return;
    const day = (Array.isArray(d.history) ? d.history : []).find(function (h) {
      return h && h.date === date;
    });
    if (!day || day.dark_shares == null || !Number.isFinite(Number(day.dark_shares))) return;
    rows.push({
      symbol: entry.symbol,
      bucket: typeof d.bucket === 'string' ? d.bucket.toLowerCase() : '',
      dark_shares: Number(day.dark_shares),
      dark_pool_activity_pct: day.dark_pool_activity_pct == null
        ? null : Number(day.dark_pool_activity_pct),
    });
  });
  return rows.sort(function (a, b) {
    if (a.dark_pool_activity_pct == null && b.dark_pool_activity_pct == null) return a.symbol.localeCompare(b.symbol);
    if (a.dark_pool_activity_pct == null) return 1;
    if (b.dark_pool_activity_pct == null) return -1;
    return b.dark_pool_activity_pct - a.dark_pool_activity_pct || a.symbol.localeCompare(b.symbol);
  });
}

export function dateBodyHTML(rows) {
  return rows.map(function (r) {
    return '<tr><td class="dp-ticker">' + escapeHTML(r.symbol) + '</td>'
      + '<td>' + capLabel({ bucket: r.bucket }) + '</td>'
      + '<td class="dp-num">' + fmtCompact(r.dark_shares) + '</td>'
      + '<td class="dp-num dp-act"><span>' + fmtSigned(r.dark_pool_activity_pct, 2, '%') + '</span></td></tr>';
  }).join('');
}

export function historyEntries(entries) {
  return entries.map(function (entry) {
    const history = (Array.isArray(entry.data.history) ? entry.data.history : [])
      .filter(h => h && /^\d{4}-\d{2}-\d{2}$/.test(h.date) && h.dark_shares != null && Number.isFinite(Number(h.dark_shares)))
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-5);
    if (history.length < 5) return null;
    const activity = history.map(h => h.dark_pool_activity_pct).filter(v => v != null && Number.isFinite(Number(v)));
    return { symbol: entry.symbol, history, shares: history.reduce((sum, h) => sum + Number(h.dark_shares), 0),
      activity: activity.length === 5 ? activity.reduce((sum, v) => sum + Number(v), 0) / 5 : null };
  }).filter(Boolean).sort((a, b) => b.shares - a.shares);
}

export function historyBodyHTML(entries) {
  return entries.map(function (entry) {
    const first = entry.history[0], last = entry.history[entry.history.length - 1];
    function endpoint(h) {
      const [year, month, day] = h.date.split('-');
      const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      return '<td><strong>' + fmtCompact(h.dark_shares) + ' shares</strong><span class="dp-history-date">' + date + '</span></td>';
    }
    return '<tr><td class="dp-ticker">' + escapeHTML(entry.symbol) + '</td>' + endpoint(first) + endpoint(last)
      + '<td class="dp-num">' + fmtCompact(entry.shares) + '</td>'
      + '<td class="dp-num dp-act"><span>' + fmtSigned(entry.activity, 2, '%') + '</span></td>'
      + '<td class="dp-num">' + entry.history.length + '</td></tr>';
  }).join('');
}

export const PAGE_SIZES = [25, 50, 100];
export const DEFAULT_PAGE_SIZE = 50;

// Slice one page of already filtered and sorted rows. Page is 1-based and
// clamps into range, so a stale page after filtering never renders empty.
export function paginateRows(rows, page, pageSize) {
  const total = Array.isArray(rows) ? rows.length : 0;
  const size = PAGE_SIZES.indexOf(pageSize) !== -1 ? pageSize : DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = total === 0 ? 0 : (current - 1) * size + 1;
  const end = Math.min(total, current * size);
  return {
    rows: total === 0 ? [] : rows.slice(start - 1, end),
    page: current,
    totalPages: totalPages,
    total: total,
    start: start,
    end: end,
  };
}

export function pageRangeText(info) {
  const total = info.total.toLocaleString('en-US');
  if (info.total === 0) return '0 of ' + total + ' symbols';
  return info.start.toLocaleString('en-US') + '-' + info.end.toLocaleString('en-US') + ' of ' + total + ' symbols';
}

export function pageLabelText(info) {
  return 'Page ' + info.page + ' of ' + info.totalPages;
}

// Pure render helpers for the Unusual Activity Monitor member dashboard.
// No DOM access, no imports: safe to unit test in Node.
// Copy style: short declarative sentences, no em dashes, numbers over adjectives.

export function fmtPrice(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "\u2014";
  return "$" + Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtSigned(n, decimals, suffix) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "\u2014";
  const v = Number(n);
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return sign + Math.abs(v).toFixed(decimals) + (suffix || "");
}

export function fmtCompact(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "\u2014";
  const v = Number(n);
  const abs = Math.abs(v);
  if (abs >= 1e9) return (v / 1e9).toFixed(1) + "B";
  if (abs >= 1e6) return (v / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return (v / 1e3).toFixed(1) + "K";
  return String(Math.round(v));
}

export function fmtMarketCap(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "\u2014";
  return "$" + fmtCompact(n);
}

export function valueClass(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "";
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
  const nums = values.map(Number).filter(function (v) { return !Number.isNaN(v); });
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

export function rowHTML(symbol, d) {
  d = d || {};
  const callRatio =
    d.call_ratio === null || d.call_ratio === undefined
      ? "\u2014"
      : Math.round(Number(d.call_ratio)) + "%";
  return (
    "<tr>" +
    '<td class="dp-ticker">' + escapeHTML(symbol) + "</td>" +
    '<td class="dp-num">' + fmtPrice(d.price) + "</td>" +
    '<td class="dp-num ' + valueClass(d.change_pct) + '">' + fmtSigned(d.change_pct, 2, "%") + "</td>" +
    '<td class="dp-num ' + valueClass(d.change_abs) + '">' + fmtSigned(d.change_abs, 2) + "</td>" +
    '<td class="dp-num dp-act ' + valueClass(d.dark_pool_activity_pct) + '">' +
      fmtSigned(d.dark_pool_activity_pct, 2, "%") +
      "</td>" +
    '<td class="dp-spark-cell">' + sparklineSVG(d.sparkline) + "</td>" +
    '<td class="dp-num">' + callRatio + "</td>" +
    '<td class="dp-num">' + fmtMarketCap(d.market_cap) + "</td>" +
    '<td class="dp-num">' + fmtCompact(d.dark_shares) + "</td>" +
    "</tr>"
  );
}

export function tableBodyHTML(entries) {
  return entries
    .map(function (e) {
      return rowHTML(e.symbol, e.data);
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

/* Blue Chip Signals valuation page engine.
   Pure DCF math plus the page wiring for the BABA Growth Exit 5Y model.
   The model data lives in assets/data/baba-dcf.json. Changing WACC or
   terminal growth recomputes the fair value and the range client side.
   No em dashes in any copy this file renders. */
(function (global) {
  'use strict';

  /* ---------- Pure math (no DOM, testable in Node) ---------- */

  // Build the FCF series from the forecast rows and the assumptions.
  // FCF = NOPAT + D&A - capex - change in operating working capital.
  // NOPAT = EBIT * (1 - tax rate). EBIT = revenue - COGS - SG&A - R&D.
  // FCF is rounded to whole CNY millions, matching the stored data.
  function buildFcf(forecast, assumptions) {
    var daPct = assumptions.da_pct_of_revenue;
    var capexPct = assumptions.capex_pct_of_revenue;
    var owcPct = assumptions.owc_pct_of_revenue;
    var taxRate = assumptions.tax_rate;
    var out = [];
    var owcPrev = owcPct * forecast[0].revenue;
    for (var i = 1; i < forecast.length; i++) {
      var r = forecast[i];
      var ebit = r.revenue - r.cogs - r.sga - r.rnd;
      var nopat = ebit * (1 - taxRate);
      var da = daPct * r.revenue;
      var capex = capexPct * r.revenue;
      var owc = owcPct * r.revenue;
      var dowc = owc - owcPrev;
      owcPrev = owc;
      out.push({
        year: r.year,
        ebit: Math.round(ebit),
        nopat: Math.round(nopat),
        da: Math.round(da),
        capex: Math.round(capex),
        change_in_owc: Math.round(dowc),
        fcf: Math.round(nopat + da - capex - dowc)
      });
    }
    return out;
  }

  // Fair value per share (USD) for one WACC and terminal growth.
  // opts: { wacc, growth, netDebtCnym, fx, shares }
  function fairValue(fcfRows, opts) {
    var wacc = opts.wacc;
    var g = opts.growth;
    var pv = 0;
    for (var i = 0; i < fcfRows.length; i++) {
      pv += fcfRows[i].fcf / Math.pow(1 + wacc, i + 1);
    }
    var lastFcf = fcfRows[fcfRows.length - 1].fcf;
    var tv = lastFcf * (1 + g) / (wacc - g);
    var pvTv = tv / Math.pow(1 + wacc, fcfRows.length);
    var equity = pv + pvTv - opts.netDebtCnym;
    var fv = equity / opts.fx / opts.shares * 1e6;
    return {
      pv_fcf: Math.round(pv),
      terminal_value: Math.round(tv),
      pv_terminal_value: Math.round(pvTv),
      equity_value_cnym: Math.round(equity),
      fair_value_usd: Math.round(fv * 100) / 100
    };
  }

  // Fair value range over the full WACC x growth grid.
  // opts adds waccMin, waccMax, growthMin, growthMax.
  function fairValueRange(fcfRows, opts) {
    var waccs = [opts.waccMin, opts.wacc, opts.waccMax];
    var growths = [opts.growthMin, opts.growth, opts.growthMax];
    var lo = Infinity;
    var hi = -Infinity;
    var grid = {};
    for (var i = 0; i < waccs.length; i++) {
      for (var j = 0; j < growths.length; j++) {
        var fv = fairValue(fcfRows, {
          wacc: waccs[i],
          growth: growths[j],
          netDebtCnym: opts.netDebtCnym,
          fx: opts.fx,
          shares: opts.shares
        }).fair_value_usd;
        grid['w' + waccs[i] + '_g' + growths[j]] = fv;
        if (fv < lo) lo = fv;
        if (fv > hi) hi = fv;
      }
    }
    return { low: lo, high: hi, grid: grid };
  }

  /* ---------- Formatting ---------- */

  function fmtNum(n) {
    if (n === null || n === undefined || isNaN(n)) return '-';
    var neg = n < 0;
    var s = Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return neg ? '(' + s + ')' : s;
  }

  function fmtPct(n, digits) {
    if (n === null || n === undefined || isNaN(n)) return '-';
    return (n * 100).toFixed(digits === undefined ? 1 : digits) + '%';
  }

  function fmtUsd(n) {
    if (n === null || n === undefined || isNaN(n)) return '-';
    return '$' + n.toFixed(2);
  }

  /* ---------- Page wiring (browser only) ---------- */

  var DATA_URL = '../../assets/data/baba-dcf.json';

  function el(id) { return document.getElementById(id); }

  function renderSummary(data, state) {
    var dcf = fairValue(data.fcf, {
      wacc: state.wacc,
      growth: state.growth,
      netDebtCnym: data.net_debt_cnym,
      fx: data.fx_cny_per_usd,
      shares: data.shares_ads
    });
    var range = fairValueRange(data.fcf, {
      wacc: state.wacc,
      growth: state.growth,
      waccMin: data.assumptions.wacc.min,
      waccMax: data.assumptions.wacc.max,
      growthMin: data.assumptions.terminal_growth.min,
      growthMax: data.assumptions.terminal_growth.max,
      netDebtCnym: data.net_debt_cnym,
      fx: data.fx_cny_per_usd,
      shares: data.shares_ads
    });
    var price = data.price_usd;
    var upside = (dcf.fair_value_usd - price) / price;
    var upsideLo = (range.low - price) / price;
    var upsideHi = (range.high - price) / price;

    el('val-wacc-range').textContent =
      fmtPct(data.assumptions.wacc.min, 1) + ' - ' + fmtPct(data.assumptions.wacc.max, 1);
    el('val-wacc-selected').textContent = fmtPct(state.wacc, 1);
    el('val-growth-range').textContent =
      fmtPct(data.assumptions.terminal_growth.min, 1) + ' - ' + fmtPct(data.assumptions.terminal_growth.max, 1);
    el('val-growth-selected').textContent = fmtPct(state.growth, 1);
    el('val-fair-range').textContent = fmtUsd(range.low) + ' - ' + fmtUsd(range.high);
    el('val-fair-selected').textContent = fmtUsd(dcf.fair_value_usd);
    el('val-upside-range').textContent = fmtPct(upsideLo, 1) + ' - ' + fmtPct(upsideHi, 1);
    el('val-upside-selected').textContent = fmtPct(upside, 1);
    el('val-price').textContent = fmtUsd(price) + ' USD';
    el('val-fair-badge').textContent = fmtUsd(dcf.fair_value_usd) + ' USD';
    var badge = el('val-upside-badge');
    badge.textContent = fmtPct(upside, 1);
    badge.classList.toggle('is-negative', upside < 0);
    el('val-upside-badge-label').textContent = upside >= 0 ? 'Upside' : 'Downside';
    el('val-terminal-value').textContent = fmtNum(dcf.terminal_value);
    el('val-pv-fcf').textContent = fmtNum(dcf.pv_fcf);
    el('val-pv-terminal').textContent = fmtNum(dcf.pv_terminal_value);
    el('val-equity').textContent = fmtNum(dcf.equity_value_cnym);
  }

  function renderForecastTable(data) {
    var rows = data.forecast;
    var html = '<thead><tr><th></th>';
    rows.forEach(function (r) { html += '<th>' + r.year + '</th>'; });
    html += '</tr></thead><tbody>';
    function line(label, cls, values, isPct) {
      var h = '<tr class="' + cls + '"><td>' + label + '</td>';
      values.forEach(function (v) {
        h += '<td>' + (isPct ? fmtPct(v, 0) : fmtNum(v)) + '</td>';
      });
      return h + '</tr>';
    }
    html += line('Revenue', 'row-label', rows.map(function (r) { return r.revenue; }));
    html += line('% Growth', 'row-sub', rows.map(function (r, i) {
      return i === 0 ? null : (r.revenue - rows[i - 1].revenue) / rows[i - 1].revenue;
    }), true);
    html += line('Cost of goods sold', '', rows.map(function (r) { return -r.cogs; }));
    html += line('% of Revenue', 'row-sub', rows.map(function (r) { return r.cogs / r.revenue; }), true);
    html += line('Selling, G&A expenses', '', rows.map(function (r) { return -r.sga; }));
    html += line('% of Revenue', 'row-sub', rows.map(function (r) { return r.sga / r.revenue; }), true);
    html += line('Research & Development', '', rows.map(function (r) { return -r.rnd; }));
    html += line('% of Revenue', 'row-sub', rows.map(function (r) { return r.rnd / r.revenue; }), true);
    html += line('Net interest & other expenses', '', rows.map(function (r) { return r.net_interest_other; }));
    html += line('% of Revenue', 'row-sub', rows.map(function (r) { return r.net_interest_other / r.revenue; }), true);
    html += line('Tax expense', '', rows.map(function (r) { return -r.tax; }));
    html += line('Tax rate', 'row-sub', rows.map(function (r) {
      var pretax = r.revenue - r.cogs - r.sga - r.rnd + r.net_interest_other;
      return r.tax / pretax;
    }), true);
    html += line('Net profit', 'row-label', rows.map(function (r) { return r.net_profit; }));
    html += line('% Margin', 'row-sub', rows.map(function (r) { return r.net_profit / r.revenue; }), true);
    html += '</tbody>';
    el('val-forecast-table').innerHTML = html;
  }

  function renderFcfTables(data) {
    var fcf = data.fcf;
    var forecast = data.forecast;
    function tableFor(getter) {
      var h = '<thead><tr><th></th>';
      fcf.forEach(function (r) { h += '<th>' + r.year + '</th>'; });
      h += '</tr></thead><tbody><tr><td>Amount</td>';
      fcf.forEach(function (r, i) { h += '<td>' + fmtNum(getter(r, forecast[i + 1])) + '</td>'; });
      return h + '</tr></tbody>';
    }
    el('val-capex-table').innerHTML = tableFor(function (r) { return -r.capex; });
    el('val-da-table').innerHTML = tableFor(function (r) { return r.da; });
    el('val-wc-table').innerHTML = tableFor(function (r) { return r.change_in_owc; });
    var tv = '<thead><tr><th></th>';
    fcf.forEach(function (r) { tv += '<th>' + r.year + '</th>'; });
    tv += '</tr></thead><tbody>';
    tv += '<tr><td>Free cash flow</td>';
    fcf.forEach(function (r) { tv += '<td>' + fmtNum(r.fcf) + '</td>'; });
    tv += '</tr><tr><td>NOPAT</td>';
    fcf.forEach(function (r) { tv += '<td>' + fmtNum(r.nopat) + '</td>'; });
    tv += '</tr><tr><td>EBIT</td>';
    fcf.forEach(function (r) { tv += '<td>' + fmtNum(r.ebit) + '</td>'; });
    tv += '</tr></tbody>';
    el('val-terminal-table').innerHTML = tv;
  }

  function renderMeta(data) {
    el('val-asof').textContent = 'Data as of ' + data.as_of + '. Forecast in CNY millions. Share price and fair value in USD.';
    el('val-method-note').textContent =
      'Method: ' + data.method + '. Free cash flow is NOPAT-based: EBIT less ' +
      Math.round(data.assumptions.tax_rate * 100) + '% tax, plus D&A, less capex, ' +
      'less the change in operating working capital. D&A is ' +
      fmtPct(data.assumptions.da_pct_of_revenue, 1) + ' of revenue, capex is ' +
      fmtPct(data.assumptions.capex_pct_of_revenue, 1) + ' of revenue, operating working ' +
      'capital is held at ' + fmtPct(data.assumptions.owc_pct_of_revenue, 1) +
      ' of revenue. Net debt is Yahoo Finance FY2026. WACC and terminal growth are ' +
      'the reference table published ranges and selected values.';
  }

  function init() {
    var root = el('val-app');
    if (!root) return;
    fetch(DATA_URL)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var state = {
          wacc: data.assumptions.wacc.default,
          growth: data.assumptions.terminal_growth.default
        };
        renderForecastTable(data);
        renderFcfTables(data);
        renderMeta(data);
        renderSummary(data, state);

        var waccInput = el('val-wacc-input');
        var growthInput = el('val-growth-input');
        waccInput.min = data.assumptions.wacc.min * 100;
        waccInput.max = data.assumptions.wacc.max * 100;
        waccInput.step = 0.1;
        waccInput.value = state.wacc * 100;
        growthInput.min = data.assumptions.terminal_growth.min * 100;
        growthInput.max = data.assumptions.terminal_growth.max * 100;
        growthInput.step = 0.1;
        growthInput.value = state.growth * 100;
        function onInput() {
          state.wacc = parseFloat(waccInput.value) / 100;
          state.growth = parseFloat(growthInput.value) / 100;
          renderSummary(data, state);
        }
        waccInput.addEventListener('input', onInput);
        growthInput.addEventListener('input', onInput);

        document.querySelectorAll('[data-val-tab]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            document.querySelectorAll('[data-val-tab]').forEach(function (b) {
              b.classList.toggle('is-active', b === btn);
            });
            document.querySelectorAll('[data-val-panel]').forEach(function (p) {
              p.classList.toggle('is-active', p.getAttribute('data-val-panel') === btn.getAttribute('data-val-tab'));
            });
          });
        });
        root.classList.add('is-ready');
      })
      .catch(function () {
        root.innerHTML = '<p class="val-error">Valuation data did not load. Refresh the page to try again.</p>';
      });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  global.BCSValuation = {
    buildFcf: buildFcf,
    fairValue: fairValue,
    fairValueRange: fairValueRange,
    fmtNum: fmtNum,
    fmtPct: fmtPct,
    fmtUsd: fmtUsd
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BCSValuation;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* ============================================================================
   Blue Chip Signals — Signal Chart
   Renders a dark-luxury candlestick chart for a single signal, with the
   signal's own levels (entry / targets / stop) drawn on the price action.

   Powered by TradingView Lightweight Charts v5 (lazy-loaded from CDN on first
   open) and daily OHLC data from Polygon. Exposes two globals:
       window.openSignalChart(signal)   — open the modal for a signal object
       window.closeSignalChart()        — close it

   The signal object is the same shape produced by backend-signals.js:
       { stock, price, timestamp, status, signal_title, exit_price, exit_reason,
         tp1_price, tp2_price, tp3_price, stop_price, stop,
         contract: { type, strike, premium, expiration } }
   ============================================================================ */
(function () {
    'use strict';

    /* Dedicated Polygon key for charting — replaced at build time by deploy.yml
       (see CLAUDE.md). Separate from the site-wide %%POLYGON_API_KEY%% so chart
       traffic has its own rate-limit budget. */
    var POLYGON_API_KEY = '%%POLYGON_API_KEY_2%%';

    /* Standalone production build, pinned to the version in the attached master. */
    var LWC_SRC = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.2.0/dist/lightweight-charts.standalone.production.js';

    /* Per-ticker accent — mirrors STOCK_STYLES in backend-signals.js. */
    var STOCK_STYLES = {
        SPY:  { bg: 'rgba(179,161,125,0.15)', color: '#c9b037' },
        TSLA: { bg: 'rgba(232,33,39,0.12)',   color: '#e82127' },
        META: { bg: 'rgba(91,158,255,0.12)',  color: '#5b9eff' },
        AAPL: { bg: 'rgba(216,216,216,0.14)', color: '#d8d8d8' },
        NVDA: { bg: 'rgba(118,185,0,0.12)',   color: '#76b900' },
        AMZN: { bg: 'rgba(255,153,0,0.12)',   color: '#ff9900' }
    };
    var DEFAULT_STYLE = { bg: 'rgba(201,176,55,0.1)', color: '#c9b037' };

    /* Brand colours (kept in sync with global.css). */
    var GOLD      = '#b3a17d';
    var GOLD_SOFT = '#E2CFB5';
    var GREEN     = '#1f9d57';
    var RED       = '#e5484d';

    /* ── Lazy library loader ── */
    var _libPromise = null;
    function loadLib() {
        if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
        if (_libPromise) return _libPromise;
        _libPromise = new Promise(function (resolve, reject) {
            var tag = document.createElement('script');
            tag.src = LWC_SRC;
            tag.async = true;
            tag.onload = function () {
                if (window.LightweightCharts) resolve(window.LightweightCharts);
                else reject(new Error('Lightweight Charts failed to initialise'));
            };
            tag.onerror = function () { reject(new Error('Could not load charting library')); };
            document.head.appendChild(tag);
        });
        return _libPromise;
    }

    /* ── Helpers ── */
    function num(v) {
        if (v == null || v === '') return null;
        var n = parseFloat(v);
        return isNaN(n) ? null : n;
    }
    function fmtMoney(v) {
        var n = num(v);
        return n == null ? '-' : '$' + n.toFixed(2);
    }
    function el(id) { return document.getElementById(id); }

    /* ms epoch → 'YYYY-MM-DD' (UTC), the daily time format Lightweight Charts uses. */
    function toDateStr(ms) {
        var d = new Date(ms);
        var p = function (n) { return String(n).padStart(2, '0'); };
        return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
    }
    function ymdMinusMonths(months) {
        var d = new Date();
        d.setMonth(d.getMonth() - months);
        return toDateStr(d.getTime());
    }
    function todayStr() { return toDateStr(Date.now()); }

    /* Entry date for the marker — derived from the signal timestamp. */
    function entryDateStr(signal) {
        if (!signal.timestamp) return null;
        var raw = String(signal.timestamp);
        var d = new Date(raw.indexOf('Z') === -1 && raw.indexOf('T') !== -1 ? raw + 'Z' : raw);
        return isNaN(d) ? null : toDateStr(d.getTime());
    }

    /* ── Polygon daily aggregates ── */
    async function fetchDaily(ticker) {
        var from = ymdMinusMonths(8);
        var to   = todayStr();
        var url  = 'https://api.polygon.io/v2/aggs/ticker/' + encodeURIComponent(ticker) +
                   '/range/1/day/' + from + '/' + to +
                   '?adjusted=true&sort=asc&limit=400&apiKey=' + POLYGON_API_KEY;
        var res  = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('Market data unavailable (' + res.status + ')');
        var data = await res.json();
        if (!data.results || !data.results.length) throw new Error('No price history for ' + ticker);
        return data.results.map(function (b) {
            return { time: toDateStr(b.t), open: b.o, high: b.h, low: b.l, close: b.c };
        });
    }

    /* ── Chart instance state ── */
    var _chart = null, _series = null, _ro = null, _markersApi = null;

    function destroyChart() {
        if (_ro) { _ro.disconnect(); _ro = null; }
        if (_chart) { _chart.remove(); _chart = null; }
        _series = null; _markersApi = null;
    }

    function buildChart(LWC, container, candles, signal) {
        destroyChart();
        container.innerHTML = '';

        _chart = LWC.createChart(container, {
            width: container.clientWidth,
            height: container.clientHeight,
            layout: {
                background: { type: 'solid', color: 'transparent' },
                textColor: '#A0A0A0',
                fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                attributionLogo: false
            },
            grid: {
                vertLines: { color: 'rgba(255,255,255,0.04)' },
                horzLines: { color: 'rgba(255,255,255,0.04)' }
            },
            rightPriceScale: { borderColor: 'rgba(201,176,55,0.18)' },
            timeScale: { borderColor: 'rgba(201,176,55,0.18)', rightOffset: 4, fixLeftEdge: true },
            crosshair: {
                mode: LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0,
                vertLine: { color: 'rgba(179,161,125,0.4)', labelBackgroundColor: GOLD },
                horzLine: { color: 'rgba(179,161,125,0.4)', labelBackgroundColor: GOLD }
            }
        });

        _series = _chart.addSeries(LWC.CandlestickSeries, {
            upColor: GREEN, wickUpColor: GREEN, borderUpColor: GREEN,
            downColor: RED, wickDownColor: RED, borderDownColor: RED,
            priceLineVisible: false,
            lastValueVisible: true
        });
        _series.setData(candles);

        drawLevels(LWC, signal);
        drawEntryMarker(LWC, signal, candles);

        _chart.timeScale().fitContent();

        /* Keep the chart sized to its container. */
        _ro = new ResizeObserver(function () {
            if (_chart) _chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
        });
        _ro.observe(container);
    }

    /* Horizontal price lines for entry / targets / stop. */
    function drawLevels(LWC, signal) {
        var dashed = LWC.LineStyle ? LWC.LineStyle.Dashed : 2;
        var levels = [
            { price: num(signal.price),                                 color: GOLD,  title: 'Entry' },
            { price: num(signal.tp1_price),                             color: GREEN, title: 'TP1' },
            { price: num(signal.tp2_price),                             color: GREEN, title: 'TP2' },
            { price: num(signal.tp3_price),                             color: GREEN, title: 'TP3' },
            { price: num(signal.stop_price != null ? signal.stop_price : signal.stop), color: RED, title: 'Stop' }
        ];
        var legend = [];
        levels.forEach(function (lv) {
            if (lv.price == null) return;
            _series.createPriceLine({
                price: lv.price,
                color: lv.color,
                lineWidth: lv.title === 'Entry' ? 2 : 1,
                lineStyle: lv.title === 'Entry' ? 0 : dashed,
                axisLabelVisible: true,
                title: lv.title
            });
            legend.push({ color: lv.color, label: lv.title, value: fmtMoney(lv.price) });
        });
        renderLegend(legend, signal);
    }

    /* Arrow marker on the entry day. */
    function drawEntryMarker(LWC, signal, candles) {
        var date = entryDateStr(signal);
        if (!date || !candles.length) return;
        /* Snap to the last available bar if the entry date is ahead of the data. */
        var last = candles[candles.length - 1].time;
        if (date > last) date = last;
        var isCall = String((signal.contract || {}).type || '').toLowerCase() === 'call';
        var marker = {
            time: date,
            position: isCall ? 'belowBar' : 'aboveBar',
            color: isCall ? GREEN : RED,
            shape: isCall ? 'arrowUp' : 'arrowDown',
            text: 'Entry'
        };
        if (typeof LWC.createSeriesMarkers === 'function') {
            _markersApi = LWC.createSeriesMarkers(_series, [marker]);
        } else if (typeof _series.setMarkers === 'function') {
            _series.setMarkers([marker]);
        }
    }

    function renderLegend(items, signal) {
        var box = el('scLegend');
        if (!box) return;
        var last = items.slice();
        if (num(signal.exit_price) != null) {
            last.push({ color: GOLD_SOFT, label: 'Exit', value: fmtMoney(signal.exit_price) });
        }
        box.innerHTML = last.map(function (it) {
            return '<span class="sc-legend-item">' +
                       '<span class="sc-legend-dot" style="background:' + it.color + ';"></span>' +
                       '<span class="sc-legend-label">' + it.label + '</span>' +
                       '<span class="sc-legend-value">' + it.value + '</span>' +
                   '</span>';
        }).join('');
    }

    /* ── Header ── */
    function fillHeader(signal) {
        var ticker = String(signal.stock || '').toUpperCase();
        var style  = STOCK_STYLES[ticker] || DEFAULT_STYLE;
        var c      = signal.contract || {};
        var type   = String(c.type || '').toUpperCase();

        var badge = el('scBadge');
        if (badge) {
            badge.textContent = ticker || '—';
            badge.style.background = style.bg;
            badge.style.color = style.color;
        }
        var contractEl = el('scContract');
        if (contractEl) {
            var parts = [];
            if (type) parts.push(type);
            if (c.strike != null) parts.push(fmtMoney(c.strike));
            if (c.expiration) parts.push('exp ' + c.expiration);
            contractEl.textContent = parts.join('  ·  ') || 'Signal chart';
            contractEl.className = 'sc-contract ' + (type === 'CALL' ? 'call' : type === 'PUT' ? 'put' : '');
        }
        var lastEl = el('scLast');
        if (lastEl) lastEl.textContent = fmtMoney(signal.price) !== '-' ? 'Entry ' + fmtMoney(signal.price) : '';

        var statusEl = el('scStatus');
        if (statusEl) {
            var raw = String(signal.status || 'Open').trim();
            statusEl.textContent = raw;
            var lower = raw.toLowerCase();
            statusEl.className = 'sc-status ' +
                (lower.indexOf('stop') !== -1 ? 'stopped'
                 : (lower.indexOf('close') !== -1 || signal.exit_price != null) ? 'closed'
                 : lower.indexOf('tp') !== -1 || lower.indexOf('target') !== -1 ? 'hit'
                 : 'open');
        }
    }

    /* ── State overlays ── */
    function show(id) { var n = el(id); if (n) n.style.display = 'flex'; }
    function hide(id) { var n = el(id); if (n) n.style.display = 'none'; }

    /* ── Public API ── */
    var _currentSignal = null;

    async function render(signal) {
        var container = el('scChart');
        if (!container) return;
        hide('scError');
        show('scLoading');
        destroyChart();
        container.innerHTML = '';

        try {
            if (!POLYGON_API_KEY || POLYGON_API_KEY.indexOf('%%') !== -1) {
                throw new Error('Live market data is not configured');
            }
            var LWC = await loadLib();
            var candles = await fetchDaily(String(signal.stock || '').toUpperCase());
            /* Bail if the user closed or switched signals while we were loading. */
            if (_currentSignal !== signal) return;
            hide('scLoading');
            buildChart(LWC, container, candles, signal);
        } catch (err) {
            if (_currentSignal !== signal) return;
            hide('scLoading');
            var msg = el('scErrorMsg');
            if (msg) msg.textContent = (err && err.message) ? err.message : 'Could not load chart';
            show('scError');
        }
    }

    window.openSignalChart = function (signalOrBtn) {
        var signal = signalOrBtn;
        /* Accept either a signal object or the button carrying data-signal. */
        if (signalOrBtn && signalOrBtn.dataset && signalOrBtn.dataset.signal) {
            try { signal = JSON.parse(signalOrBtn.dataset.signal); } catch (_) { return; }
        }
        if (!signal || !signal.stock) return;

        _currentSignal = signal;
        fillHeader(signal);

        var modal = el('signalChartModal');
        if (modal) modal.classList.add('open');
        document.body.style.overflow = 'hidden';

        render(signal);
    };

    window.closeSignalChart = function () {
        _currentSignal = null;
        var modal = el('signalChartModal');
        if (modal) modal.classList.remove('open');
        document.body.style.overflow = '';
        destroyChart();
    };

    /* Retry button inside the error overlay. */
    window.retrySignalChart = function () {
        if (_currentSignal) render(_currentSignal);
    };

    /* Backdrop click + Escape close. */
    document.addEventListener('click', function (e) {
        if (e.target && e.target.id === 'signalChartModal') window.closeSignalChart();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            var modal = el('signalChartModal');
            if (modal && modal.classList.contains('open')) window.closeSignalChart();
        }
    });
})();

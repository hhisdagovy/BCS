/* ============================================================================
   Blue Chip Signals — Signal Chart
   Renders a dark-luxury candlestick chart for a single signal, with the
   signal's own levels (entry / targets / stop) drawn on the price action.

   Powered by TradingView Lightweight Charts v5 (lazy-loaded from CDN on first
   open) and daily OHLC data from Polygon. Exposes two globals:
       window.openSignalChart(signal)   — open the modal for a signal object
       window.closeSignalChart()        — close it

   The signal object is the same shape produced by backend-signals.js:
       { stock, price, timestamp, status, signal_title,
         tp1_price, tp2_price,            // TP1 / TP2 target prices
         exit_price, exit_reason, closed_at, // how/where the trade ended
         contract: { type, strike, premium, expiration } }

   TP3 / Stop / time-close are NOT separate price fields — they ARE the close.
   exit_price + exit_reason describe it: "TP3 Final Target" (a winning close at
   the final target), "...Stop..." (stopped out), or a time-based force close.
   The exit line is coloured/labelled from exit_reason accordingly.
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
    function todayStr() { return toDateStr(Date.now()); }

    /* Calendar date in US Eastern (for "is this bar from today?" freshness). */
    function etDateStr(ms) {
        try {
            var d = new Date(new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York' }));
            var p = function (n) { return String(n).padStart(2, '0'); };
            return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
        } catch (_) { return toDateStr(ms); }
    }

    var DAY_MS = 86400000;

    /* Parse a signal timestamp ('YYYY-MM-DD HH:MM:SS', ISO, etc.) to epoch ms.
       Bare timestamps with no zone are treated as UTC (matches the backend). */
    function toMs(v) {
        if (v == null || v === '') return null;
        var raw = String(v).trim().replace(' ', 'T');
        if (raw.indexOf('Z') === -1 && !/[+-]\d\d:?\d\d$/.test(raw)) raw += 'Z';
        var d = new Date(raw);
        return isNaN(d) ? null : d.getTime();
    }

    /* ── Timeframes ──
       Each maps to a Polygon aggregate granularity + lookback window. Intraday
       frames use UNIX-second times; daily/weekly use 'YYYY-MM-DD' (the formats
       Lightweight Charts expects for each). */
    var TIMEFRAMES = [
        { key: '15m', label: '15m', mult: 15, span: 'minute', days: 5,    intraday: true },
        { key: '1H',  label: '1H',  mult: 1,  span: 'hour',   days: 30,   intraday: true },
        { key: '1D',  label: '1D',  mult: 1,  span: 'day',    days: 240,  intraday: false },
        { key: '1W',  label: '1W',  mult: 1,  span: 'week',   days: 1095, intraday: false }
    ];
    var DEFAULT_TF = '1D';
    function getTf(key) {
        for (var i = 0; i < TIMEFRAMES.length; i++) if (TIMEFRAMES[i].key === key) return TIMEFRAMES[i];
        return getTf(DEFAULT_TF);
    }

    /* ── Polygon aggregates for a given timeframe ──
       Returns { candles, times } aligned by index: candles[] feeds the series,
       times[] holds each bar's epoch-ms (for placing markers by date). */
    async function fetchAggs(ticker, tf) {
        var from = toDateStr(Date.now() - tf.days * DAY_MS);
        var to   = todayStr();
        var url  = 'https://api.polygon.io/v2/aggs/ticker/' + encodeURIComponent(ticker) +
                   '/range/' + tf.mult + '/' + tf.span + '/' + from + '/' + to +
                   '?adjusted=true&sort=asc&limit=50000&apiKey=' + POLYGON_API_KEY;
        var res  = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('Market data unavailable (' + res.status + ')');
        var data = await res.json();
        if (!data.results || !data.results.length) throw new Error('No ' + tf.label + ' history for ' + ticker);
        var candles = [], times = [];
        data.results.forEach(function (b) {
            candles.push({
                time: tf.intraday ? Math.floor(b.t / 1000) : toDateStr(b.t),
                open: b.o, high: b.h, low: b.l, close: b.c
            });
            times.push(b.t);
        });
        return { candles: candles, times: times };
    }

    /* Index of the bar nearest a target epoch, or -1 if the target sits well
       outside the loaded range (so we don't pin a marker to the chart edge). */
    function nearestBarIndex(times, targetMs) {
        if (!times.length || targetMs == null) return -1;
        if (targetMs < times[0] - DAY_MS || targetMs > times[times.length - 1] + DAY_MS) return -1;
        var best = 0, bestDiff = Infinity;
        for (var i = 0; i < times.length; i++) {
            var diff = Math.abs(times[i] - targetMs);
            if (diff < bestDiff) { bestDiff = diff; best = i; }
        }
        return best;
    }

    /* Classify a close from its exit_reason into colour + label. */
    function classifyExit(reason) {
        var r = String(reason || '').toLowerCase();
        if (r.indexOf('stop') !== -1) return { color: RED, label: 'Stopped' };
        if (r.indexOf('tp3') !== -1 || r.indexOf('final target') !== -1 ||
            r.indexOf('target') !== -1 || /\btp\d?\b/.test(r)) return { color: GREEN, label: 'TP3' };
        return { color: GOLD_SOFT, label: 'Closed' };
    }

    /* Rough US regular-session check (ET, Mon–Fri 09:30–16:00, holidays ignored). */
    function isMarketOpen() {
        try {
            var et = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
            var day = et.getDay();
            if (day === 0 || day === 6) return false;
            var mins = et.getHours() * 60 + et.getMinutes();
            return mins >= 570 && mins < 960;
        } catch (_) { return true; }
    }

    /* The most recent bar for a timeframe (small window, for live polling). */
    async function fetchTail(ticker, tf) {
        var from = toDateStr(Date.now() - (tf.intraday ? 2 : 7) * DAY_MS);
        var url  = 'https://api.polygon.io/v2/aggs/ticker/' + encodeURIComponent(ticker) +
                   '/range/' + tf.mult + '/' + tf.span + '/' + from + '/' + todayStr() +
                   '?adjusted=true&sort=asc&limit=200&apiKey=' + POLYGON_API_KEY;
        var res  = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return null;
        var data = await res.json();
        if (!data.results || !data.results.length) return null;
        var b = data.results[data.results.length - 1];
        return {
            t: b.t,
            bar: { time: tf.intraday ? Math.floor(b.t / 1000) : toDateStr(b.t),
                   open: b.o, high: b.h, low: b.l, close: b.c }
        };
    }

    /* ── Chart instance state ── */
    var _chart = null, _series = null, _ro = null, _markersApi = null;
    var _pollTimer = null, _pollCtx = null;
    var POLL_MS = 20000;

    function destroyChart() {
        stopPolling();
        if (_ro) { _ro.disconnect(); _ro = null; }
        if (_chart) { _chart.remove(); _chart = null; }
        _series = null; _markersApi = null;
    }

    /* ── Live polling: update the forming bar on an interval ── */
    function stopPolling() {
        if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
        _pollCtx = null;
    }

    function startPolling(ticker, tf, signal, lastT) {
        stopPolling();
        _pollCtx = { ticker: ticker, tf: tf, signal: signal, lastT: lastT || 0 };
        updateIndicators();
        _pollTimer = setInterval(pollTick, POLL_MS);
    }

    async function pollTick() {
        var ctx = _pollCtx;
        if (!ctx || !_chart || !_series) return;
        if (!isMarketOpen()) { updateIndicators(); return; }
        try {
            var tail = await fetchTail(ctx.ticker, ctx.tf);
            /* Bail if signal/timeframe changed or modal closed while fetching. */
            if (!tail || _pollCtx !== ctx || _currentSignal !== ctx.signal) return;
            if (tail.t >= ctx.lastT) {                  // never feed older data to update()
                ctx.lastT = tail.t;
                _series.update(tail.bar);
                updateLastPrice(ctx.signal, tail.bar.close);
            }
            updateIndicators();
        } catch (_) { /* transient network/rate errors are ignored until next tick */ }
    }

    /* Recompute the header indicator + "data through" note from market state
       and how fresh the latest loaded bar is. When the data plan starts
       delivering same-day bars, this flips itself to "Live" automatically. */
    function updateIndicators() {
        var ctx = _pollCtx;
        if (!ctx) { setLive('off'); setDataNote(null); return; }
        var stale = ctx.lastT && etDateStr(ctx.lastT) < etDateStr(Date.now());
        setLive(!isMarketOpen() ? 'closed' : (stale ? 'delayed' : 'live'));
        setDataNote(stale ? ctx.lastT : null);
    }

    /* Header indicator: 'live' | 'delayed' | 'closed' | 'off'. */
    function setLive(state) {
        var n = el('scLive');
        if (!n) return;
        if (state === 'off') { n.style.display = 'none'; return; }
        n.style.display = 'inline-flex';
        n.className = 'sc-live ' + state;
        var label = n.querySelector('.sc-live-label');
        if (label) label.textContent =
            state === 'live'    ? 'Live' :
            state === 'delayed' ? 'Delayed' : 'Market closed';
    }

    /* "Data through {date}" caption — shown only when the latest bar is stale,
       which is what makes a same-day entry/exit line sit above the candles. */
    function setDataNote(lastT) {
        var n = el('scDataNote');
        if (!n) return;
        if (!lastT) { n.style.display = 'none'; n.textContent = ''; return; }
        var label = new Date(lastT).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        n.textContent = 'Data through ' + label;
        n.style.display = 'inline';
    }

    /* Reflect the latest traded price (and move vs entry) in the header. */
    function updateLastPrice(signal, last) {
        var n = el('scLast');
        if (!n || last == null) return;
        var entry = num(signal.price);
        var txt = 'Last ' + fmtMoney(last);
        if (entry != null) {
            var diff = last - entry;
            var pct = entry ? (diff / entry) * 100 : 0;
            txt += '  ·  ' + (diff >= 0 ? '+' : '') + pct.toFixed(2) + '%';
        }
        n.textContent = txt;
        n.classList.toggle('up', entry != null && last >= entry);
        n.classList.toggle('down', entry != null && last < entry);
    }

    function buildChart(LWC, container, data, signal) {
        destroyChart();
        container.innerHTML = '';
        var candles = data.candles, times = data.times;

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
        drawMarkers(LWC, signal, candles, times);

        _chart.timeScale().fitContent();

        /* Keep the chart sized to its container. */
        _ro = new ResizeObserver(function () {
            if (_chart) _chart.applyOptions({ width: container.clientWidth, height: container.clientHeight });
        });
        _ro.observe(container);

        /* Begin live updates of the forming bar. */
        var lastT = times.length ? times[times.length - 1] : 0;
        startPolling(String(signal.stock || '').toUpperCase(), getTf(_currentTf), signal, lastT);
    }

    /* Horizontal price lines: Entry, TP1, TP2, and the close (TP3/Stop/Closed,
       derived from exit_price + exit_reason). tp3_price/stop_price are honoured
       too if a future signal ever carries them explicitly. */
    function drawLevels(LWC, signal) {
        var dashed = LWC.LineStyle ? LWC.LineStyle.Dashed : 2;
        var levels = [
            { price: num(signal.price),       color: GOLD,  title: 'Entry' },
            { price: num(signal.tp1_price),   color: GREEN, title: 'TP1' },
            { price: num(signal.tp2_price),   color: GREEN, title: 'TP2' },
            { price: num(signal.tp3_price),   color: GREEN, title: 'TP3' },
            { price: num(signal.stop_price != null ? signal.stop_price : signal.stop), color: RED, title: 'Stop' }
        ];

        /* The close. exit_reason decides whether it was TP3 / a stop / a time-close. */
        var exitPx = num(signal.exit_price);
        if (exitPx != null) {
            var ex = classifyExit(signal.exit_reason);
            levels.push({ price: exitPx, color: ex.color, title: ex.label, exit: true });
        }

        var legend = [];
        levels.forEach(function (lv) {
            if (lv.price == null) return;
            _series.createPriceLine({
                price: lv.price,
                color: lv.color,
                lineWidth: (lv.title === 'Entry' || lv.exit) ? 2 : 1,
                lineStyle: lv.title === 'Entry' ? 0 : dashed,
                axisLabelVisible: true,
                title: lv.title
            });
            legend.push({ color: lv.color, label: lv.title, value: fmtMoney(lv.price) });
        });
        renderLegend(legend);
    }

    /* Arrow on the entry bar, plus a marker on the close bar (when closed). */
    function drawMarkers(LWC, signal, candles, times) {
        if (!candles.length) return;
        var isCall = String((signal.contract || {}).type || '').toLowerCase() === 'call';
        var markers = [];

        var ei = nearestBarIndex(times, toMs(signal.timestamp));
        if (ei !== -1) {
            markers.push({
                _i: ei, time: candles[ei].time,
                position: isCall ? 'belowBar' : 'aboveBar',
                color: isCall ? GREEN : RED,
                shape: isCall ? 'arrowUp' : 'arrowDown',
                text: 'Entry'
            });
        }

        if (num(signal.exit_price) != null) {
            var xi = nearestBarIndex(times, toMs(signal.closed_at) || toMs(signal.timestamp));
            if (xi !== -1) {
                var ex = classifyExit(signal.exit_reason);
                markers.push({
                    _i: xi, time: candles[xi].time,
                    position: isCall ? 'aboveBar' : 'belowBar',
                    color: ex.color, shape: 'circle', text: ex.label
                });
            }
        }

        /* Lightweight Charts requires markers sorted by time ascending. */
        markers.sort(function (a, b) { return a._i - b._i; });
        markers.forEach(function (m) { delete m._i; });
        if (!markers.length) return;

        if (typeof LWC.createSeriesMarkers === 'function') {
            _markersApi = LWC.createSeriesMarkers(_series, markers);
        } else if (typeof _series.setMarkers === 'function') {
            _series.setMarkers(markers);
        }
    }

    function renderLegend(items) {
        var box = el('scLegend');
        if (!box) return;
        box.innerHTML = items.map(function (it) {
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

    /* Highlight the active timeframe button in the modal header. */
    function syncTfButtons() {
        var bar = el('scTfBar');
        if (!bar) return;
        bar.querySelectorAll('.sc-tf-btn').forEach(function (b) {
            b.classList.toggle('active', b.dataset.tf === _currentTf);
        });
    }

    /* ── Public API ── */
    var _currentSignal = null;
    var _currentTf = DEFAULT_TF;

    async function render(signal, tfKey) {
        var container = el('scChart');
        if (!container) return;
        var tf = getTf(tfKey || _currentTf);
        hide('scError');
        show('scLoading');
        setLive('off');
        setDataNote(null);
        destroyChart();
        container.innerHTML = '';

        try {
            if (!POLYGON_API_KEY || POLYGON_API_KEY.indexOf('%%') !== -1) {
                throw new Error('Live market data is not configured');
            }
            var LWC = await loadLib();
            var data = await fetchAggs(String(signal.stock || '').toUpperCase(), tf);
            /* Bail if the user closed or switched signals/timeframe while loading. */
            if (_currentSignal !== signal || _currentTf !== tf.key) return;
            hide('scLoading');
            buildChart(LWC, container, data, signal);
        } catch (err) {
            if (_currentSignal !== signal || _currentTf !== tf.key) return;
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
        _currentTf = DEFAULT_TF;
        fillHeader(signal);
        syncTfButtons();

        var modal = el('signalChartModal');
        if (modal) modal.classList.add('open');
        document.body.style.overflow = 'hidden';

        render(signal, _currentTf);
    };

    /* Timeframe toggle (wired to the header buttons). */
    window.setSignalChartTimeframe = function (key) {
        if (!_currentSignal || key === _currentTf) return;
        _currentTf = getTf(key).key;
        syncTfButtons();
        render(_currentSignal, _currentTf);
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

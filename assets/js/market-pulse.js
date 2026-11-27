// market-pulse.js — SPY price vs moving averages via Twelve Data (free tier, 800 req/day)
import { TWELVE_DATA_API } from './config.js';

(function () {
    'use strict';

    var SYMBOL  = 'SPY';
    var REFRESH = 300000; // 5 min
    var CHART_BARS = 90;  // trading days plotted in the pulse chart
    var OUTPUT_SIZE = 320; // enough history so SMA200 is defined across the whole window
    var LWC_SRC = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.2.0/dist/lightweight-charts.standalone.production.js';

    /* Shared colors — chart lines and legend chips use the same palette */
    var PRICE_COLOR = '#ffffff';
    var MA = [
        { key: 'ma20',  id: 'SMA20',  period: 20,  color: '#b3a17d' },
        { key: 'ma50',  id: 'SMA50',  period: 50,  color: '#5b9eff' },
        { key: 'ma200', id: 'SMA200', period: 200, color: '#f97316' }
    ];

    /* ── Lazy Lightweight Charts loader (shared CDN build with signal-chart.js) ── */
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

    /* ── Chart state (created once, updated on each refresh) ── */
    var _chart = null;
    var _priceSeries = null;
    var _maSeries = {}; // key -> series

    /* SPY price line + SMA20/50/200 overlays, faint right price axis */
    function renderPulseChart(data) {
        var container = document.getElementById('pulse-chart');
        if (!container || !data || !data.price || !data.price.length) return;

        loadLib().then(function (LWC) {
            if (!_chart) {
                _chart = LWC.createChart(container, {
                    width: container.clientWidth,
                    height: container.clientHeight || 180,
                    layout: {
                        background: { type: 'solid', color: 'transparent' },
                        textColor: 'rgba(255,255,255,0.32)',
                        fontSize: 10,
                        attributionLogo: false
                    },
                    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
                    rightPriceScale: { visible: true, borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.08 } },
                    leftPriceScale: { visible: false },
                    timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true, timeVisible: false, secondsVisible: false },
                    crosshair: {
                        mode: 0,
                        vertLine: { visible: true, labelVisible: false, color: 'rgba(255,255,255,0.15)', width: 1, style: 0 },
                        horzLine: { visible: false, labelVisible: false }
                    },
                    handleScroll: false,
                    handleScale: false
                });

                // SMA overlays drawn first (under the price line)
                MA.forEach(function (m) {
                    _maSeries[m.key] = _chart.addSeries(LWC.LineSeries, {
                        color: m.color,
                        lineWidth: 1,
                        priceLineVisible: false,
                        lastValueVisible: false,
                        crosshairMarkerVisible: false
                    });
                });

                _priceSeries = _chart.addSeries(LWC.LineSeries, {
                    color: PRICE_COLOR,
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: true,
                    crosshairMarkerVisible: true,
                    crosshairMarkerRadius: 3
                });

                if (typeof ResizeObserver !== 'undefined') {
                    new ResizeObserver(function () {
                        if (_chart && container.clientWidth) {
                            _chart.applyOptions({ width: container.clientWidth, height: container.clientHeight || 180 });
                        }
                    }).observe(container);
                }
            }

            MA.forEach(function (m) {
                if (_maSeries[m.key]) _maSeries[m.key].setData(data[m.key] || []);
            });
            _priceSeries.setData(data.price);
            _chart.timeScale().fitContent();
        }).catch(function (err) {
            console.warn('[market-pulse] chart unavailable:', err.message);
        });
    }

    function buildUrl() {
        if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
            return '/api/market-pulse';
        }
        return 'https://api.twelvedata.com/time_series'
             + '?symbol=' + SYMBOL
             + '&interval=1day'
             + '&outputsize=' + OUTPUT_SIZE
             + '&apikey=' + TWELVE_DATA_API;
    }

    function scoreLabel(s) {
        if (s >= 70) return { label: 'Strong Bullish', color: '#4ade80' };
        if (s >= 55) return { label: 'Mild Bullish',   color: '#84cc16' };
        if (s >= 45) return { label: 'Neutral',        color: '#c9b037' };
        if (s >= 30) return { label: 'Mild Bearish',   color: '#f97316' };
        return             { label: 'Strong Bearish',  color: '#ef4444' };
    }

    /* Rolling SMA — returns array aligned to closes, null until `period` bars exist */
    function rollingSMA(closes, period) {
        var out = new Array(closes.length).fill(null);
        var sum = 0;
        for (var i = 0; i < closes.length; i++) {
            sum += closes[i];
            if (i >= period) sum -= closes[i - period];
            if (i >= period - 1) out[i] = sum / period;
        }
        return out;
    }

    /* Headline: SPY price + today's move + sentiment label; chips = SMA legend */
    function applyHeadline(price, changePct, score, maVals) {
        var meta    = scoreLabel(score);
        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        var chipsEl = document.getElementById('pulse-chips');
        var dotEls  = document.querySelectorAll('.pulse-live-dot');

        if (numEl) {
            numEl.textContent = '$' + price.toFixed(2);
            numEl.style.color = PRICE_COLOR;
            numEl.style.webkitTextFillColor = PRICE_COLOR; // override gold-gradient clip
        }

        if (labelEl) {
            var up = changePct >= 0;
            var chgColor = up ? '#4ade80' : '#ef4444';
            var chgStr = (up ? '▲ ' : '▼ ') + Math.abs(changePct).toFixed(2) + '%';
            labelEl.innerHTML =
                '<span class="pulse-label-desktop">' +
                    '<span class="pulse-change-value" style="color:' + chgColor + ';">' + chgStr + '</span>' +
                    '<span class="pulse-change-period"> today &middot; </span>' +
                    '<span class="pulse-sentiment" style="color:' + meta.color + ';">' + meta.label + '</span>' +
                '</span>' +
                '<span class="pulse-label-mobile">' +
                    '<span class="pulse-change-stack">' +
                        '<span class="pulse-change-period">TODAY</span>' +
                        '<span class="pulse-change-value" style="color:' + chgColor + ';">' + chgStr + '</span>' +
                    '</span>' +
                    '<span class="pulse-sentiment" style="color:' + meta.color + ';">' + meta.label + '</span>' +
                '</span>';
            labelEl.style.color = '';
        }

        dotEls.forEach(function (d) { d.classList.add('live'); });

        if (chipsEl) {
            chipsEl.innerHTML = MA.map(function (m) {
                var val = maVals[m.key];
                if (val == null) {
                    return '<span class="pulse-chip"><span class="ma-dot" style="background:' + m.color + ';"></span>' + m.id + ' —</span>';
                }
                var above = price > val;
                var arrowColor = above ? '#4ade80' : '#ef4444';
                return '<span class="pulse-chip">' +
                    '<span class="ma-dot" style="background:' + m.color + ';"></span>' +
                    m.id + ' ' +
                    '<span style="color:' + arrowColor + ';font-weight:700;">' + (above ? '▲' : '▼') + '</span> ' +
                    '<span style="color:rgba(255,255,255,0.5);">$' + val.toFixed(2) + '</span>' +
                '</span>';
            }).join('');
        }
    }

    function applyError() {
        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        var chipsEl = document.getElementById('pulse-chips');
        if (numEl)   { numEl.textContent = '--'; numEl.style.webkitTextFillColor = ''; }
        if (labelEl) { labelEl.textContent = 'Unavailable'; labelEl.style.color = ''; }
        if (chipsEl) chipsEl.innerHTML   = '';
    }

    async function fetchPulse() {
        try {
            var res  = await fetch(buildUrl());
            if (!res.ok) throw new Error('HTTP ' + res.status);
            var json = await res.json();

            // Twelve Data returns { status: 'error', ... } on failure
            if (json.status === 'error' || !json.values || !json.values.length) {
                throw new Error(json.message || 'no data');
            }

            // values[] is newest-first; reverse to oldest-first for MA calc + chart
            var rows   = json.values.slice().reverse();
            var closes = rows.map(function (v) { return parseFloat(v.close); });
            var n      = closes.length;
            var price  = closes[n - 1];
            var prev   = n > 1 ? closes[n - 2] : price;
            var changePct = prev ? ((price - prev) / prev) * 100 : 0;

            // Rolling SMA series (full length) + latest values for the legend
            var smaArr = {};
            var maVals = {};
            MA.forEach(function (m) {
                smaArr[m.key] = rollingSMA(closes, m.period);
                maVals[m.key] = smaArr[m.key][n - 1];
            });

            // Trend score drives only the sentiment label now (not the headline)
            var score = 50;
            if (maVals.ma20  != null) score += price > maVals.ma20  ?  15 : -15;
            if (maVals.ma50  != null) score += price > maVals.ma50  ?  15 : -15;
            if (maVals.ma200 != null) score += price > maVals.ma200 ?  20 : -20;
            score = Math.max(0, Math.min(100, Math.round(score)));

            applyHeadline(price, changePct, score, maVals);

            // Chart data: last CHART_BARS bars, oldest-first, date-keyed
            var start = Math.max(0, n - CHART_BARS);
            var chartData = { price: [] };
            MA.forEach(function (m) { chartData[m.key] = []; });
            for (var i = start; i < n; i++) {
                var t = String(rows[i].datetime).slice(0, 10);
                if (!t || isNaN(closes[i])) continue;
                chartData.price.push({ time: t, value: closes[i] });
                MA.forEach(function (m) {
                    var v = smaArr[m.key][i];
                    if (v != null) chartData[m.key].push({ time: t, value: v });
                });
            }
            renderPulseChart(chartData);

            var noteEl = document.getElementById('pulse-note');
            if (noteEl) noteEl.innerHTML = '<img class="bcs-icon" src="/assets/icons/info.svg" width="24" height="24" alt="" aria-hidden="true">'
                + ' SPY price vs moving averages · Twelve Data · refreshes every 5 min';
        } catch (err) {
            console.warn('[market-pulse] fetch failed:', err.message);
            applyError();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { fetchPulse(); setInterval(fetchPulse, REFRESH); });
    } else {
        fetchPulse();
        setInterval(fetchPulse, REFRESH);
    }
})();

// market-pulse.js — SPY trend score via Twelve Data (free tier, 800 req/day)
import { TWELVE_DATA_API } from './config.js';

(function () {
    'use strict';

    var SYMBOL  = 'SPY';
    var REFRESH = 300000; // 5 min
    var CHART_BARS = 90;   // trading days plotted in the pulse chart
    var LWC_SRC = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.2.0/dist/lightweight-charts.standalone.production.js';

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
    var _series = null;

    function sentimentColors(score) {
        if (score >= 50) {
            return { line: '#4ade80', top: 'rgba(74,222,128,0.28)', bottom: 'rgba(74,222,128,0.0)' };
        }
        return { line: '#ef4444', top: 'rgba(239,68,68,0.28)', bottom: 'rgba(239,68,68,0.0)' };
    }

    function renderPulseChart(points, score) {
        var container = document.getElementById('pulse-chart');
        if (!container || !points || !points.length) return;
        var colors = sentimentColors(score);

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
                    rightPriceScale: { visible: false },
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
                _series = _chart.addSeries(LWC.AreaSeries, {
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: false,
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

            _series.applyOptions({
                lineColor: colors.line,
                topColor: colors.top,
                bottomColor: colors.bottom
            });
            _series.setData(points);
            _chart.timeScale().fitContent();
        }).catch(function (err) {
            console.warn('[market-pulse] chart unavailable:', err.message);
        });
    }

    function buildUrl() {
        return 'https://api.twelvedata.com/time_series'
             + '?symbol=' + SYMBOL
             + '&interval=1day'
             + '&outputsize=220'
             + '&apikey=' + TWELVE_DATA_API;
    }

    function scoreLabel(s) {
        if (s >= 70) return { label: 'Strong Bullish', color: '#4ade80' };
        if (s >= 55) return { label: 'Mild Bullish',   color: '#84cc16' };
        if (s >= 45) return { label: 'Neutral',        color: '#c9b037' };
        if (s >= 30) return { label: 'Mild Bearish',   color: '#f97316' };
        return             { label: 'Strong Bearish',  color: '#ef4444' };
    }

    function calcMA(prices, period) {
        if (prices.length < period) return null;
        var sum = 0;
        for (var i = prices.length - period; i < prices.length; i++) sum += prices[i];
        return sum / period;
    }

    function applyScore(score, price, ma20, ma50, ma200) {
        var meta    = scoreLabel(score);
        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        var barEl   = document.getElementById('pulse-bar');
        var chipsEl = document.getElementById('pulse-chips');
        var dotEls  = document.querySelectorAll('.pulse-live-dot');

        if (numEl)   { numEl.textContent = score; numEl.style.color = meta.color; }
        if (labelEl) { labelEl.textContent = meta.label; labelEl.style.color = meta.color; }
        if (barEl)   { barEl.style.width = score + '%'; barEl.style.background = meta.color; }
        dotEls.forEach(function (d) { d.classList.add('live'); });

        if (chipsEl) {
            var maList = [
                { id: 'SMA20',  val: ma20  },
                { id: 'SMA50',  val: ma50  },
                { id: 'SMA200', val: ma200 }
            ];
            chipsEl.innerHTML = maList.map(function (m) {
                if (m.val == null) return '<span class="pulse-chip">' + m.id + ' —</span>';
                var above = price > m.val;
                return '<span class="pulse-chip ' + (above ? 'above' : 'below') + '">'
                     + m.id + ' <span>' + (above ? '▲ Above' : '▼ Below') + '</span></span>';
            }).join('');
        }
    }

    function applyError() {
        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        var chipsEl = document.getElementById('pulse-chips');
        if (numEl)   numEl.textContent   = '--';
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
            var price  = closes[closes.length - 1];

            var ma20  = calcMA(closes, 20);
            var ma50  = calcMA(closes, 50);
            var ma200 = calcMA(closes, 200);

            var score = 50;
            if (ma20  != null) score += price > ma20  ?  15 : -15;
            if (ma50  != null) score += price > ma50  ?  15 : -15;
            if (ma200 != null) score += price > ma200 ?  20 : -20;
            score = Math.max(0, Math.min(100, Math.round(score)));

            applyScore(score, price, ma20, ma50, ma200);

            // Build chart points (last CHART_BARS bars, oldest-first, date-keyed)
            var points = rows.map(function (v) {
                return { time: String(v.datetime).slice(0, 10), value: parseFloat(v.close) };
            }).filter(function (p) {
                return p.time && !isNaN(p.value);
            }).slice(-CHART_BARS);
            renderPulseChart(points, score);

            var noteEl = document.getElementById('pulse-note');
            if (noteEl) noteEl.innerHTML = '<i class="fas fa-circle-info"></i>'
                + ' Based on SPY price vs moving averages · Twelve Data · refreshes every 5 min';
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

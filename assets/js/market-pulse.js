// market-pulse.js — SPY trend score widget for dashboard Market Pulse card
// Uses Yahoo Finance (free, no API key required)
(function () {
    'use strict';

    var SYMBOL  = 'SPY';
    var REFRESH = 300000; // 5 min
    // 200 days of daily closes covers SMA20, SMA50, and SMA200
    var YF_URL  = 'https://query1.finance.yahoo.com/v8/finance/chart/'
                + SYMBOL + '?interval=1d&range=200d&includePrePost=false';

    function agoDate(days) {
        var d = new Date(Date.now() - days * 86400000);
        return d.toISOString().slice(0, 10);
    }

    function buildUrl() {
        return 'https://api.polygon.io/v2/aggs/ticker/' + SYMBOL
             + '/range/1/day/' + agoDate(280) + '/' + agoDate(0)
             + '?adjusted=true&sort=asc&limit=220&apiKey=' + POLYGON_API_KEY;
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
        var dotEl   = document.querySelector('#market-pulse-card .pulse-live-dot');

        if (numEl)   { numEl.textContent = score; numEl.style.color = meta.color; }
        if (labelEl) labelEl.textContent = meta.label;
        if (barEl)   { barEl.style.width = score + '%'; barEl.style.background = meta.color; }
        if (dotEl)   dotEl.classList.add('live');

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
                     + m.id + ' ' + (above ? '✓' : '✗') + '</span>';
            }).join('');
        }
    }

    function applyError() {
        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        if (numEl)   numEl.textContent   = '--';
        if (labelEl) labelEl.textContent = 'Unavailable';
    }

    async function fetchPulse() {
        try {
            var res  = await fetch(buildUrl());
            if (!res.ok) throw new Error('fetch ' + res.status);
            var json = await res.json();

            var results = json.results;
            if (!results || !results.length) throw new Error('no results');

            var closes = results.map(function (r) { return r.c; });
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

            var noteEl = document.getElementById('pulse-note');
            if (noteEl) noteEl.innerHTML = '<i class="fas fa-circle-info"></i>'
                + ' Based on SPY price vs moving averages · Polygon.io · refreshes every 5 min';
        } catch (_) {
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

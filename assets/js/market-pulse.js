// market-pulse.js — SPY trend score widget for dashboard Market Pulse card
(function () {
    'use strict';

    var POLYGON_API_KEY = '%%POLYGON_API_KEY%%';
    var SYMBOL  = 'SPY';
    var REFRESH = 300000; // 5 min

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
        var meta = scoreLabel(score);

        var numEl   = document.getElementById('pulse-score');
        var labelEl = document.getElementById('pulse-label');
        var barEl   = document.getElementById('pulse-bar');
        var chipsEl = document.getElementById('pulse-chips');
        var dotEl   = document.querySelector('#market-pulse-card .pulse-live-dot');

        if (numEl) {
            numEl.textContent  = score;
            numEl.style.color  = meta.color;
        }
        if (labelEl) labelEl.textContent = meta.label;
        if (barEl) {
            barEl.style.width      = score + '%';
            barEl.style.background = meta.color;
        }
        if (dotEl) dotEl.classList.add('live');

        if (chipsEl) {
            var maList = [
                { id: 'SMA20',  val: ma20  },
                { id: 'SMA50',  val: ma50  },
                { id: 'SMA200', val: ma200 }
            ];
            chipsEl.innerHTML = maList.map(function (m) {
                if (m.val == null) {
                    return '<span class="pulse-chip">' + m.id + ' —</span>';
                }
                var above = price > m.val;
                var cls   = above ? 'above' : 'below';
                var icon  = above ? '✓' : '✗';
                return '<span class="pulse-chip ' + cls + '">'
                     + m.id + ' ' + icon
                     + '</span>';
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
            var toDate   = new Date().toISOString().split('T')[0];
            var fromDate = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

            var [snapRes, aggRes] = await Promise.all([
                fetch('https://api.polygon.io/v2/snapshot/locale/us/markets/stocks/tickers/' + SYMBOL + '?apiKey=' + POLYGON_API_KEY),
                fetch('https://api.polygon.io/v2/aggs/ticker/' + SYMBOL + '/range/1/day/' + fromDate + '/' + toDate + '?adjusted=true&sort=asc&limit=300&apiKey=' + POLYGON_API_KEY)
            ]);

            var snapJson = await snapRes.json();
            var aggJson  = await aggRes.json();

            var price = snapJson.ticker?.lastTrade?.p || snapJson.ticker?.day?.c;
            if (!price) throw new Error('no price');

            var prices = (aggJson.results || []).map(function (b) { return b.c; });
            var ma20  = calcMA(prices, 20);
            var ma50  = calcMA(prices, 50);
            var ma200 = calcMA(prices, 200);

            // Score: start 50, ±15 for SMA20/50, ±20 for SMA200
            var score = 50;
            if (ma20  != null) score += price > ma20  ?  15 : -15;
            if (ma50  != null) score += price > ma50  ?  15 : -15;
            if (ma200 != null) score += price > ma200 ?  20 : -20;
            score = Math.max(0, Math.min(100, Math.round(score)));

            applyScore(score, price, ma20, ma50, ma200);
        } catch (_) {
            applyError();
        }
    }

    fetchPulse();
    setInterval(fetchPulse, REFRESH);
})();

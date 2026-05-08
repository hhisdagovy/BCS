// earnings-calendar.js — Upcoming earnings chips for the Stock Channels card
// Uses Yahoo Finance quoteSummary (free, no API key required)
(function () {
    'use strict';

    var TICKERS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
    var SIGNAL_PAGES = {
        SPY:  'pages/signals/spy-signal.html',
        TSLA: 'pages/signals/tsla-signal.html',
        META: 'pages/signals/meta-signal.html',
        AAPL: 'pages/signals/aapl-signal.html',
        NVDA: 'pages/signals/nvda-signal.html',
        AMZN: 'pages/signals/amzn-signal.html'
    };
    var CACHE_KEY = 'bcs_earnings_cache_yf';
    var CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

    function todayStr() {
        return new Date().toISOString().slice(0, 10);
    }

    function daysUntil(dateStr) {
        var now    = new Date(); now.setHours(0, 0, 0, 0);
        var target = new Date(dateStr + 'T12:00:00');
        return Math.round((target - now) / 86400000);
    }

    function loadCache() {
        try {
            var raw = sessionStorage.getItem(CACHE_KEY);
            if (!raw) return null;
            var obj = JSON.parse(raw);
            if (Date.now() - obj.ts > CACHE_TTL) return null;
            return obj.data;
        } catch (_) { return null; }
    }

    function saveCache(data) {
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data })); } catch (_) {}
    }

    // Yahoo Finance quoteSummary returns earningsDate as Unix timestamps
    async function fetchEarningsForTicker(ticker) {
        var url = 'https://query1.finance.yahoo.com/v10/finance/quoteSummary/'
                + ticker + '?modules=calendarEvents';
        try {
            var res  = await fetch(url);
            if (!res.ok) return null;
            var json = await res.json();
            var cal  = json.quoteSummary
                    && json.quoteSummary.result
                    && json.quoteSummary.result[0]
                    && json.quoteSummary.result[0].calendarEvents;
            if (!cal) return null;

            // earningsDate is an array of {raw: unixTs, fmt: 'YYYY-MM-DD'}
            var dates = (cal.earnings && cal.earnings.earningsDate) || [];
            var today = todayStr();
            var future = dates
                .map(function (d) { return d.fmt || new Date(d.raw * 1000).toISOString().slice(0, 10); })
                .filter(function (d) { return d >= today; })
                .sort();
            return future.length ? future[0] : null;
        } catch (_) { return null; }
    }

    async function fetchAllEarnings() {
        var cached = loadCache();
        if (cached) return cached;

        var fetches = TICKERS.map(function (t) {
            return fetchEarningsForTicker(t).then(function (date) {
                return { ticker: t, date: date };
            });
        });

        var results = {};
        var all = await Promise.all(fetches);
        all.forEach(function (r) {
            if (r.date) results[r.ticker] = r.date;
        });

        saveCache(results);
        return results;
    }

    function render(earningsMap) {
        var row = document.getElementById('earnings-row');
        if (!row) return;

        var chips = Object.entries(earningsMap)
            .map(function (entry) {
                return { ticker: entry[0], date: entry[1], days: daysUntil(entry[1]) };
            })
            .filter(function (e) { return e.days >= 0; })
            .sort(function (a, b) { return a.days - b.days; });

        if (chips.length === 0) {
            row.innerHTML = '<span class="earnings-row-label">Earnings</span>'
                + '<span style="font-size:0.62rem;color:rgba(255,255,255,0.2);">None upcoming</span>';
            return;
        }

        var html = '<span class="earnings-row-label">Earnings</span>';
        chips.forEach(function (e) {
            var label = e.days === 0 ? 'TODAY' : e.days === 1 ? '1d' : e.days + 'd';
            var cls   = e.days <= 7 ? 'earnings-chip soon' : 'earnings-chip';
            var href  = SIGNAL_PAGES[e.ticker] || '#';
            html += '<a href="' + href + '" class="' + cls + '">'
                  + e.ticker + ' · ' + label + '</a>';
        });
        row.innerHTML = html;
    }

    async function init() {
        try {
            var data = await fetchAllEarnings();
            render(data);
        } catch (_) {
            var row = document.getElementById('earnings-row');
            if (row) row.innerHTML = '<span class="earnings-row-label">Earnings</span>';
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

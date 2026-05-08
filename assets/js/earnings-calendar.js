// earnings-calendar.js — Upcoming earnings chips for the Stock Channels card
(function () {
    'use strict';

    var POLYGON_API_KEY = '%%POLYGON_API_KEY%%';
    var TICKERS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
    var SIGNAL_PAGES = {
        SPY:  'pages/signals/spy-signal.html',
        TSLA: 'pages/signals/tsla-signal.html',
        META: 'pages/signals/meta-signal.html',
        AAPL: 'pages/signals/aapl-signal.html',
        NVDA: 'pages/signals/nvda-signal.html',
        AMZN: 'pages/signals/amzn-signal.html'
    };
    var CACHE_KEY = 'bcs_earnings_cache';
    var CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

    function today() {
        return new Date().toISOString().slice(0, 10);
    }

    function daysUntil(dateStr) {
        var now   = new Date(); now.setHours(0, 0, 0, 0);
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

    async function fetchEarningsForTicker(ticker) {
        var from = today();
        var to   = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
        var url  = 'https://api.polygon.io/vX/reference/financials?ticker=' + ticker
                 + '&filing_date.gte=' + from
                 + '&filing_date.lte=' + to
                 + '&limit=1&apiKey=' + POLYGON_API_KEY;
        // Use the earnings calendar endpoint instead
        var calUrl = 'https://api.polygon.io/v1/meta/symbols/' + ticker + '/company?apiKey=' + POLYGON_API_KEY;
        // Polygon earnings endpoint
        var earnUrl = 'https://api.polygon.io/v2/reference/news?ticker=' + ticker + '&limit=1&apiKey=' + POLYGON_API_KEY;

        // Use the correct Polygon earnings calendar endpoint
        var endpoint = 'https://api.polygon.io/vX/reference/tickers/' + ticker + '/events?apiKey=' + POLYGON_API_KEY;
        try {
            var res  = await fetch(endpoint);
            var json = await res.json();
            // Look for earnings events
            var events = (json.results?.events || []).filter(function (e) {
                return e.type === 'earnings' && e.date >= from;
            });
            if (events.length) return events[0].date;
        } catch (_) {}
        return null;
    }

    async function fetchAllEarnings() {
        var cached = loadCache();
        if (cached) return cached;

        // Polygon earnings calendar: fetch next 60 days for all tickers at once
        var from = today();
        var to   = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
        var url  = 'https://api.polygon.io/vX/reference/tickers?type=CS&market=stocks'
                 + '&ticker.any_of=' + TICKERS.join(',')
                 + '&active=true&limit=10&apiKey=' + POLYGON_API_KEY;

        var results = {};

        try {
            // Fetch per-ticker using the financials/events endpoint
            var fetches = TICKERS.map(async function (t) {
                var endpoint = 'https://api.polygon.io/vX/reference/tickers/' + t
                             + '/events?types=earnings&apiKey=' + POLYGON_API_KEY;
                try {
                    var res  = await fetch(endpoint);
                    if (!res.ok) return;
                    var json = await res.json();
                    var events = (json.results?.events || []).filter(function (e) {
                        return e.type === 'earnings' && e.date && e.date >= from && e.date <= to;
                    });
                    if (events.length) {
                        events.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
                        results[t] = events[0].date;
                    }
                } catch (_) {}
            });
            await Promise.all(fetches);
        } catch (_) {}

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
            var label  = e.days === 0 ? 'TODAY' : e.days === 1 ? '1d' : e.days + 'd';
            var cls    = e.days <= 7 ? 'earnings-chip soon' : 'earnings-chip';
            var href   = SIGNAL_PAGES[e.ticker] || '#';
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

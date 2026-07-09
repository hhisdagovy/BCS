// earnings-calendar.js — Upcoming earnings chips for the Stock Channels card
// Uses Finnhub /calendar/earnings (free tier, 60 req/min)
import { FINNHUB_API } from './config.js';

(function () {
    'use strict';

    // SPY is an ETF — no earnings date
    var TICKERS = ['TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
    var SIGNAL_PAGES = {
        TSLA: 'pages/signals/tsla-signal.html',
        META: 'pages/signals/meta-signal.html',
        AAPL: 'pages/signals/aapl-signal.html',
        NVDA: 'pages/signals/nvda-signal.html',
        AMZN: 'pages/signals/amzn-signal.html'
    };
    // Full pre-earnings scenarios + history live on the member Earnings Calendar.
    var EARNINGS_HUB = 'earnings-calendar.html';
    var CACHE_KEY = 'bcs_earnings_cache_fh2';
    var CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

    function todayStr() {
        return new Date().toISOString().slice(0, 10);
    }

    function futureStr(days) {
        return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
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

    async function fetchAllEarnings() {
        var cached = loadCache();
        if (cached) return cached;

        var from = todayStr();
        var to   = futureStr(90);

        var url = 'https://finnhub.io/api/v1/calendar/earnings'
                + '?from=' + from
                + '&to='   + to
                + '&token=' + FINNHUB_API;

        var res  = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var json = await res.json();

        var calendar = (json && Array.isArray(json.earningsCalendar)) ? json.earningsCalendar : [];
        console.log('[earnings-calendar] total entries:', calendar.length, '| sample:', calendar.slice(0, 3));
        console.log('[earnings-calendar] ticker matches:', calendar.filter(function(e){ return TICKERS.includes(e.symbol); }).slice(0, 5));

        // Find the earliest upcoming date per ticker
        var results = {};
        calendar
            .filter(function (e) { return TICKERS.includes(e.symbol) && e.date; })
            .sort(function (a, b) { return a.date.localeCompare(b.date); })
            .forEach(function (e) {
                if (!results[e.symbol]) results[e.symbol] = e.date;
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
            var href  = EARNINGS_HUB + '?ticker=' + encodeURIComponent(e.ticker);
            html += '<a href="' + href + '" class="' + cls + '" title="Open earnings scenarios">'
                  + e.ticker + ' · ' + label + '</a>';
        });
        html += '<a href="' + EARNINGS_HUB + '" class="earnings-chip" style="opacity:0.75">All scenarios →</a>';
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

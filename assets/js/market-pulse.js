// market-pulse.js — SPY trend score via Twelve Data (free tier, 800 req/day)
import { TWELVE_DATA_API } from './config.js';

(function () {
    'use strict';

    var SYMBOL  = 'SPY';
    var REFRESH = 300000; // 5 min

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

            // values[] is newest-first; reverse to oldest-first for MA calc
            var closes = json.values.map(function (v) { return parseFloat(v.close); }).reverse();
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

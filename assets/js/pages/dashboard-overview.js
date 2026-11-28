// Dashboard Overview: Classic panel plus the market-read block.
//
// The panel is the Classic layout (chart + full econ card + sentiment gauge
// + sector strip) with one addition at the top: the one-line market read
// (today's brief thesis, dated) and the prediction chips (one per Sov call:
// symbol, BULL/BEAR, score; tap a chip to expand its reasoning). The block
// reads assets/data/daily-predictions.json, refreshed weekdays at 10:00 AM
// by the sov-daily-prediction cron. No toggle, no modes: this is the panel.
//
// Unavailable rule: any feed that fails or has no data renders an explicit
// "Unavailable" state, never a zero, never a placeholder number. The
// predictions file is dated, so Friday's calls never pose as today's.
(function () {
    'use strict';

    var PREDICTIONS_URL = 'assets/data/daily-predictions.json';

    var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    var doc = (typeof document !== 'undefined') ? document : null;

    var readEl = null;
    var stripEl = null;
    var detailEl = null;

    var predState = 'loading'; // loading | ready | error
    var predData = null;
    var openIndex = -1;

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // --- Pure helpers (exported for tests) ---

    // Map one Sov call from the predictions file to the strip shape.
    // Returns null when the row cannot be shown honestly.
    function mapSovCall(c) {
        if (!c || typeof c.symbol !== 'string' || !c.symbol) return null;
        var dir = c.direction === 'BULL' ? 'BULL' : (c.direction === 'BEAR' ? 'BEAR' : null);
        if (!dir) return null;
        var score = Number(c.score);
        if (!isFinite(score)) return null;
        return {
            symbol: c.symbol,
            direction: dir,
            score: score,
            horizon: (typeof c.horizon === 'string' && c.horizon) ? c.horizon : '1D',
            reasoning: (typeof c.reasoning === 'string') ? c.reasoning : ''
        };
    }

    // '2026-11-27' -> 'Fri Nov 27'. UTC noon so no timezone can shift the day.
    function formatPredDate(iso) {
        if (typeof iso !== 'string') return '';
        var parts = iso.split('-');
        if (parts.length !== 3) return iso;
        var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
        if (isNaN(d.getTime())) return iso;
        return WEEKDAYS[d.getUTCDay()] + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
    }

    // --- Rendering ---

    function renderRead() {
        if (!readEl) return;
        if (predState === 'ready' && predData) {
            var date = formatPredDate(predData.date);
            var prefix = date ? '<span class="ov-read-date">' + esc(date) + '</span> &middot; ' : '';
            readEl.innerHTML = prefix + esc(predData.thesis);
        } else if (predState === 'error') {
            readEl.innerHTML = '<span class="ov-unavailable">Today&rsquo;s market read unavailable.</span>';
        } else {
            readEl.innerHTML = 'Loading today&rsquo;s market read&hellip;';
        }
    }

    function renderStrip() {
        if (!stripEl) return;
        if (predState === 'ready' && predData) {
            var html = predData.predictions.map(function (p, i) {
                var dirClass = p.direction === 'BULL' ? 'ov-chip-dir-bull' : 'ov-chip-dir-bear';
                return '<button type="button" class="ov-chip' + (openIndex === i ? ' is-open' : '') + '" data-ov-chip="' + i + '">' +
                    '<span>' + esc(p.symbol) + '</span>' +
                    '<span class="' + dirClass + '">' + esc(p.direction) + '</span>' +
                    '<span class="ov-chip-score">' + esc(String(p.score)) + '</span>' +
                    '</button>';
            }).join('');
            stripEl.innerHTML = html || '<span class="ov-unavailable">Predictions unavailable.</span>';
        } else if (predState === 'error') {
            stripEl.innerHTML = '<span class="ov-unavailable">Predictions unavailable.</span>';
        } else {
            stripEl.innerHTML = '<span class="ov-unavailable">Loading predictions&hellip;</span>';
        }
    }

    function renderDetail() {
        if (!detailEl) return;
        if (openIndex < 0 || !predData || !predData.predictions[openIndex]) {
            detailEl.classList.remove('is-open');
            detailEl.innerHTML = '';
            return;
        }
        var p = predData.predictions[openIndex];
        var head = esc(p.symbol) + ' &middot; ' + esc(p.direction) + ' &middot; ' + esc(p.horizon) + ' &middot; Score ' + p.score + '/10';
        var body = esc(p.reasoning) || 'No reasoning published for this call.';
        detailEl.innerHTML = '<div><span class="ov-detail-horizon">' + head + '</span></div><div>' + body + '</div>';
        detailEl.classList.add('is-open');
    }

    function render() {
        renderRead();
        renderStrip();
        renderDetail();
    }

    // --- Data ---

    function loadPredictions() {
        if (typeof fetch !== 'function') {
            predState = 'error';
            render();
            return;
        }
        fetch(PREDICTIONS_URL, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (data) {
            var list = (data && Array.isArray(data.predictions))
                ? data.predictions.map(mapSovCall).filter(Boolean)
                : [];
            if (!data || typeof data.thesis !== 'string' || !data.thesis || !list.length) {
                throw new Error('bad predictions file');
            }
            predData = { date: data.date, thesis: data.thesis, predictions: list };
            predState = 'ready';
            render();
        }).catch(function () {
            predState = 'error';
            render();
        });
    }

    function onStripClick(ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('[data-ov-chip]') : null;
        if (!t) return;
        var index = parseInt(t.getAttribute('data-ov-chip'), 10);
        if (isNaN(index)) return;
        openIndex = (openIndex === index) ? -1 : index;
        renderStrip();
        renderDetail();
    }

    function init() {
        if (!doc) return;
        readEl = doc.getElementById('ov-read');
        stripEl = doc.getElementById('ov-strip');
        detailEl = doc.getElementById('ov-detail');
        if (!readEl || !stripEl || !detailEl) return;
        stripEl.addEventListener('click', onStripClick);
        loadPredictions();
        render();
    }

    if (doc) {
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
        else init();
    }

    if (typeof window !== 'undefined') {
        window.BCSOverview = {
            init: init,
            refresh: render,
            mapSovCall: mapSovCall,
            formatPredDate: formatPredDate
        };
    }
})();

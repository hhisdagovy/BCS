// Dashboard Overview: Classic panel plus the market-read line.
//
// The panel is the Classic layout (chart + full econ card + sentiment gauge
// + sector strip) with one addition at the top: the one-line market read
// (today's brief thesis, dated). The prediction chips used to sit under it;
// they moved down to the Signal Channels cards (one AI score per channel),
// so this module only reads the thesis now. No toggle, no modes: this is
// the panel.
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

    var predState = 'loading'; // loading | ready | error
    var predData = null;

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // --- Pure helpers (exported for tests) ---

    // Map one Sov call from the predictions file to the validated shape.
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

    function briefingSlug(iso, postMarket) {
        if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
        return 'bcs-' + (postMarket ? 'postmarket' : 'morning') + '-' + iso;
    }

    // --- Rendering ---

    // Split a grade sentence ("Confirmed. The S&P closed green...") into the
    // verdict word and the evidence after it. Returns '' when there is no
    // grade to show (before the close the panel shows the prediction alone).
    function getVerdictInfo(data) {
        var grade = (typeof data.thesis_grade === 'string') ? data.thesis_grade : '';
        var verdict = (typeof data.thesis_verdict === 'string') ? data.thesis_verdict : '';
        if (!grade || !verdict) return null;
        if (verdict !== 'Confirmed' && verdict !== 'Broken' && verdict !== 'Split') return null;
        var dot = grade.indexOf('. ');
        var rest = dot !== -1 ? grade.slice(dot + 2) : '';
        var cls = verdict === 'Confirmed' ? 'ov-verdict-confirmed'
            : verdict === 'Broken' ? 'ov-verdict-broken' : 'ov-verdict-split';
        var label = verdict === 'Confirmed' ? 'Correct' : verdict === 'Broken' ? 'Wrong' : 'Split';
        return { className: cls, label: label, evidence: rest };
    }

    function renderVerdict(data) {
        var info = getVerdictInfo(data);
        return info ? '<span class="ov-verdict ' + info.className + '">' + info.label + '</span>' : '';
    }

    function renderEvidence(data) {
        var info = getVerdictInfo(data);
        return info && info.evidence
            ? '<span class="ov-read-evidence">' + esc(info.evidence) + '</span>'
            : '';
    }

    function renderRead() {
        if (!readEl) return;
        if (predState === 'ready' && predData) {
            var date = formatPredDate(predData.date);
            var postMarket = !!predData.thesis_verdict;
            var dateLabel = date ? '<span class="ov-read-date">' + esc(date) + '</span>' : '';
            var slug = briefingSlug(predData.date, postMarket);
            var briefLabel = postMarket ? 'Post-Market Brief' : 'Morning Brief';
            var briefLink = slug
                ? '<a class="ov-read-link" href="/briefings/' + esc(encodeURIComponent(slug)) + '">' + briefLabel + '</a>'
                : '<span class="ov-read-label">' + briefLabel + '</span>';
            var label = '<span class="ov-read-head">' + briefLink + renderVerdict(predData) + '</span>';
            var footer = '<span class="ov-read-foot">' + renderEvidence(predData) + dateLabel + '</span>';
            readEl.innerHTML = label + '<span class="ov-read-thesis">' + esc(predData.thesis) + '</span>' + footer;
        } else if (predState === 'error') {
            readEl.innerHTML = '<span class="ov-unavailable">Today&rsquo;s market read unavailable.</span>';
        } else {
            readEl.innerHTML = 'Loading today&rsquo;s market read&hellip;';
        }
    }

    // --- Data ---

    function loadPredictions() {
        if (typeof fetch !== 'function') {
            predState = 'error';
            renderRead();
            return;
        }
        fetch(PREDICTIONS_URL, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (data) {
            var list = (data && Array.isArray(data.predictions))
                ? data.predictions.map(mapSovCall).filter(Boolean)
                : [];
            // The panel only renders the thesis (the chips live on the
            // channel cards), so it must not require predictions. Before
            // the 10 AM Sov calls land, the file carries today's thesis
            // with an empty predictions list; the thesis still renders
            // and the channel cards show no AI scores until 10 AM.
            if (!data || typeof data.thesis !== 'string' || !data.thesis) {
                throw new Error('bad predictions file');
            }
            predData = {
                date: data.date,
                thesis: data.thesis,
                thesis_grade: (typeof data.thesis_grade === 'string') ? data.thesis_grade : '',
                thesis_verdict: (typeof data.thesis_verdict === 'string') ? data.thesis_verdict : '',
                predictions: list
            };
            predState = 'ready';
            renderRead();
        }).catch(function () {
            predState = 'error';
            renderRead();
        });
    }

    function init() {
        if (!doc) return;
        readEl = doc.getElementById('ov-read');
        if (!readEl) return;
        loadPredictions();
        renderRead();
    }

    if (doc) {
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
        else init();
    }

    if (typeof window !== 'undefined') {
        window.BCSOverview = {
            init: init,
            refresh: renderRead,
            mapSovCall: mapSovCall,
            formatPredDate: formatPredDate
        };
    }
})();

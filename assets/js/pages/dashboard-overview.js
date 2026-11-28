// Dashboard Overview: Brief / Live / Classic modes for the dashboard panel.
//
// One panel, one toggle. Brief reads the daily Sov predictions file
// (assets/data/daily-predictions.json, seeded from the real Sov daily calls);
// Live reads the latest live-engine calls from the Recent Signals activity
// rows the dashboard already renders; Classic keeps the panel exactly as it
// was (chart + full econ card + sentiment gauge + sector strip).
//
// Unavailable rule: any feed that fails or has no data renders an explicit
// "Unavailable" state, never a zero, never a placeholder number. The
// predictions file is dated, so Friday's calls never pose as today's.
//
// No new fetches for econ/sentiment: the chips row reads the values the page
// already renders into the econ card and the Fear & Greed gauge. No new
// fetch for Live calls: it reads the activity rows. Dark pool top movers
// reuse the same /api/darkpool endpoint as the Unusual Activity Monitor.
(function () {
    'use strict';

    var PREDICTIONS_URL = 'assets/data/daily-predictions.json';
    var DARKPOOL_URL = 'https://api.bluechipsignals.online/api/darkpool';
    var MODES = ['brief', 'live', 'classic'];
    var DARKPOOL_TOP_N = 5;
    var LIVE_MAX = 5;

    var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    var ECON_CHIPS = [
        { label: 'CPI', id: 'econ-cpi-value' },
        { label: 'Core CPI', id: 'econ-core-value' },
        { label: 'PPI', id: 'econ-ppi-value' },
        { label: 'Fed', id: 'econ-fed-value' },
        { label: 'Fear & Greed', id: 'fg-value-num' }
    ];

    var doc = (typeof document !== 'undefined') ? document : null;

    var panels = null;
    var readEl = null;
    var stripEl = null;
    var detailEl = null;
    var dpListEl = null;
    var chipsEl = null;

    var mode = 'brief';
    var predState = 'loading'; // loading | ready | error
    var predData = null;
    var liveCalls = [];
    var liveState = 'loading'; // loading | ready | empty
    var dpState = 'loading'; // loading | ready | error
    var dpRows = [];
    var openIndex = -1;
    var openKind = '';

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function textOf(el) {
        return el ? String(el.textContent || '').trim() : '';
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

    // Map one dark pool API entry to the top-movers shape.
    function mapDarkpoolEntry(symbol, data) {
        var act = data ? Number(data.dark_pool_activity_pct) : NaN;
        var buy = data ? Number(data.dark_buy_pct) : NaN;
        return {
            symbol: symbol,
            activity: isFinite(act) ? act : null,
            buy: isFinite(buy) ? buy : null
        };
    }

    // Top n by unusual activity, highest first. Rows without activity never rank.
    function topDarkpool(entries, n) {
        var rows = (entries || []).filter(function (e) {
            return e && typeof e.symbol === 'string' && isFinite(Number(e.activity));
        }).sort(function (a, b) {
            return Number(b.activity) - Number(a.activity);
        });
        return rows.slice(0, n);
    }

    // Read the latest live-engine calls from the Recent Signals activity rows
    // the dashboard already renders. No new fetch, no invented calls.
    function readLiveCalls(d) {
        var rows = d.querySelectorAll('#sig-activity-list .sig-activity-row');
        var out = [];
        for (var i = 0; i < rows.length && out.length < LIVE_MAX; i++) {
            var row = rows[i];
            var sym = textOf(row.querySelector('.sig-activity-ticker'));
            var dirEl = row.querySelector('.sig-activity-dir');
            var dir = dirEl ? textOf(dirEl).toUpperCase() : '';
            if (!sym || (dir !== 'CALL' && dir !== 'PUT')) continue;
            out.push({
                symbol: sym,
                direction: dir,
                time: textOf(row.querySelector('.sig-time')),
                status: textOf(row.querySelector('.sig-status-badge'))
            });
        }
        return out;
    }

    // Read the econ + sentiment values the page already renders. A value is
    // only real when its element is populated and not in a loading state.
    function readEconChips(d) {
        return ECON_CHIPS.map(function (c) {
            var el = d.getElementById(c.id);
            var value = null;
            if (el) {
                var t = textOf(el);
                var loading = el.classList && el.classList.contains('loading');
                // The engines write their own failure placeholders ('N/A' for
                // econ, '-' for the gauge) and clear the loading class, so a
                // bare value read would pass a failure off as data.
                var failed = (t === 'N/A' || t === '-');
                if (!loading && !failed && t !== '' && t !== 'Loading…' && t !== '--') value = t;
            }
            return { label: c.label, value: value };
        });
    }

    // --- Rendering ---

    function renderRead() {
        if (!readEl) return;
        if (mode === 'brief') {
            if (predState === 'ready' && predData) {
                var date = formatPredDate(predData.date);
                var prefix = date ? '<span class="ov-read-date">' + esc(date) + '</span> &middot; ' : '';
                readEl.innerHTML = prefix + esc(predData.thesis);
            } else if (predState === 'error') {
                readEl.innerHTML = '<span class="ov-unavailable">Today&rsquo;s market read unavailable.</span>';
            } else {
                readEl.innerHTML = 'Loading today&rsquo;s market read&hellip;';
            }
        } else if (mode === 'live') {
            if (liveState === 'ready') {
                readEl.innerHTML = 'Live engine calls &middot; ' + liveCalls.length + ' latest';
            } else if (liveState === 'empty') {
                readEl.innerHTML = '<span class="ov-unavailable">No recent signals.</span>';
            } else {
                readEl.innerHTML = 'Loading live engine calls&hellip;';
            }
        }
    }

    function chipHtml(kind, index, symbol, dirText, dirClass, metaText) {
        return '<button type="button" class="ov-chip' + ((openKind === kind && openIndex === index) ? ' is-open' : '') + '" data-ov-chip="' + index + '" data-ov-kind="' + kind + '">' +
            '<span>' + esc(symbol) + '</span>' +
            '<span class="' + dirClass + '">' + esc(dirText) + '</span>' +
            (metaText ? '<span class="ov-chip-score">' + esc(metaText) + '</span>' : '') +
            '</button>';
    }

    function renderStrip() {
        if (!stripEl) return;
        if (mode === 'brief') {
            if (predState === 'ready' && predData) {
                var html = predData.predictions.map(function (p, i) {
                    var dirClass = p.direction === 'BULL' ? 'ov-chip-dir-bull' : 'ov-chip-dir-bear';
                    return chipHtml('pred', i, p.symbol, p.direction, dirClass, String(p.score));
                }).join('');
                stripEl.innerHTML = html || '<span class="ov-unavailable">Predictions unavailable.</span>';
            } else if (predState === 'error') {
                stripEl.innerHTML = '<span class="ov-unavailable">Predictions unavailable.</span>';
            } else {
                stripEl.innerHTML = '<span class="ov-unavailable">Loading predictions&hellip;</span>';
            }
        } else if (mode === 'live') {
            if (liveState === 'ready') {
                var liveHtml = liveCalls.map(function (c, i) {
                    var dirClass = c.direction === 'CALL' ? 'ov-chip-dir-bull' : 'ov-chip-dir-bear';
                    return chipHtml('live', i, c.symbol, c.direction, dirClass, c.time);
                }).join('');
                stripEl.innerHTML = liveHtml || '<span class="ov-unavailable">No recent signals.</span>';
            } else if (liveState === 'empty') {
                stripEl.innerHTML = '<span class="ov-unavailable">No recent signals.</span>';
            } else {
                stripEl.innerHTML = '<span class="ov-unavailable">Loading live calls&hellip;</span>';
            }
        }
    }

    function renderDetail() {
        if (!detailEl) return;
        if (openIndex < 0 || !openKind) {
            detailEl.classList.remove('is-open');
            detailEl.innerHTML = '';
            return;
        }
        var head = '';
        var body = '';
        if (openKind === 'pred' && predData && predData.predictions[openIndex]) {
            var p = predData.predictions[openIndex];
            head = esc(p.symbol) + ' &middot; ' + esc(p.direction) + ' &middot; ' + esc(p.horizon) + ' &middot; Score ' + p.score + '/10';
            body = esc(p.reasoning) || 'No reasoning published for this call.';
        } else if (openKind === 'live' && liveCalls[openIndex]) {
            var c = liveCalls[openIndex];
            head = esc(c.symbol) + ' &middot; ' + esc(c.direction);
            body = [c.status, c.time].filter(Boolean).join(' &middot; ') || 'Live engine call.';
        } else {
            detailEl.classList.remove('is-open');
            detailEl.innerHTML = '';
            return;
        }
        detailEl.innerHTML = '<div><span class="ov-detail-horizon">' + head + '</span></div><div>' + body + '</div>';
        detailEl.classList.add('is-open');
    }

    function renderDarkpool() {
        if (!dpListEl) return;
        if (dpState === 'ready') {
            if (!dpRows.length) {
                dpListEl.innerHTML = '<span class="ov-unavailable">No dark pool movers.</span>';
                return;
            }
            dpListEl.innerHTML = dpRows.map(function (r) {
                var act = (r.activity >= 0 ? '+' : '') + Math.round(r.activity) + '%';
                var buy = '';
                if (r.buy != null) {
                    var cls = r.buy >= 50 ? 'ov-dp-buy ov-dp-buy-up' : 'ov-dp-buy ov-dp-buy-down';
                    buy = '<span class="' + cls + '">' + Math.round(r.buy) + '% buy</span>';
                }
                return '<div class="ov-dp-row"><span class="ov-dp-sym">' + esc(r.symbol) + '</span><span class="ov-dp-act">' + esc(act) + '</span>' + buy + '</div>';
            }).join('');
        } else if (dpState === 'error') {
            dpListEl.innerHTML = '<span class="ov-unavailable">Dark pool data unavailable.</span>';
        } else {
            dpListEl.innerHTML = 'Loading dark pool movers&hellip;';
        }
    }

    function renderChips() {
        if (!chipsEl || !doc) return;
        chipsEl.innerHTML = readEconChips(doc).map(function (c) {
            var value = c.value != null
                ? '<span class="ov-chip-stat-value">' + esc(c.value) + '</span>'
                : '<span class="ov-chip-stat-value is-unavailable">Unavailable</span>';
            return '<div class="ov-chip-stat"><span class="ov-chip-stat-label">' + esc(c.label) + '</span>' + value + '</div>';
        }).join('');
    }

    function render() {
        renderRead();
        renderStrip();
        renderDetail();
        renderDarkpool();
        renderChips();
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

    function loadDarkpool() {
        if (typeof fetch !== 'function') {
            dpState = 'error';
            render();
            return;
        }
        dpState = 'loading';
        render();
        fetch(DARKPOOL_URL, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (payload) {
            var symbols = (payload && payload.symbols) || {};
            var entries = Object.keys(symbols).map(function (s) {
                return mapDarkpoolEntry(s, symbols[s] || {});
            });
            dpRows = topDarkpool(entries, DARKPOOL_TOP_N);
            dpState = 'ready';
            render();
        }).catch(function () {
            dpState = 'error';
            render();
        });
    }

    function refreshLive() {
        if (!doc) return;
        var list = doc.getElementById('sig-activity-list');
        if (!list) {
            liveCalls = [];
            liveState = 'empty';
            render();
            return;
        }
        var rows = readLiveCalls(doc);
        if (rows.length) {
            liveCalls = rows;
            liveState = 'ready';
        } else {
            liveCalls = [];
            var t = textOf(list);
            liveState = (t.indexOf('No recent signals') !== -1) ? 'empty' : 'loading';
        }
        render();
    }

    // --- Mode ---

    function setMode(next) {
        if (MODES.indexOf(next) === -1) return;
        mode = next;
        openIndex = -1;
        openKind = '';
        if (panels) panels.setAttribute('data-ov-mode', next);
        if (doc) {
            var btns = doc.querySelectorAll('[data-ov-mode-btn]');
            for (var i = 0; i < btns.length; i++) {
                var on = btns[i].getAttribute('data-ov-mode-btn') === next;
                btns[i].classList.toggle('is-active', on);
                btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
            }
        }
        if (next !== 'classic' && dpState === 'error') loadDarkpool();
        render();
    }

    function onStripClick(ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('[data-ov-chip]') : null;
        if (!t) return;
        var index = parseInt(t.getAttribute('data-ov-chip'), 10);
        var kind = t.getAttribute('data-ov-kind');
        if (isNaN(index)) return;
        if (openKind === kind && openIndex === index) {
            openIndex = -1;
            openKind = '';
        } else {
            openIndex = index;
            openKind = kind;
        }
        renderStrip();
        renderDetail();
    }

    function observe() {
        if (typeof MutationObserver !== 'function' || !doc) return;
        var obs = new MutationObserver(function () {
            refreshLive();
            renderChips();
        });
        var list = doc.getElementById('sig-activity-list');
        if (list) obs.observe(list, { childList: true, subtree: true, characterData: true });
        var econ = doc.querySelector('.card-econ');
        if (econ) obs.observe(econ, { childList: true, subtree: true, characterData: true });
        var fg = doc.querySelector('.card-fg');
        if (fg) obs.observe(fg, { childList: true, subtree: true, characterData: true });
    }

    function init() {
        if (!doc) return;
        panels = doc.querySelector('.dmc-panels');
        if (!panels) return;
        readEl = doc.getElementById('ov-read');
        stripEl = doc.getElementById('ov-strip');
        detailEl = doc.getElementById('ov-detail');
        dpListEl = doc.getElementById('ov-dp-list');
        chipsEl = doc.getElementById('ov-chips');
        var attr = panels.getAttribute('data-ov-mode');
        if (MODES.indexOf(attr) !== -1) mode = attr;
        var toggle = doc.querySelector('.ov-toggle');
        if (toggle) {
            toggle.addEventListener('click', function (ev) {
                var t = ev.target && ev.target.closest ? ev.target.closest('[data-ov-mode-btn]') : null;
                if (t) setMode(t.getAttribute('data-ov-mode-btn'));
            });
        }
        if (stripEl) stripEl.addEventListener('click', onStripClick);
        loadPredictions();
        loadDarkpool();
        refreshLive();
        renderChips();
        observe();
        render();
    }

    if (doc) {
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
        else init();
    }

    if (typeof window !== 'undefined') {
        window.BCSOverview = {
            init: init,
            setMode: setMode,
            refresh: render,
            getMode: function () { return mode; },
            mapSovCall: mapSovCall,
            formatPredDate: formatPredDate,
            mapDarkpoolEntry: mapDarkpoolEntry,
            topDarkpool: topDarkpool,
            readLiveCalls: readLiveCalls,
            readEconChips: readEconChips
        };
    }
})();

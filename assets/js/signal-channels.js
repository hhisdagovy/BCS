/**
 * Signal Channels card carousel v2, tight 20-up grid, single TG handle.
 */

(function (global) {
    'use strict';

    var CHANNELS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL'];
    var ICON_HTML = {
        SPY: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(179,161,125,0.22),rgba(179,161,125,0.06));border-color:rgba(179,161,125,0.28);"><img class="sc2-logo sc2-logo--native" src="/assets/logos/SPY.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        TSLA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,102,102,0.2),rgba(255,102,102,0.05));border-color:rgba(255,102,102,0.28);"><img class="sc2-logo" src="/assets/logos/TSLA.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        META: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(91,158,255,0.2),rgba(91,158,255,0.05));border-color:rgba(91,158,255,0.28);"><img class="sc2-logo" src="/assets/logos/META.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        AAPL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(210,210,210,0.18),rgba(210,210,210,0.05));border-color:rgba(200,200,200,0.25);"><img class="sc2-logo" src="/assets/logos/AAPL.svg" width="22" height="22" alt="" aria-hidden="true" style="filter:invert(1)"></div>',
        NVDA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(143,219,47,0.2),rgba(143,219,47,0.05));border-color:rgba(143,219,47,0.28);"><img class="sc2-logo" src="/assets/logos/NVDA.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        AMZN: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,170,51,0.2),rgba(255,170,51,0.05));border-color:rgba(255,170,51,0.28);"><img class="sc2-logo" src="/assets/logos/AMZN.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        CRM: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(1,118,211,0.2),rgba(1,118,211,0.05));border-color:rgba(1,118,211,0.28);"><img class="sc2-logo" src="/assets/logos/CRM.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        SPCX: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(167,139,250,0.2),rgba(167,139,250,0.05));border-color:rgba(167,139,250,0.28);"><img class="sc2-logo" src="/assets/logos/SPCX.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        MSFT: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(0,164,239,0.2),rgba(0,164,239,0.05));border-color:rgba(0,164,239,0.28);"><img class="sc2-logo" src="/assets/logos/MSFT.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        GOOGL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(251,188,4,0.2),rgba(251,188,4,0.05));border-color:rgba(251,188,4,0.28);"><img class="sc2-logo" src="/assets/logos/GOOGL.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        TSM: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(56,189,248,0.2),rgba(56,189,248,0.05));border-color:rgba(56,189,248,0.28);"><img class="sc2-logo" src="/assets/logos/TSM.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        BABA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,106,0,0.2),rgba(255,106,0,0.05));border-color:rgba(255,106,0,0.28);"><img class="sc2-logo" src="/assets/logos/BABA.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        NFLX: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(229,9,20,0.2),rgba(229,9,20,0.05));border-color:rgba(229,9,20,0.28);"><img class="sc2-logo" src="/assets/logos/NFLX.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        AMD: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(244,63,94,0.2),rgba(244,63,94,0.05));border-color:rgba(244,63,94,0.28);"><img class="sc2-logo" src="/assets/logos/AMD.svg" width="22" height="22" alt="" aria-hidden="true"></div>',
        QQQ: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(129,140,248,0.2),rgba(129,140,248,0.05));border-color:rgba(129,140,248,0.28);"><img class="sc2-logo" src="/assets/logos/QQQ.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        AVGO: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(217,70,239,0.2),rgba(217,70,239,0.05));border-color:rgba(217,70,239,0.28);"><img class="sc2-logo" src="/assets/logos/AVGO.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        PLTR: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(100,116,139,0.2),rgba(100,116,139,0.05));border-color:rgba(100,116,139,0.28);"><img class="sc2-logo" src="/assets/logos/PLTR.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        COIN: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(0,82,255,0.2),rgba(0,82,255,0.05));border-color:rgba(0,82,255,0.28);"><img class="sc2-logo" src="/assets/logos/COIN.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        JPM: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(161,98,7,0.2),rgba(161,98,7,0.05));border-color:rgba(161,98,7,0.28);"><img class="sc2-logo" src="/assets/logos/JPM.png" width="22" height="22" alt="" aria-hidden="true"></div>',
        ORCL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(199,70,52,0.2),rgba(199,70,52,0.05));border-color:rgba(199,70,52,0.28);"><img class="sc2-logo" src="/assets/logos/ORCL.png" width="22" height="22" alt="" aria-hidden="true"></div>'
    };
    var NAMES = {
        SPY: 'S&P 500 ETF Trust',
        TSLA: 'Tesla, Inc.',
        META: 'Meta Platforms',
        AAPL: 'Apple Inc.',
        NVDA: 'NVIDIA Corporation',
        AMZN: 'Amazon.com, Inc.',
        CRM: 'Salesforce, Inc.',
        SPCX: 'SpaceX',
        MSFT: 'Microsoft Corporation',
        GOOGL: 'Alphabet Inc.',
        TSM: 'Taiwan Semiconductor',
        BABA: 'Alibaba Group',
        NFLX: 'Netflix, Inc.',
        AMD: 'Advanced Micro Devices',
        QQQ: 'Invesco QQQ Trust',
        AVGO: 'Broadcom Inc.',
        PLTR: 'Palantir Technologies',
        COIN: 'Coinbase Global, Inc.',
        JPM: 'JPMorgan Chase & Co.',
        ORCL: 'Oracle Corporation'
    };

    var WEATHER_URL = 'https://api.bluechipsignals.online/api/signals/engine-weather';
    var weatherInflight = false;
    var lastWeatherReport = null;

    /* AI scores: the Sov calls from assets/data/daily-predictions.json, moved
     * down from the overview strip. One call per symbol: the card face shows
     * the call, the row shows a compact badge, and the expanded detail
     * carries the reasoning. A call that cannot be shown honestly renders
     * "Unavailable", never a placeholder number. */
    var PREDICTIONS_URL = 'assets/data/daily-predictions.json';
    var aiCalls = null; // symbol -> mapped call, once loaded
    var aiCallsDate = '';

    var AI_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var AI_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function aiEsc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // '2026-11-27' -> 'Fri Nov 27'. UTC noon so no timezone can shift the day.
    function aiFormatDate(iso) {
        if (typeof iso !== 'string') return '';
        var parts = iso.split('-');
        if (parts.length !== 3) return iso;
        var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
        if (isNaN(d.getTime())) return iso;
        return AI_WEEKDAYS[d.getUTCDay()] + ' ' + AI_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
    }

    // Same validation as the overview's mapSovCall: a row that cannot be
    // shown honestly maps to null, never to a placeholder number.
    function mapAiCall(c) {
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

    function aiCallHtml(call) {
        if (!call) return '<span class="sc2-ai-unavailable">AI score unavailable</span>';
        var dirClass = call.direction === 'BULL' ? 'sc2-ai-bull' : 'sc2-ai-bear';
        return '<span class="' + dirClass + '">' + call.direction + ' ' + call.score + '/10</span>';
    }

    function paintAiDetail(detail, call) {
        if (!call) {
            detail.innerHTML = '<div class="sc2-ai-detail-head">AI call</div><div class="sc2-ai-detail-body">AI score unavailable for this symbol.</div>';
            return;
        }
        var head = 'AI call &middot; ' + aiEsc(call.symbol) + ' &middot; ' + aiEsc(call.direction) + ' &middot; ' + aiEsc(call.horizon) + ' &middot; Score ' + call.score + '/10' +
            (aiCallsDate ? ' &middot; ' + aiFormatDate(aiCallsDate) : '');
        var body = aiEsc(call.reasoning) || 'No reasoning published for this call.';
        detail.innerHTML = '<div class="sc2-ai-detail-head">' + head + '</div><div class="sc2-ai-detail-body">' + body + '</div>';
    }

    function paintAiScores(panel) {
        if (!panel) return;
        panel.querySelectorAll('.stock-row[data-ticker]').forEach(function (row) {
            var call = aiCalls ? aiCalls[row.dataset.ticker] : null;
            var faceCall = row.querySelector('[data-ai-call]');
            if (faceCall) faceCall.innerHTML = aiCallHtml(call);
            var badge = row.querySelector('[data-ai-badge]');
            if (badge) {
                badge.innerHTML = call
                    ? '<span class="' + (call.direction === 'BULL' ? 'sc2-ai-bull' : 'sc2-ai-bear') + '">' + call.direction + ' ' + call.score + '</span>'
                    : '<span class="sc2-ai-unavailable">\u2014</span>';
            }
        });
        /* The selected channel's detail is reparented into .sc2-detail-slot,
         * outside its row, so details are painted by their own symbol
         * attribute instead of through the row. */
        panel.querySelectorAll('[data-ai-detail]').forEach(function (detail) {
            var sym = detail.getAttribute('data-ai-detail');
            var call = aiCalls && sym ? aiCalls[sym] : null;
            paintAiDetail(detail, call);
        });
    }

    function loadAiScores(panel) {
        if (typeof fetch !== 'function') {
            paintAiScores(panel);
            return;
        }
        fetch(PREDICTIONS_URL, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (data) {
            var map = {};
            if (data && Array.isArray(data.predictions)) {
                data.predictions.forEach(function (c) {
                    var call = mapAiCall(c);
                    if (call) map[call.symbol] = call;
                });
            }
            aiCalls = map;
            aiCallsDate = (data && typeof data.date === 'string') ? data.date : '';
            paintAiScores(panel);
        }).catch(function () {
            aiCalls = {};
            paintAiScores(panel);
        });
    }

    function weatherMarkup() {
        return '<div class="sc2-weather" data-weather data-state="loading">' +
            '<div class="sc2-weather-heading"><span data-weather-rank>Unranked</span><span class="sc2-weather-state" data-weather-state>Loading</span></div>' +
            '<div class="sc2-weather-r" data-weather-r>...</div>' +
            '<div class="sc2-weather-label">20-day closed R</div>' +
            '<div class="sc2-weather-sample" data-weather-sample>Checking recorded results</div>' +
            '<div class="sc2-weather-streak" data-weather-streak></div></div>';
    }

    function paintWeather(row, engine) {
        var labels = { hot: 'Hot', cold: 'Cold', flat: 'Flat', incomplete: 'Incomplete',
            'no-data': 'No closes', unavailable: 'Unavailable', inactive: 'Not ranked' };
        var ranked = engine && Number.isInteger(engine.rank) && Number.isFinite(engine.total_r);
        var rankEl = row.querySelector('[data-row-rank]');
        if (rankEl) rankEl.textContent = ranked ? '#' + engine.rank : '—';
        row.querySelectorAll('[data-weather]').forEach(function (box) {
            var state = engine ? engine.status : 'inactive';
            box.dataset.state = state;
            box.querySelector('[data-weather-rank]').textContent = ranked ? '#' + engine.rank : 'Unranked';
            box.querySelector('[data-weather-state]').textContent = labels[state] || 'Unavailable';
            box.querySelector('[data-weather-r]').textContent = ranked
                ? (engine.total_r > 0 ? '+' : '') + engine.total_r.toFixed(2) + 'R' : 'N/A';
            var sample = 'Outside the live engine roster';
            if (engine) {
                sample = engine.closed_count + ' closed trades';
                if (state === 'unavailable') sample = 'Recorded results unavailable';
                else if (engine.missing_r) sample += ' / ' + engine.missing_r + ' missing R';
                else if (engine.coverage && engine.coverage.invalid_record_count) sample += ' / incomplete records';
                else if (engine.closed_count > 0 && engine.closed_count < 5) sample += ' / small sample';
            }
            box.querySelector('[data-weather-sample]').textContent = sample;
            var streak = engine && engine.streak;
            var kind = streak && streak.kind;
            var streakText = '';
            if (streak && streak.count > 0 && ranked) {
                if (kind === 'loss') streakText = streak.count + (streak.count === 1 ? ' loss' : ' losses') + ' in a row';
                else if (kind === 'win') streakText = streak.count + (streak.count === 1 ? ' win' : ' wins') + ' in a row';
                else if (kind === 'flat') streakText = streak.count + ' flat close' + (streak.count === 1 ? '' : 's') + ' in a row';
            }
            box.querySelector('[data-weather-streak]').textContent = streakText;
        });
    }

    function formatWeatherTime(value) {
        return new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' });
    }

    function renderWeather(panel, report) {
        if (!report || !Array.isArray(report.engines) || !report.as_of || !report.window_start || !report.window_end) {
            throw new Error('Invalid engine report');
        }
        var track = panel.querySelector('.sc2-carousel-track');
        var rows = Array.from(track.querySelectorAll('.stock-row[data-ticker]'));
        var engines = new Map(report.engines.map(function (engine) { return [engine.ticker, engine]; }));
        var order = new Map(report.engines.map(function (engine, index) { return [engine.ticker, index]; }));
        var focused = document.activeElement;
        rows.forEach(function (row) { paintWeather(row, engines.get(row.dataset.ticker)); });
        var sorted = rows.slice().sort(function (a, b) {
            var ai = order.has(a.dataset.ticker) ? order.get(a.dataset.ticker) : 100;
            var bi = order.has(b.dataset.ticker) ? order.get(b.dataset.ticker) : 100;
            return ai - bi;
        });
        if (sorted.some(function (row, index) { return row !== rows[index]; })) {
            sorted.forEach(function (row) { track.appendChild(row); });
            if (focused && panel.contains(focused)) focused.focus({ preventScroll: true });
        }
        var rankedCount = report.engines.filter(function (engine) { return Number.isInteger(engine.rank); }).length;
        var status = panel.querySelector('#sc2-weather-status');
        if (status) {
            status.textContent = report.window_start + ' to ' + report.window_end + ' / ' + rankedCount + ' of ' + report.engines.length +
                ' live engines ranked / Updated ' + formatWeatherTime(report.as_of) + ' / Refreshes every 30 seconds';
            if (!rankedCount) status.textContent += ' / Waiting for complete recorded results';
        }
        lastWeatherReport = report;
    }

    async function refreshWeather(panel) {
        if (weatherInflight || document.hidden) return;
        weatherInflight = true;
        var controller = new AbortController();
        var timeout = setTimeout(function () { controller.abort(); }, 10000);
        try {
            var response = await fetch(WEATHER_URL, { cache: 'no-store', signal: controller.signal });
            if (!response.ok) throw new Error('Engine report unavailable');
            renderWeather(panel, await response.json());
        } catch (_) {
            var status = panel.querySelector('#sc2-weather-status');
            if (lastWeatherReport) {
                if (status) status.textContent = 'Update delayed. Showing the report from ' +
                    lastWeatherReport.window_end + ', fetched at ' + formatWeatherTime(lastWeatherReport.as_of) + '. Retrying every 30 seconds.';
            } else {
                panel.querySelectorAll('.stock-row[data-ticker]').forEach(function (row) {
                    paintWeather(row, { status: 'unavailable', closed_count: 0 });
                });
                if (status) status.textContent = 'Engine results are unavailable. Rankings will appear when recorded results can be loaded. Retrying every 30 seconds.';
            }
        } finally {
            clearTimeout(timeout);
            weatherInflight = false;
        }
    }

    function buildCardFace(sym) {
        return '<div class="sc2-card-face" role="button" tabindex="0" aria-label="' + sym + ' channel">' +
            '<div class="sc2-card-head">' + (ICON_HTML[sym] || '') +
                '<div class="sc2-card-copy"><div class="sc2-card-sym">' + sym + '</div>' +
                '<div class="sc2-card-name">' + (NAMES[sym] || sym) + '</div></div>' +
            '</div>' +
            '<div class="sc2-ai" data-ai><span class="sc2-ai-label">AI score</span><span class="sc2-ai-call" data-ai-call>Loading&hellip;</span></div>' +
            weatherMarkup() +
        '</div>';
    }

    function injectCardFaces(panel) {
        panel.querySelectorAll('.stock-row[data-ticker]').forEach(function (row) {
            if (row.querySelector('.sc2-card-face')) return;
            var sym = row.getAttribute('data-ticker');
            row.insertAdjacentHTML('afterbegin', buildCardFace(sym));
            var main = row.querySelector('.stock-row-main');
            if (main) {
                main.insertAdjacentHTML('afterbegin', '<span class="sc2-row-rank" data-row-rank>—</span>');
                main.insertAdjacentHTML('beforeend', '<div class="sc2-weather-row">' + weatherMarkup() + '</div>');
                var chevron = main.querySelector('.sc-chevron');
                var badge = '<span class="sc2-ai-badge" data-ai-badge>Loading&hellip;</span>';
                if (chevron) chevron.insertAdjacentHTML('beforebegin', badge);
                else main.insertAdjacentHTML('beforeend', badge);
            }
            var inner = row.querySelector('.sc-detail-inner');
            if (inner && !inner.querySelector('[data-ai-detail]')) {
                inner.insertAdjacentHTML('afterbegin', '<div class="sc2-ai-detail" data-ai-detail="' + sym + '"><div class="sc2-ai-detail-head">AI call</div><div class="sc2-ai-detail-body">Loading AI score&hellip;</div></div>');
            }
        });
    }

    function restoreDetailsToRows(panel) {
        panel.querySelectorAll('.stock-row[data-ticker]').forEach(function (row) {
            var detail = row.querySelector('.stock-row-detail');
            if (!detail && panel._sc2DetailCache && panel._sc2DetailCache[row.dataset.ticker]) {
                row.appendChild(panel._sc2DetailCache[row.dataset.ticker]);
            }
        });
    }

    /* Wide desktop only: the track is a grid at min-width 1201px. Below
     * that it is a horizontal carousel, where the detail belongs below
     * the strip, not inside it. */
    function detailSlotInTrack() {
        return typeof global.matchMedia === 'function'
            && global.matchMedia('(min-width: 1201px)').matches;
    }

    /* Desktop detail placement: the selected channel's detail lives in
     * .sc2-detail-slot, and the slot moves into the track directly below
     * the selected card's row, spanning the full width, instead of
     * sitting at the bottom of the panel. Rows are found by measured
     * top, so the placement stays right at any column count, and hidden
     * rows (zero height) never count. Mobile never moves the slot: the
     * detail lives in the row there. */
    function placeDetailSlot(panel, row) {
        var slot = panel.querySelector('.sc2-detail-slot');
        var track = panel.querySelector('.sc2-carousel-track');
        if (!slot || !track || !row) return;
        if (panel.classList.contains('sc2-grid-mode') || !detailSlotInTrack()) {
            restoreDetailSlotHome(panel);
            return;
        }
        if (!slot._sc2Home) {
            slot._sc2Home = { parent: slot.parentNode, next: slot.nextSibling };
        }
        var top = row.getBoundingClientRect().top;
        var last = row;
        Array.prototype.forEach.call(track.querySelectorAll('.stock-row'), function (card) {
            var rect = card.getBoundingClientRect();
            if (rect.height > 0 && Math.abs(rect.top - top) < 1) last = card;
        });
        if (slot.parentNode === track && slot.previousElementSibling === last) {
            /* Same row: the window is already open under this row. Keep
             * it open and just fade the new info in; no move, no
             * pull-down. */
            slot.classList.add('sc2-slot-open');
            fadeDetailContentIn(slot);
            return;
        }
        if (slot.parentNode !== track || slot.previousElementSibling !== last) {
            track.insertBefore(slot, last.nextSibling);
        }
        /* Re-open the slot from 0 so the detail pulls down out of the
         * row it just landed under, the same 0fr to 1fr pull-down the
         * mobile rows use. The transitions are held off while the slot
         * and its content reset to 0, so they grow and fade in once
         * instead of collapsing and growing back. */
        var inner = slot.querySelector('.sc-detail-inner');
        if (inner) inner.style.transition = 'none';
        slot.style.transition = 'none';
        slot.classList.remove('sc2-slot-open');
        void slot.offsetHeight;
        slot.style.transition = '';
        if (inner) inner.style.transition = '';
        slot.classList.add('sc2-slot-open');
    }

    /* Same-row swap: fade the new info in from just below, without
     * touching the window's height. The transitions are held off while
     * the content resets to its hidden state, so it fades in once. */
    function fadeDetailContentIn(slot) {
        var inner = slot.querySelector('.sc-detail-inner');
        if (!inner) return;
        inner.style.transition = 'none';
        inner.style.opacity = '0';
        inner.style.transform = 'translateY(8px)';
        void inner.offsetHeight;
        inner.style.transition = '';
        inner.style.opacity = '';
        inner.style.transform = '';
    }

    function restoreDetailSlotHome(panel) {
        var slot = panel.querySelector('.sc2-detail-slot');
        if (!slot || !slot._sc2Home) return;
        slot.classList.remove('sc2-slot-open');
        slot._sc2Home.parent.insertBefore(slot, slot._sc2Home.next);
        delete slot._sc2Home;
    }

    function selectChannel(row, panel) {
        if (!row || row.classList.contains('row-locked') || row.classList.contains('row-blurred')) return;
        var guideBtn = panel.querySelector('#sc2-guide-btn');
        if (guideBtn) {
            guideBtn.dataset.ticker = row.dataset.ticker;
            /* Guides exist for the original six only, so the button hides on
               channels with no guides instead of opening nothing. */
            var hasGuides = typeof global.channelHasGuides === 'function'
                ? global.channelHasGuides(row.dataset.ticker)
                : true;
            guideBtn.style.display = hasGuides ? '' : 'none';
        }
        if (panel.classList.contains('sc2-grid-mode')) {
            row.classList.toggle('expanded');
            return;
        }
        if (!panel._sc2DetailCache) panel._sc2DetailCache = {};
        restoreDetailsToRows(panel);
        panel.querySelectorAll('.stock-row').forEach(function (r) {
            r.classList.remove('sc2-selected', 'expanded');
        });
        row.classList.add('sc2-selected', 'expanded');
        var slot = panel.querySelector('.sc2-detail-slot');
        var detail = row.querySelector('.stock-row-detail');
        if (slot && detail) {
            panel._sc2DetailCache[row.dataset.ticker] = detail;
            slot.innerHTML = '';
            slot.appendChild(detail);
        }
        placeDetailSlot(panel, row);

        if (typeof global.renderHeroSignals === 'function' && global.BCSSignals
            && typeof global.BCSSignals.rerenderHero === 'function') {
            global.BCSSignals.rerenderHero();
        }
    }

    function paintUserChip(opts) {
        opts = opts || {};
        if (opts.telegram) {
            var telegram = String(opts.telegram).replace(/^@/, '');
            try { sessionStorage.setItem('bcs_nav_telegram', telegram); } catch (_) {}
            if (typeof global.BCSUpdateMemberMenu === 'function') global.BCSUpdateMemberMenu({ telegram: telegram });
            return;
        }
        if (typeof global.BCSUpdateMemberMenu === 'function') global.BCSUpdateMemberMenu({ telegram: '' });
    }

    global.sc2SetTelegramUser = function (username) {
        if (username) paintUserChip({ telegram: String(username).replace(/^@/, '') });
    };

    /* Select a channel by ticker (used by dashboard-app.js after it hides the
     * rows the viewer may not see, so the detail never shows a hidden one). */
    global.sc2SelectChannel = function (ticker) {
        var panel = document.querySelector('.card-stocks.sc2-panel');
        if (!panel) return false;
        var row = panel.querySelector('.stock-row[data-ticker="' + String(ticker || '').toUpperCase() + '"]');
        if (!row) return false;
        selectChannel(row, panel);
        return true;
    };

    global.sc2MapAiCall = mapAiCall;
    global.sc2AiFormatDate = aiFormatDate;

    function bindCarousel(panel) {
        var viewport = panel.querySelector('.sc2-carousel-viewport');
        var prevBtn = panel.querySelector('.sc2-nav-prev');
        var nextBtn = panel.querySelector('.sc2-nav-next');

        if (prevBtn && viewport) {
            prevBtn.addEventListener('click', function () {
                viewport.scrollBy({ left: -viewport.clientWidth * 0.9, behavior: 'smooth' });
            });
        }
        if (nextBtn && viewport) {
            nextBtn.addEventListener('click', function () {
                viewport.scrollBy({ left: viewport.clientWidth * 0.9, behavior: 'smooth' });
            });
        }
    }

    function initSignalChannels() {
        var panel = document.querySelector('.card-stocks.sc2-panel');
        if (!panel) return;

        injectCardFaces(panel);
        bindCarousel(panel);
        loadAiScores(panel);

        var first = panel.querySelector('.stock-row[data-ticker]');
        if (first) selectChannel(first, panel);
        paintUserChip();
        refreshWeather(panel);
        setInterval(function () { refreshWeather(panel); }, 30000);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) refreshWeather(panel);
        });

        panel.addEventListener('keydown', function (e) {
            var face = e.target.closest('.sc2-card-face');
            if (face && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                selectChannel(face.closest('.stock-row'), panel);
            }
        });

        panel.addEventListener('click', function (e) {
            var face = e.target.closest('.sc2-card-face');
            if (face && !panel.classList.contains('sc2-grid-mode')) {
                selectChannel(face.closest('.stock-row'), panel);
            }
        });

        var guideBtn = panel.querySelector('#sc2-guide-btn');
        if (guideBtn) {
            guideBtn.addEventListener('click', function () {
                if (typeof global.openGuideModal === 'function') {
                    global.openGuideModal(guideBtn.dataset.ticker || 'SPY');
                }
            });
        }

        /* No toggle: mobile is always the rows view, desktop is always the
         * cards view. The mode follows the 768px breakpoint and flips on
         * resize, with the same selection and detail transitions the old
         * toggle used. */
        var applyChannelMode = function () {
            var mobile = window.matchMedia('(max-width: 768px)').matches;
            if (mobile === panel.classList.contains('sc2-grid-mode')) return;
            panel.classList.toggle('sc2-grid-mode', mobile);
            if (mobile) {
                restoreDetailsToRows(panel);
                panel.querySelectorAll('.stock-row').forEach(function (r) {
                    r.classList.remove('sc2-selected', 'expanded');
                });
                var slot = panel.querySelector('.sc2-detail-slot');
                if (slot) slot.innerHTML = '';
                restoreDetailSlotHome(panel);
            } else if (first) {
                selectChannel(panel.querySelector('.sc2-selected') || first, panel);
            }
        };
        applyChannelMode();
        var channelMq = window.matchMedia('(max-width: 768px)');
        if (channelMq.addEventListener) channelMq.addEventListener('change', applyChannelMode);
        else if (channelMq.addListener) channelMq.addListener(applyChannelMode);

        /* The track is a grid only at min-width 1201px; crossing that
         * line turns it into a horizontal carousel, where the detail
         * belongs below the strip. Re-place the slot for the current
         * selection whenever the line is crossed. */
        var wideMq = window.matchMedia('(min-width: 1201px)');
        var applyDetailPlacement = function () {
            if (panel.classList.contains('sc2-grid-mode')) return;
            var selected = panel.querySelector('.stock-row.sc2-selected');
            if (selected) placeDetailSlot(panel, selected);
        };
        if (wideMq.addEventListener) wideMq.addEventListener('change', applyDetailPlacement);
        else if (wideMq.addListener) wideMq.addListener(applyDetailPlacement);

    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSignalChannels);
    } else {
        initSignalChannels();
    }
})(window);

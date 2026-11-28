/**
 * Signal Channels card carousel v2, tight 10-up grid, single TG handle.
 */

(function (global) {
    'use strict';

    var CHANNELS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL'];
    var ICON_HTML = {
        SPY: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(179,161,125,0.22),rgba(179,161,125,0.06));border-color:rgba(179,161,125,0.28);color:var(--primary-gold);"><img class="bcs-icon" src="/assets/icons/performance.svg" width="24" height="24" alt="" aria-hidden="true"></div>',
        TSLA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,102,102,0.2),rgba(255,102,102,0.05));border-color:rgba(255,102,102,0.28);color:#ff6666;"><img class="bcs-icon" src="/assets/icons/bolt.svg" width="24" height="24" alt="" aria-hidden="true"></div>',
        META: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(91,158,255,0.2),rgba(91,158,255,0.05));border-color:rgba(91,158,255,0.28);color:#5b9eff;"><i class="fab fa-meta"></i></div>',
        AAPL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(210,210,210,0.18),rgba(210,210,210,0.05));border-color:rgba(200,200,200,0.25);color:#d0d0d0;"><i class="fab fa-apple"></i></div>',
        NVDA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(143,219,47,0.2),rgba(143,219,47,0.05));border-color:rgba(143,219,47,0.28);color:#8fdb2f;"><img class="bcs-icon" src="/assets/icons/chip.svg" width="24" height="24" alt="" aria-hidden="true"></div>',
        AMZN: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,170,51,0.2),rgba(255,170,51,0.05));border-color:rgba(255,170,51,0.28);color:#ffaa33;"><i class="fab fa-amazon"></i></div>',
        CRM: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(1,118,211,0.2),rgba(1,118,211,0.05));border-color:rgba(1,118,211,0.28);color:#0176d3;"><i class="fab fa-salesforce"></i></div>',
        SPCX: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(167,139,250,0.2),rgba(167,139,250,0.05));border-color:rgba(167,139,250,0.28);color:#a78bfa;"><img class="bcs-icon" src="/assets/icons/trend-chart.svg" width="24" height="24" alt="" aria-hidden="true"></div>',
        MSFT: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(0,164,239,0.2),rgba(0,164,239,0.05));border-color:rgba(0,164,239,0.28);color:#00a4ef;"><i class="fab fa-microsoft"></i></div>',
        GOOGL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(251,188,4,0.2),rgba(251,188,4,0.05));border-color:rgba(251,188,4,0.28);color:#fbbc04;"><i class="fab fa-google"></i></div>'
    };
    var NAMES = {
        SPY: 'S&P 500 ETF Trust',
        TSLA: 'Tesla, Inc.',
        META: 'Meta Platforms',
        AAPL: 'Apple Inc.',
        NVDA: 'NVIDIA Corporation',
        AMZN: 'Amazon.com, Inc.',
        CRM: 'Salesforce, Inc.',
        SPCX: 'S&P 500 ETF',
        MSFT: 'Microsoft Corporation',
        GOOGL: 'Alphabet Inc.'
    };

    var WEATHER_URL = 'https://api.bluechipsignals.online/api/signals/engine-weather';
    var weatherInflight = false;
    var lastWeatherReport = null;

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

    function selectChannel(row, panel) {
        if (!row || row.classList.contains('row-locked')) return;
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
            } else if (first) {
                selectChannel(panel.querySelector('.sc2-selected') || first, panel);
            }
        };
        applyChannelMode();
        var channelMq = window.matchMedia('(max-width: 768px)');
        if (channelMq.addEventListener) channelMq.addEventListener('change', applyChannelMode);
        else if (channelMq.addListener) channelMq.addListener(applyChannelMode);

    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSignalChannels);
    } else {
        initSignalChannels();
    }
})(window);

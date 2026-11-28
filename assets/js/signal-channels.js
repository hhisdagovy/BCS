/**
 * Signal Channels card carousel v2, live sparklines, tight 10-up grid, single TG handle.
 * Sparklines use Twelve Data (Finnhub candle is not on our plan).
 */
import { TWELVE_DATA_API } from './config.js';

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

    var sparkCache = {};
    var quoteDirCache = {};
    var sparkBatchInflight = null;
    var SPARK_BARS = 8;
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

    function sentimentLabel(change) {
        return change == null ? 'Stock direction unavailable' : change >= 0 ? 'Stock bullish' : 'Stock bearish';
    }

    function closesToSparkPath(closes, width, height, pad) {
        if (!closes || !closes.length) return '';
        var slice = closes.slice(-Math.min(closes.length, SPARK_BARS));
        var min = Math.min.apply(null, slice);
        var max = Math.max.apply(null, slice);
        var range = max - min;
        var padY = Math.max(range * 0.12, min * 0.0015, 0.01);
        min -= padY;
        max += padY;
        range = max - min;
        var innerW = width - pad * 2;
        var innerH = height - pad * 2;
        return slice.map(function (v, i) {
            var x = pad + (i / Math.max(slice.length - 1, 1)) * innerW;
            var y = pad + innerH - ((v - min) / range) * innerH;
            return (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
        }).join(' ');
    }

    function sparkDirection(sym, closes) {
        if (quoteDirCache[sym]) return quoteDirCache[sym];
        if (!closes || closes.length < 2) return 'up';
        return closes[closes.length - 1] >= closes[closes.length - 2] ? 'up' : 'down';
    }

    function renderSparkline(row, closes, dir) {
        var spark = row.querySelector('.sc2-sparkline');
        if (!spark) return;
        var tone = dir === 'down' ? 'down' : 'up';
        var stroke = tone === 'down' ? '#f87171' : '#4ade80';
        spark.classList.remove('up', 'down', 'loading');
        spark.classList.add(tone);
        var path = spark.querySelector('.sc2-spark-line');
        var area = spark.querySelector('.sc2-spark-area');
        var d = closesToSparkPath(closes, 76, 28, 2);
        if (path) {
            path.setAttribute('d', d || 'M2,14 L74,14');
            path.setAttribute('stroke', stroke);
        }
        if (area) {
            if (d) area.setAttribute('d', d + ' L74,28 L2,28 Z');
            area.setAttribute('fill', stroke);
        }
    }

    function parseTwelveCloses(entry) {
        if (!entry || !entry.values || !entry.values.length) return null;
        var closes = entry.values.slice().reverse().map(function (v) {
            return parseFloat(v.close);
        }).filter(function (n) { return !isNaN(n); });
        return closes.length ? closes : null;
    }

    async function fetchSparkBatch() {
        var key = 'sc2_spark8_' + new Date().toISOString().slice(0, 10);
        try {
            var cached = sessionStorage.getItem(key);
            if (cached) return JSON.parse(cached);
        } catch (_) {}

        if (Object.keys(sparkCache).length === CHANNELS.length) {
            var fromMem = {};
            CHANNELS.forEach(function (sym) { fromMem[sym] = sparkCache[sym]; });
            return fromMem;
        }

        if (!TWELVE_DATA_API || String(TWELVE_DATA_API).indexOf('%%') !== -1) return null;
        if (sparkBatchInflight) return sparkBatchInflight;

        var url = 'https://api.twelvedata.com/time_series'
            + '?symbol=' + CHANNELS.join(',')
            + '&interval=1day'
            + '&outputsize=' + SPARK_BARS
            + '&apikey=' + TWELVE_DATA_API;

        sparkBatchInflight = fetch(url)
            .then(function (r) { return r.json(); })
            .then(function (data) {
                sparkBatchInflight = null;
                if (!data || typeof data !== 'object') return null;
                var out = {};
                CHANNELS.forEach(function (sym) {
                    var closes = parseTwelveCloses(data[sym]);
                    if (closes) {
                        out[sym] = closes;
                        sparkCache[sym] = closes;
                    }
                });
                if (!Object.keys(out).length) return null;
                try { sessionStorage.setItem(key, JSON.stringify(out)); } catch (_) {}
                return out;
            })
            .catch(function () {
                sparkBatchInflight = null;
                return null;
            });

        return sparkBatchInflight;
    }

    async function loadSparklines() {
        CHANNELS.forEach(function (sym) {
            var row = document.querySelector('.stock-row[data-ticker="' + sym + '"]');
            var spark = row && row.querySelector('.sc2-sparkline');
            if (spark) spark.classList.add('loading');
        });

        var batch = await fetchSparkBatch();
        CHANNELS.forEach(function (sym) {
            var row = document.querySelector('.stock-row[data-ticker="' + sym + '"]');
            if (!row) return;
            var spark = row.querySelector('.sc2-sparkline');
            var closes = batch && batch[sym];
            if (!closes) {
                if (spark) {
                    spark.classList.remove('loading', 'up', 'down');
                    spark.setAttribute('aria-label', 'Stock price history unavailable');
                    spark.querySelectorAll('path').forEach(function (path) { path.setAttribute('d', ''); });
                }
                return;
            }
            renderSparkline(row, closes, sparkDirection(sym, closes));
        });
    }

    function buildCardFace(sym) {
        return '<div class="sc2-card-face" role="button" tabindex="0" aria-label="' + sym + ' channel">' +
            '<div class="sc2-card-head">' + (ICON_HTML[sym] || '') +
                '<div class="sc2-card-copy"><div class="sc2-card-sym">' + sym + '</div>' +
                '<div class="sc2-card-name">' + (NAMES[sym] || sym) + '</div></div>' +
            '</div>' +
            weatherMarkup() +
            '<div class="sc2-quote-block sc-quote loading" data-quote>' +
                '<span class="sc2-quote-label">Stock price</span>' +
                '<span class="sc-price">—</span>' +
                '<span class="sc-change">—</span>' +
            '</div>' +
            '<svg class="sc2-sparkline up loading" viewBox="0 0 76 28" preserveAspectRatio="none" role="img" aria-label="Stock price over eight daily closes">' +
                '<path class="sc2-spark-area" d=""></path>' +
                '<path class="sc2-spark-line" d="M2,14 L74,14"></path>' +
            '</svg>' +
            '<div class="sc2-sentiment" data-sentiment><span>Stock direction unavailable</span></div>' +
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

    function updateCardQuotes(quotes) {
        if (!quotes || !quotes.forEach) return;
        quotes.forEach(function (q) {
            var row = document.querySelector('.stock-row[data-ticker="' + q.sym + '"]');
            if (!row) return;
            var dir = (q.change == null || q.change >= 0) ? 'up' : 'down';
            if (CHANNELS.indexOf(q.sym) !== -1) quoteDirCache[q.sym] = dir;
            var sign = (q.change != null && q.change >= 0) ? '+' : '';
            var price = q.price != null ? '$' + q.price.toFixed(2) : '—';
            var chg = q.change != null ? sign + q.change.toFixed(2) + '%' : '—';

            row.querySelectorAll('[data-quote]').forEach(function (quoteEl) {
                quoteEl.classList.remove('loading');
                var pEl = quoteEl.querySelector('.sc-price');
                var cEl = quoteEl.querySelector('.sc-change');
                if (pEl) pEl.textContent = price;
                if (cEl) {
                    cEl.textContent = chg;
                    cEl.className = 'sc-change ' + dir;
                }
            });

            var sent = row.querySelector('[data-sentiment]');
            if (sent) {
                sent.classList.remove('up', 'down');
                sent.classList.add(dir);
                var span = sent.querySelector('span');
                if (span) span.textContent = sentimentLabel(q.change);
            }

            if (CHANNELS.indexOf(q.sym) !== -1 && sparkCache[q.sym]) {
                renderSparkline(row, sparkCache[q.sym], dir);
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
        loadSparklines();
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

        var gridBtn = panel.querySelector('.sc2-grid-toggle');
        var guideBtn = panel.querySelector('#sc2-guide-btn');
        if (guideBtn) {
            guideBtn.addEventListener('click', function () {
                if (typeof global.openGuideModal === 'function') {
                    global.openGuideModal(guideBtn.dataset.ticker || 'SPY');
                }
            });
        }
        if (gridBtn) {
            gridBtn.addEventListener('click', function () {
                var on = panel.classList.toggle('sc2-grid-mode');
                gridBtn.classList.toggle('is-active', on);
                gridBtn.innerHTML = on
                    ? '<img class="bcs-icon" src="/assets/icons/layers.svg" width="24" height="24" alt="" aria-hidden="true"><span>Card View</span>'
                    : '<img class="bcs-icon" src="/assets/icons/sectors.svg" width="24" height="24" alt="" aria-hidden="true"><span>Grid View</span>';
                if (on) {
                    restoreDetailsToRows(panel);
                    panel.querySelectorAll('.stock-row').forEach(function (r) {
                        r.classList.remove('sc2-selected', 'expanded');
                    });
                    var slot = panel.querySelector('.sc2-detail-slot');
                    if (slot) slot.innerHTML = '';
                } else if (first) {
                    selectChannel(panel.querySelector('.sc2-selected') || first, panel);
                }
            });
        }

    }

    global.sc2OnQuotesUpdate = updateCardQuotes;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSignalChannels);
    } else {
        initSignalChannels();
    }
})(window);

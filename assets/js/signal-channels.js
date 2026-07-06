/**
 * Signal Channels card carousel v2 — live sparklines, tight 6-up grid, single TG handle.
 * Sparklines use Twelve Data (Finnhub candle is not on our plan).
 */
import { TWELVE_DATA_API } from './config.js';

(function (global) {
    'use strict';

    var CHANNELS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
    var ICON_HTML = {
        SPY: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(179,161,125,0.22),rgba(179,161,125,0.06));border-color:rgba(179,161,125,0.28);color:var(--primary-gold);"><i class="fas fa-chart-bar"></i></div>',
        TSLA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,102,102,0.2),rgba(255,102,102,0.05));border-color:rgba(255,102,102,0.28);color:#ff6666;"><i class="fas fa-bolt"></i></div>',
        META: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(91,158,255,0.2),rgba(91,158,255,0.05));border-color:rgba(91,158,255,0.28);color:#5b9eff;"><i class="fab fa-meta"></i></div>',
        AAPL: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(210,210,210,0.18),rgba(210,210,210,0.05));border-color:rgba(200,200,200,0.25);color:#d0d0d0;"><i class="fab fa-apple"></i></div>',
        NVDA: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(143,219,47,0.2),rgba(143,219,47,0.05));border-color:rgba(143,219,47,0.28);color:#8fdb2f;"><i class="fas fa-microchip"></i></div>',
        AMZN: '<div class="stock-ticker-icon" style="background:linear-gradient(135deg,rgba(255,170,51,0.2),rgba(255,170,51,0.05));border-color:rgba(255,170,51,0.28);color:#ffaa33;"><i class="fab fa-amazon"></i></div>'
    };
    var NAMES = {
        SPY: 'S&P 500 ETF Trust',
        TSLA: 'Tesla, Inc.',
        META: 'Meta Platforms',
        AAPL: 'Apple Inc.',
        NVDA: 'NVIDIA Corporation',
        AMZN: 'Amazon.com, Inc.'
    };

    var sparkCache = {};
    var quoteDirCache = {};
    var sparkBatchInflight = null;
    var SPARK_BARS = 8;

    function sentimentLabel(change) {
        return (change == null || change >= 0) ? 'Bullish' : 'Bearish';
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
                if (spark) spark.classList.remove('loading');
                return;
            }
            renderSparkline(row, closes, sparkDirection(sym, closes));
        });
    }

    function buildCardFace(sym) {
        return '<div class="sc2-card-face" role="button" tabindex="0" aria-label="' + sym + ' channel">' +
            '<button type="button" class="sc2-fav-btn" aria-label="Favorite ' + sym + '"><i class="far fa-star"></i></button>' +
            '<div class="sc2-card-head">' + (ICON_HTML[sym] || '') +
                '<div><div class="sc2-card-sym">' + sym + '</div>' +
                '<div class="sc2-card-name">' + (NAMES[sym] || sym) + '</div></div>' +
            '</div>' +
            '<div class="sc2-quote-block sc-quote loading" data-quote>' +
                '<span class="sc-price">—</span>' +
                '<span class="sc-change">—</span>' +
            '</div>' +
            '<svg class="sc2-sparkline up loading" viewBox="0 0 76 28" preserveAspectRatio="none" aria-hidden="true">' +
                '<path class="sc2-spark-area" d=""></path>' +
                '<path class="sc2-spark-line" d="M2,14 L74,14"></path>' +
            '</svg>' +
            '<div class="sc2-sentiment up" data-sentiment><i class="fas fa-heart"></i><span>Bullish</span></div>' +
        '</div>';
    }

    function injectCardFaces(panel) {
        panel.querySelectorAll('.stock-row[data-ticker]').forEach(function (row) {
            if (row.querySelector('.sc2-card-face')) return;
            var sym = row.getAttribute('data-ticker');
            row.insertAdjacentHTML('afterbegin', buildCardFace(sym));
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
        var chip = document.getElementById('sc2-user-chip');
        if (!chip) return;
        opts = opts || {};
        if (opts.telegram) {
            chip.classList.add('is-linked');
            chip.innerHTML = '<i class="fab fa-telegram"></i> @' + opts.telegram + '<span class="sc2-tg-dot"></span>';
            return;
        }
        chip.classList.remove('is-linked');
        var name = document.getElementById('welcomeName');
        var handle = name && name.textContent && name.textContent !== 'there'
            ? '@' + name.textContent.toLowerCase().replace(/\s+/g, '')
            : '@member';
        chip.innerHTML = '<i class="fas fa-chevron-down"></i> ' + handle;
    }

    global.sc2SetTelegramUser = function (username) {
        if (username) paintUserChip({ telegram: String(username).replace(/^@/, '') });
    };

    function syncEarningsTag() {
        var tag = document.getElementById('sc2-earnings-soon');
        if (!tag) return;
        var soon = document.querySelector('#earnings-row .earnings-chip.soon');
        if (soon) {
            tag.textContent = soon.textContent.trim();
            tag.classList.add('soon');
            tag.hidden = false;
        } else {
            tag.hidden = true;
        }
    }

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
        syncEarningsTag();
        loadSparklines();

        panel.addEventListener('click', function (e) {
            var fav = e.target.closest('.sc2-fav-btn');
            if (fav) {
                e.stopPropagation();
                fav.classList.toggle('is-on');
                var icon = fav.querySelector('i');
                if (icon) {
                    icon.classList.toggle('far', !fav.classList.contains('is-on'));
                    icon.classList.toggle('fas', fav.classList.contains('is-on'));
                }
                return;
            }

            var face = e.target.closest('.sc2-card-face');
            if (face && !panel.classList.contains('sc2-grid-mode')) {
                selectChannel(face.closest('.stock-row'), panel);
            }
        });

        var gridBtn = panel.querySelector('.sc2-grid-toggle');
        if (gridBtn) {
            gridBtn.addEventListener('click', function () {
                var on = panel.classList.toggle('sc2-grid-mode');
                gridBtn.classList.toggle('is-active', on);
                gridBtn.innerHTML = on
                    ? '<i class="fas fa-grip-horizontal"></i> Card View'
                    : '<i class="fas fa-table-cells"></i> Grid View';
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

        var earnRow = document.getElementById('earnings-row');
        if (earnRow && typeof MutationObserver !== 'undefined') {
            new MutationObserver(syncEarningsTag).observe(earnRow, { childList: true, subtree: true });
        }
    }

    global.sc2OnQuotesUpdate = updateCardQuotes;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSignalChannels);
    } else {
        initSignalChannels();
    }
})(window);
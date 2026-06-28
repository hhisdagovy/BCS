/**
 * Signal Channels card carousel — dashboard bento redesign.
 */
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

    function sparkPoints(change) {
        var up = change == null || change >= 0;
        return up
            ? '2,24 14,20 26,16 38,12 50,9 62,7 74,5'
            : '2,6 14,9 26,12 38,14 50,16 62,18 74,22';
    }

    function sentimentLabel(change) {
        return (change == null || change >= 0) ? 'Bullish' : 'Bearish';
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
            '<svg class="sc2-sparkline up" viewBox="0 0 76 28" aria-hidden="true">' +
                '<path d="M' + sparkPoints(1) + '"></path>' +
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
            var sign = (q.change != null && q.change >= 0) ? '+' : '';
            var price = q.price != null ? '$' + q.price.toFixed(2) : '—';
            var chg = q.change != null ? sign + q.change.toFixed(2) + '%' : '—';

            var faceQuote = row.querySelector('.sc2-card-face [data-quote]');
            if (faceQuote) {
                faceQuote.classList.remove('loading');
                var pEl = faceQuote.querySelector('.sc-price');
                var cEl = faceQuote.querySelector('.sc-change');
                if (pEl) pEl.textContent = price;
                if (cEl) {
                    cEl.textContent = chg;
                    cEl.className = 'sc-change ' + dir;
                }
            }

            var spark = row.querySelector('.sc2-sparkline');
            if (spark) {
                spark.classList.remove('up', 'down');
                spark.classList.add(dir);
                var path = spark.querySelector('path');
                if (path) path.setAttribute('d', 'M' + sparkPoints(q.change));
            }

            var sent = row.querySelector('[data-sentiment]');
            if (sent) {
                sent.classList.remove('up', 'down');
                sent.classList.add(dir);
                var span = sent.querySelector('span');
                if (span) span.textContent = sentimentLabel(q.change);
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
    }

    function syncDots(panel, viewport, dotsEl) {
        if (!dotsEl || !viewport) return;
        var rows = panel.querySelectorAll('.stock-row[data-ticker]');
        var pageCount = Math.max(1, Math.ceil(rows.length / 3));
        dotsEl.innerHTML = '';
        for (var i = 0; i < pageCount; i++) {
            var dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'sc2-dot' + (i === 0 ? ' active' : '');
            dot.setAttribute('aria-label', 'Page ' + (i + 1));
            dot.dataset.page = String(i);
            dotsEl.appendChild(dot);
        }
    }

    function scrollToPage(viewport, page, panel) {
        var rows = panel.querySelectorAll('.stock-row[data-ticker]');
        var idx = page * 3;
        var target = rows[idx];
        if (!target || !viewport) return;
        viewport.scrollTo({ left: target.offsetLeft - 8, behavior: 'smooth' });
    }

    function updateDotsFromScroll(viewport, dotsEl) {
        if (!viewport || !dotsEl) return;
        var scrollLeft = viewport.scrollLeft;
        var max = viewport.scrollWidth - viewport.clientWidth || 1;
        var ratio = scrollLeft / max;
        var dots = dotsEl.querySelectorAll('.sc2-dot');
        var active = Math.round(ratio * Math.max(0, dots.length - 1));
        dots.forEach(function (d, i) {
            d.classList.toggle('active', i === active);
        });
    }

    function syncUserChip() {
        var chip = document.getElementById('sc2-user-chip');
        if (!chip) return;
        var tg = document.querySelector('.tg-status-chip.tg-linked');
        if (tg && tg.textContent.indexOf('@') !== -1) {
            chip.textContent = tg.textContent.trim().split('\n')[0];
            return;
        }
        var name = document.getElementById('welcomeName');
        chip.textContent = name && name.textContent ? '@' + name.textContent.toLowerCase().replace(/\s+/g, '') : '@member';
    }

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

    function initSignalChannels() {
        var panel = document.querySelector('.card-stocks.sc2-panel');
        if (!panel) return;

        injectCardFaces(panel);

        var viewport = panel.querySelector('.sc2-carousel-viewport');
        var prevBtn = panel.querySelector('.sc2-nav-prev');
        var nextBtn = panel.querySelector('.sc2-nav-next');
        var dotsEl = panel.querySelector('.sc2-dots');
        var gridBtn = panel.querySelector('.sc2-grid-toggle');
        var first = panel.querySelector('.stock-row[data-ticker]');

        syncDots(panel, viewport, dotsEl);
        if (first) selectChannel(first, panel);
        syncUserChip();
        syncEarningsTag();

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
                return;
            }

            if (e.target.closest('.sc2-dot')) {
                var page = parseInt(e.target.closest('.sc2-dot').dataset.page, 10) || 0;
                scrollToPage(viewport, page, panel);
            }
        });

        if (prevBtn && viewport) {
            prevBtn.addEventListener('click', function () {
                viewport.scrollBy({ left: -viewport.clientWidth * 0.85, behavior: 'smooth' });
            });
        }
        if (nextBtn && viewport) {
            nextBtn.addEventListener('click', function () {
                viewport.scrollBy({ left: viewport.clientWidth * 0.85, behavior: 'smooth' });
            });
        }
        if (viewport) {
            viewport.addEventListener('scroll', function () {
                updateDotsFromScroll(viewport, dotsEl);
            }, { passive: true });
        }

        if (gridBtn) {
            gridBtn.addEventListener('click', function () {
                var on = panel.classList.toggle('sc2-grid-mode');
                gridBtn.classList.toggle('is-active', on);
                gridBtn.innerHTML = on
                    ? '<i class="fas fa-grip-horizontal"></i> Card View'
                    : '<i class="fas fa-table-cells"></i> Grid View';
                if (on) {
                    restoreDetailsToRows(panel);
                    panel.querySelector('.sc2-detail-slot').innerHTML = '';
                } else if (first) {
                    selectChannel(panel.querySelector('.sc2-selected') || first, panel);
                }
            });
        }

        var earnRow = document.getElementById('earnings-row');
        if (earnRow && typeof MutationObserver !== 'undefined') {
            new MutationObserver(syncEarningsTag).observe(earnRow, { childList: true, subtree: true });
        }

        setInterval(syncUserChip, 5000);
    }

    global.sc2OnQuotesUpdate = updateCardQuotes;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSignalChannels);
    } else {
        initSignalChannels();
    }
})(window);
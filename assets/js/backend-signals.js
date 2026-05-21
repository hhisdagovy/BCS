(function () {
    const BACKEND_URL = 'https://bluechipsignals-production.up.railway.app';

    const TICKERS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];

    const STOCK_STYLES = {
        SPY:  { bg: 'rgba(179,161,125,0.15)', color: '#c9b037', top: 'linear-gradient(90deg,#c9b037,#e2cfb5)' },
        TSLA: { bg: 'rgba(232,33,39,0.12)',   color: '#e82127', top: 'linear-gradient(90deg,#e82127,#ff6b6b)' },
        META: { bg: 'rgba(91,158,255,0.12)',   color: '#5b9eff', top: 'linear-gradient(90deg,#5b9eff,#93c5fd)' },
        AAPL: { bg: 'rgba(216,216,216,0.14)',  color: '#d8d8d8', top: 'linear-gradient(90deg,#c8c8c8,#e8e8e8)' },
        NVDA: { bg: 'rgba(118,185,0,0.12)',    color: '#76b900', top: 'linear-gradient(90deg,#76b900,#a3e635)' },
        AMZN: { bg: 'rgba(255,153,0,0.12)',    color: '#ff9900', top: 'linear-gradient(90deg,#ff9900,#fbbf24)' },
    };

    /* ── Module-level state ── */
    var _tickerFilter    = null;   // hard lock for single-channel users (null = bundle/all)
    var _limit           = 9;
    var _interval        = null;
    var _allSignals      = [];     // cached last fetch result
    var _activeTicker    = 'ALL';  // user-selected filter pill
    var _activeDirection = 'ALL';  // 'ALL' | 'CALL' | 'PUT'
    var _supabaseClient  = null;   // set via BCSSignals.init({ supabase })
    /** @type {Record<string, boolean>|null|undefined} null/undefined = all channels on */
    var _channelEnabled  = null;

    /* ── Carousel state ── */
    var _carouselIndex        = 0;
    var _carouselSignals      = [];     // current filtered set rendered in carousel
    var _autoplayTimer        = null;   // auto-rotate interval
    var _carouselClickWired   = false;  // ensure click handler is attached only once

    /* ── View mode: 'carousel' | 'grid' ── */
    var _viewMode = (function () {
        try { return localStorage.getItem('bcs_signal_view') || 'carousel'; } catch (_) { return 'carousel'; }
    }());

    /* ── Refresh label state ── */
    var _lastFetchTs       = null;
    var _refreshLabelTimer = null;

    /* ── Helpers ── */
    function timeAgo(ts) {
        const diff = Math.floor((Date.now() - new Date(ts + 'Z').getTime()) / 1000);
        if (diff < 60)    return diff + 's ago';
        if (diff < 3600)  return Math.floor(diff / 60) + 'm ago';
        if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
        return Math.floor(diff / 86400) + 'd ago';
    }

    function formatExp(exp) {
        if (!exp) return '-';
        try {
            const d = new Date(exp + 'T12:00:00');
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        } catch (_) { return exp; }
    }

    /* Returns { label, cls } where cls is '' | 'soon' | 'urgent' | 'expired' */
    function formatExpWithUrgency(exp) {
        if (!exp) return { label: '-', cls: '' };
        try {
            var d = new Date(exp + 'T12:00:00');
            var now = new Date();
            var todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            var expMidnight   = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            var diffDays = Math.round((expMidnight - todayMidnight) / 86400000);
            var datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            if (diffDays < 0)   return { label: 'Exp ' + datePart + ' · EXPIRED', cls: 'expired' };
            if (diffDays === 0) return { label: 'Exp TODAY', cls: 'urgent' };
            if (diffDays <= 3)  return { label: 'Exp ' + datePart + ' · ' + diffDays + 'd left', cls: 'soon' };
            return { label: 'Exp ' + datePart, cls: '' };
        } catch (_) { return { label: exp, cls: '' }; }
    }

    /* ── Refresh label (dynamic "Updated Xs ago") ── */
    function _updateRefreshLabel() {
        var el = document.getElementById('signals-refresh-note');
        if (!el) return;
        if (!_lastFetchTs) {
            el.innerHTML = '<i class="fas fa-rotate"></i> Refreshing…';
            return;
        }
        var secs = Math.floor((Date.now() - _lastFetchTs) / 1000);
        var text = secs < 5 ? 'just now' : secs < 60 ? secs + 's ago' : Math.floor(secs / 60) + 'm ago';
        el.innerHTML = '<i class="fas fa-rotate"></i> Updated ' + text;
    }

    function _startRefreshLabel() {
        _lastFetchTs = Date.now();
        _updateRefreshLabel();
        if (_refreshLabelTimer) clearInterval(_refreshLabelTimer);
        _refreshLabelTimer = setInterval(_updateRefreshLabel, 15000);
    }

    /* ── Fetch (REST fallback only) ── */
    async function fetchSignalsREST() {
        try {
            const res = await fetch(BACKEND_URL + '/api/signals/latest?limit=' + _limit, { cache: 'no-store' });
            const data = await res.json();
            return data.signals || [];
        } catch (e) {
            console.warn('[BCS] Could not reach backend:', e);
            return null;
        }
    }

    /* ── Card builder ── */
    function buildCard(s) {
        const style    = STOCK_STYLES[s.stock] || { bg: 'rgba(201,176,55,0.1)', color: '#c9b037', top: 'linear-gradient(90deg,#c9b037,#e2cfb5)' };
        const isCall   = (s.contract.type || '').toLowerCase() === 'call';
        const dirClass = isCall ? 'call' : 'put';
        const dirIcon  = isCall ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
        const dirLabel = isCall ? 'CALL' : 'PUT';
        const strike   = s.contract.strike  != null ? '$' + parseFloat(s.contract.strike).toFixed(2)  : '-';
        const premium  = s.contract.premium != null ? '$' + parseFloat(s.contract.premium).toFixed(2) : '-';
        const price    = s.price  != null ? '$' + parseFloat(s.price).toFixed(2)  : '-';
        const expInfo  = formatExpWithUrgency(s.contract.expiration);

        const signalTypeLabel = s.signal_title
            ? '<span class="sig-signal-type">' + s.signal_title + '</span>'
            : '';

        const status = s.status || 'Open';
        const statusLower = status.toLowerCase();
        const dataStatus = statusLower === 'tp1' ? 'tp1'
                         : statusLower === 'tp2' ? 'tp2'
                         : statusLower === 'closed' ? 'closed'
                         : 'open';

        var tpChip = '';
        if (status === 'TP1') {
            tpChip = '<span class="sig-tp-badge tp1-badge">TP1 HIT</span>';
        } else if (status === 'TP2') {
            tpChip = '<span class="sig-tp-badge tp2-badge">TP2 HIT</span>';
        } else if (status === 'Closed') {
            tpChip = '<span class="sig-tp-badge closed">CLOSED</span>';
        }

        var expChipCls = 'sig-contract-chip sig-exp-chip' + (expInfo.cls ? ' sig-exp-' + expInfo.cls : '');

        return '<div class="sig-card" data-signal-id="' + (s.id != null ? String(s.id) : '') + '" data-status="' + dataStatus + '" style="--sig-top:' + style.top + ';">' +

            '<div class="sig-card-top">' +
                '<div class="sig-card-left">' +
                    '<span class="sig-ticker-badge" style="background:' + style.bg + ';color:' + style.color + ';">' + s.stock + '</span>' +
                    '<span class="sig-contract-type ' + dirClass + '"><i class="fas ' + dirIcon + '"></i> ' + dirLabel + '</span>' +
                    signalTypeLabel +
                '</div>' +
                '<div class="sig-card-right">' +
                    '<span class="sig-time">' + timeAgo(s.timestamp) + '</span>' +
                    tpChip +
                '</div>' +
            '</div>' +

            '<span class="sig-entry-label">Entry Price</span>' +
            '<div class="sig-entry-price">' + price + '</div>' +

            '<div class="sig-contract-footer">' +
                '<span class="sig-contract-chip">' + strike + ' strike</span>' +
                '<span class="sig-contract-chip">' + premium + ' prem</span>' +
                '<span class="' + expChipCls + '">' + expInfo.label + '</span>' +
            '</div>' +

            '<div class="sig-card-hint"><i class="fas fa-chevron-down"></i> Tap for details</div>' +

        '</div>';
    }

    /* ── Carousel: update classes + dots + counter ── */
    function _updateCarousel(index) {
        var container = document.getElementById('latest-signals-list');
        if (!container) return;

        var cards = container.querySelectorAll('.sig-card');
        var n = cards.length;
        if (!n) return;

        _carouselIndex = index;

        cards.forEach(function (card, i) {
            card.classList.remove('active', 'next', 'prev', 'hidden');
            if (i === index) {
                card.classList.add('active');
            } else if (i === (index + 1) % n) {
                card.classList.add('next');
            } else if (i === (index - 1 + n) % n) {
                card.classList.add('prev');
            } else {
                card.classList.add('hidden');
            }
        });

        /* Update dots */
        var dotsEl = document.getElementById('sig-carousel-dots');
        if (dotsEl) {
            dotsEl.querySelectorAll('.sig-carousel-dot').forEach(function (dot, i) {
                dot.classList.toggle('active', i === index);
            });
        }

        /* Sync track height to active card */
        var active = container.querySelector('.sig-card.active');
        if (active) container.style.height = active.offsetHeight + 'px';
    }

    /* ── Autoplay ── */
    function _startAutoplay() {
        if (_autoplayTimer) clearInterval(_autoplayTimer);
        _autoplayTimer = setInterval(function () {
            if (!_carouselSignals.length) return;
            var panel = document.getElementById('sig-detail-panel');
            if (panel && !panel.hidden) return;
            _updateCarousel((_carouselIndex + 1) % _carouselSignals.length);
        }, 8000);
    }

    /* ── Carousel: inject cards + dots, start auto-rotate ── */
    function _renderCarousel() {
        var container = document.getElementById('latest-signals-list');
        if (!container) return;

        var n = _carouselSignals.length;

        /* Inject all cards */
        container.innerHTML = _carouselSignals.map(buildCard).join('');

        /* Build dots */
        var dotsEl = document.getElementById('sig-carousel-dots');
        if (dotsEl) {
            dotsEl.innerHTML = _carouselSignals.map(function (_, i) {
                return '<button class="sig-carousel-dot" aria-label="Signal ' + (i + 1) + '" data-idx="' + i + '"></button>';
            }).join('');

            dotsEl.querySelectorAll('.sig-carousel-dot').forEach(function (dot) {
                dot.addEventListener('click', function () {
                    _updateCarousel(parseInt(this.dataset.idx, 10));
                });
            });
        }

        /* Hide footer when empty */
        var footer = document.querySelector('.sig-carousel-footer');
        if (footer) footer.style.display = n > 0 ? '' : 'none';

        /* Initial positioning */
        _updateCarousel(0);

        /* Correct track height after paint */
        requestAnimationFrame(function () {
            var active = container.querySelector('.sig-card.active');
            if (active) container.style.height = active.offsetHeight + 'px';
        });

        /* Auto-rotate every 8 seconds; pauses when detail panel is open or on hover */
        _startAutoplay();

        var outer = container.closest('.sig-carousel-outer') || container;
        outer.addEventListener('mouseenter', function () {
            if (_autoplayTimer) { clearInterval(_autoplayTimer); _autoplayTimer = null; }
        });
        outer.addEventListener('mouseleave', function () {
            var panel = document.getElementById('sig-detail-panel');
            if (!panel || panel.hidden) _startAutoplay();
        });
    }

    /* ── Detail panel below the carousel ── */
    function _findSignalById(id) {
        if (id == null || id === '') return null;
        for (var i = 0; i < _allSignals.length; i++) {
            if (String(_allSignals[i].id) === String(id)) return _allSignals[i];
        }
        return null;
    }

    function _closeDetailPanel() {
        var panel   = document.getElementById('sig-detail-panel');
        var content = document.getElementById('sig-detail-content');
        if (!panel || !content) return;
        panel.hidden = true;
        panel.dataset.openId = '';
        content.innerHTML = '';
        document.querySelectorAll('.sig-card.detail-open').forEach(function (c) {
            c.classList.remove('detail-open');
        });
        /* Resume autoplay when panel closes */
        _startAutoplay();
    }

    function _toggleDetailPanel(card) {
        var panel   = document.getElementById('sig-detail-panel');
        var content = document.getElementById('sig-detail-content');
        if (!panel || !content) return;
        if (typeof window.buildSignalDetailHtml !== 'function') return;

        var id = card.dataset.signalId;
        if (panel.dataset.openId && panel.dataset.openId === String(id)) {
            _closeDetailPanel();
            return;
        }

        var signal = _findSignalById(id);
        if (!signal) return;

        content.innerHTML = window.buildSignalDetailHtml(signal, content);
        panel.hidden = false;
        panel.dataset.openId = String(id);

        document.querySelectorAll('.sig-card.detail-open').forEach(function (c) {
            c.classList.remove('detail-open');
        });
        card.classList.add('detail-open');

        /* Smoothly scroll the panel into view if needed */
        if (typeof panel.scrollIntoView === 'function') {
            panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    function _wireCarouselClick() {
        if (_carouselClickWired) return;
        var container = document.getElementById('latest-signals-list');
        if (!container) return;
        _carouselClickWired = true;
        container.addEventListener('click', function (e) {
            var card = e.target.closest('.sig-card');
            if (!card) return;
            var total = _carouselSignals.length;
            if (!total) return;
            if (card.classList.contains('next')) {
                _updateCarousel((_carouselIndex + 1) % total);
                return;
            }
            if (card.classList.contains('prev')) {
                _updateCarousel((_carouselIndex - 1 + total) % total);
                return;
            }
            if (card.classList.contains('active')) {
                _toggleDetailPanel(card);
            }
        });
    }

    function _wireDetailPanel() {
        var btn = document.getElementById('sig-detail-close');
        if (btn && btn.dataset.wired !== '1') {
            btn.dataset.wired = '1';
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                _closeDetailPanel();
            });
        }
    }

    /* ── Carousel: store filtered set and re-render from index 0 ── */
    function _buildCarousel(signals) {
        _carouselSignals = signals;
        _carouselIndex   = 0;
        _renderCarousel();
        _wireCarouselClick();
        _wireDetailPanel();
    }

    /* ── Fan popout state ── */
    var _fanPanel    = null;
    var _fanBackdrop = null;
    var _fanClosing  = null;

    /* Creates the popout DOM once and appends to body */
    function _ensureFanPanel() {
        if (_fanPanel) return;
        var bd = document.createElement('div');
        bd.className = 'sig-fan-backdrop';
        bd.id = 'sig-fan-backdrop';

        var panel = document.createElement('div');
        panel.className = 'sig-fan-panel';
        panel.id = 'sig-fan-panel';
        panel.innerHTML =
            '<div class="sig-fan-topbar">' +
              '<div><span class="sig-fan-title" id="sig-fan-title"></span><span class="sig-fan-count" id="sig-fan-count"></span></div>' +
              '<button class="sig-fan-close" id="sig-fan-close" aria-label="Close"><i class="fas fa-xmark"></i></button>' +
            '</div>' +
            '<div class="sig-fan-body"><div class="sig-fan-grid" id="sig-fan-grid"></div></div>';

        document.body.appendChild(bd);
        document.body.appendChild(panel);
        _fanBackdrop = bd;
        _fanPanel    = panel;

        document.getElementById('sig-fan-close').addEventListener('click', _closeFan);
        bd.addEventListener('click', _closeFan);
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') _closeFan(); });
    }

    function _closeFan() {
        if (!_fanPanel || !_fanPanel.classList.contains('is-open')) return;
        _fanPanel.classList.remove('is-open');
        _fanPanel.classList.add('is-closing');
        _fanBackdrop.classList.remove('is-open');
        clearTimeout(_fanClosing);
        _fanClosing = setTimeout(function () {
            _fanPanel.classList.remove('is-closing');
            var body = _fanPanel.querySelector('.sig-fan-body');
            if (body) body.innerHTML = '<div class="sig-fan-grid" id="sig-fan-grid"></div>';
        }, 200);
    }

    function _showFanGrid(ticker, signals) {
        var style   = STOCK_STYLES[ticker] || { color: '#c9b037' };
        var titleEl = document.getElementById('sig-fan-title');
        var countEl = document.getElementById('sig-fan-count');
        var body    = _fanPanel.querySelector('.sig-fan-body');

        titleEl.textContent = ticker;
        titleEl.style.color = style.color;
        countEl.textContent = signals.length + ' signal' + (signals.length !== 1 ? 's' : '');

        body.innerHTML = '<div class="sig-fan-grid" id="sig-fan-grid"></div>';
        var grid = document.getElementById('sig-fan-grid');

        signals.forEach(function (sig, i) {
            var wrapper = document.createElement('div');
            wrapper.innerHTML = buildCard(sig);
            var card = wrapper.firstElementChild;
            grid.appendChild(card);
            setTimeout(function () { card.classList.add('fan-visible'); }, i * 70);
            card.addEventListener('click', function () {
                _showFanDetail(card.dataset.signalId, ticker, signals);
            });
        });
    }

    function _showFanDetail(signalId, ticker, signals) {
        if (typeof window.buildSignalDetailHtml !== 'function') return;
        var signal = _findSignalById(signalId);
        if (!signal) return;

        var style   = STOCK_STYLES[ticker] || { color: '#c9b037' };
        var titleEl = document.getElementById('sig-fan-title');
        var countEl = document.getElementById('sig-fan-count');
        var body    = _fanPanel.querySelector('.sig-fan-body');

        titleEl.textContent = ticker + ' · ' + (signal.direction || '');
        titleEl.style.color = style.color;
        countEl.textContent = '';

        body.innerHTML =
            '<button class="sig-fan-back-btn" id="sig-fan-back-btn">' +
                '<i class="fas fa-arrow-left"></i> Back to ' + ticker +
            '</button>' +
            '<div class="sig-fan-detail-wrap">' + window.buildSignalDetailHtml(signal, body) + '</div>';

        document.getElementById('sig-fan-back-btn').addEventListener('click', function () {
            _showFanGrid(ticker, signals);
        });

        /* Wire the close button that buildSignalDetailHtml may inject */
        var closeBtn = body.querySelector('[data-action="close-detail"]');
        if (closeBtn) closeBtn.addEventListener('click', _closeFan);
    }

    function _openSignalFan(ticker, signals) {
        _ensureFanPanel();
        clearTimeout(_fanClosing);
        _fanPanel.classList.remove('is-closing');

        _showFanGrid(ticker, signals);

        _fanBackdrop.classList.add('is-open');
        _fanPanel.classList.add('is-open');
    }

    /* ── Grid mode: ticker deck cards ── */
    function _renderTickerDeck(signals) {
        var container = document.getElementById('latest-signals-list');
        var footer    = document.querySelector('.sig-carousel-footer');
        if (!container) return;

        if (_autoplayTimer) { clearInterval(_autoplayTimer); _autoplayTimer = null; }
        if (footer) footer.style.display = 'none';
        var outer = document.querySelector('.sig-carousel-outer');
        if (outer) outer.classList.add('deck-mode');

        /* Group signals by stock (field name is s.stock, not s.ticker) */
        var groups = {};
        TICKERS.forEach(function (t) { groups[t] = []; });
        signals.forEach(function (s) {
            var t = (s.stock || '').toUpperCase();
            if (groups[t]) groups[t].push(s);
        });

        var row = document.createElement('div');
        row.className = 'sig-deck-row';

        TICKERS.forEach(function (ticker, idx) {
            var sigs  = groups[ticker] || [];
            if (sigs.length === 0) return;
            var style = STOCK_STYLES[ticker] || { color: '#c9b037' };
            var open  = sigs.filter(function (s) { return s.status === 'Open'; }).length;

            var card = document.createElement('div');
            card.className = 'sig-deck-card';
            card.style.animationDelay = (idx * 0.06) + 's';
            card.style.borderLeftColor = style.color;
            card.innerHTML =
                '<div class="sig-deck-ticker" style="color:' + style.color + '">' + ticker + '</div>' +
                '<div class="sig-deck-meta">' + sigs.length + ' signal' + (sigs.length !== 1 ? 's' : '') + '</div>' +
                (open > 0
                    ? '<span class="sig-deck-open-badge">' + open + ' Open</span>'
                    : '<span class="sig-deck-open-badge none">No open</span>');
            card.addEventListener('click', function () { _openSignalFan(ticker, sigs); });
            row.appendChild(card);
        });

        container.innerHTML = '';
        container.appendChild(row);
    }

    /* ── Switch between carousel and grid ── */
    function _applyViewMode(signals) {
        _carouselSignals = signals;
        var container = document.getElementById('latest-signals-list');
        var outer     = document.querySelector('.sig-carousel-outer');
        var footer    = document.querySelector('.sig-carousel-footer');
        var icon      = document.getElementById('sig-view-icon');
        var btn       = document.getElementById('sig-view-toggle');

        if (_viewMode === 'grid') {
            if (container) { container.classList.remove('grid-mode'); }
            if (outer)     { outer.classList.remove('grid-mode'); }
            if (icon) { icon.className = 'fas fa-film'; }
            if (btn)  btn.classList.add('active');
            _renderTickerDeck(signals);
        } else {
            if (container) container.classList.remove('grid-mode');
            if (outer)     { outer.classList.remove('grid-mode'); outer.classList.remove('deck-mode'); }
            if (footer)    footer.style.display = '';
            if (icon) { icon.className = 'fas fa-grip'; }
            if (btn)  btn.classList.remove('active');
            _buildCarousel(signals);
        }
    }

    /* ── Wire the toggle button (called once on first render) ── */
    var _toggleBtnWired = false;
    function _wireViewToggle(signals) {
        if (_toggleBtnWired) return;
        var btn = document.getElementById('sig-view-toggle');
        if (!btn) return;
        _toggleBtnWired = true;
        btn.addEventListener('click', function () {
            _viewMode = _viewMode === 'grid' ? 'carousel' : 'grid';
            try { localStorage.setItem('bcs_signal_view', _viewMode); } catch (_) {}
            _applyViewMode(_carouselSignals);
        });
    }

    /* ── Render (applies active filter on top of _allSignals) ── */
    function renderSignals(signals) {
        var container = document.getElementById('latest-signals-list');
        var badge     = document.getElementById('latest-signals-count');
        if (!container) return;

        if (signals === null) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-circle-exclamation"></i> Could not reach signals server. Retrying…</p>';
            var footer = document.querySelector('.sig-carousel-footer');
            if (footer) footer.style.display = 'none';
            return;
        }

        /* Hard ticker lock for single-channel users */
        if (_tickerFilter === '__NO_ACCESS__') {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-hourglass-half"></i> Choose your channel in <a href="welcome-setup.html" style="color:var(--primary-gold);text-decoration:underline;">welcome setup</a> to see live signals.</p>';
            var footerNA = document.querySelector('.sig-carousel-footer');
            if (footerNA) footerNA.style.display = 'none';
            if (badge) badge.textContent = '0';
            return;
        }
        if (_tickerFilter) {
            signals = signals.filter(function (s) { return stockUpper(s.stock) === _tickerFilter; }).slice(0, 9);
        } else {
            /* Bundle: apply interactive filters */
            if (_activeTicker !== 'ALL') {
                signals = signals.filter(function (s) { return stockUpper(s.stock) === _activeTicker; });
            }
            if (_activeDirection !== 'ALL') {
                signals = signals.filter(function (s) {
                    return (s.contract.type || '').toLowerCase() === _activeDirection.toLowerCase();
                });
            }
            signals = signals.slice(0, 9);
        }

        /* Site-wide channel toggles */
        var singlePaidTicker = _tickerFilter && _tickerFilter !== '__NO_ACCESS__';
        if (_channelEnabled && typeof _channelEnabled === 'object' && !singlePaidTicker) {
            signals = signals.filter(function (s) {
                return _channelEnabled[stockUpper(s.stock)] !== false;
            });
        }

        if (badge) badge.textContent = signals.length;

        /* Update quick-stat strips after signals load */
        _updateSignalStats(signals);

        if (signals.length === 0) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-satellite-dish"></i> No signals match this filter.</p>';
            var footer2 = document.querySelector('.sig-carousel-footer');
            if (footer2) footer2.style.display = 'none';
            return;
        }

        _wireViewToggle(signals);
        _applyViewMode(signals);
    }

    /* ── Update quick-stat strip and performance chips ── */
    function _updateSignalStats(filtered) {
        /* Quick-stats strip */
        var openCount = _allSignals.filter(function (s) { return (s.status || 'Open') === 'Open'; }).length;

        var now = new Date();
        var weekStart = new Date(now);
        weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7)); // Monday
        weekStart.setHours(0, 0, 0, 0);
        var weekCount = _allSignals.filter(function (s) {
            if (!s.timestamp) return false;
            var d = new Date(s.timestamp + (s.timestamp.length === 19 ? 'Z' : ''));
            return d >= weekStart;
        }).length;

        var qActive = document.getElementById('qstatChannels');
        var qWeek   = document.getElementById('qstatStatus');
        if (qActive) qActive.textContent = openCount + ' Open';
        if (qWeek)   qWeek.textContent   = weekCount + ' This Week';

        /* Performance strip chips */
        var perfEl = document.getElementById('sig-perf-strip');
        if (!perfEl) return;
        var total    = _allSignals.length;
        var openN    = _allSignals.filter(function (s) { return (s.status || 'Open') === 'Open'; }).length;
        var closedN  = _allSignals.filter(function (s) {
            var st = (s.status || '').toLowerCase();
            return st === 'closed' || st === 'tp1' || st === 'tp2';
        }).length;

        var lastTs = _allSignals.length ? _allSignals[0].timestamp : null;
        var lastStr = lastTs ? 'Last: ' + timeAgo(lastTs) : '';

        perfEl.innerHTML =
            '<span class="sig-perf-chip">' + total + ' signals</span>' +
            (openN ? '<span class="sig-perf-chip open">' + openN + ' Open</span>' : '') +
            (closedN ? '<span class="sig-perf-chip muted">' + closedN + ' Closed / TP\'d</span>' : '') +
            (lastStr ? '<span class="sig-perf-chip muted">' + lastStr + '</span>' : '');

        if (typeof window.renderHeroSignals === 'function') window.renderHeroSignals(_allSignals);
    }

    /* ── Log a dashboard signal to the trading journal ── */
    window.logDashboardSignalToJournal = function(btn) {
        var s = JSON.parse(btn.dataset.signal);
        var dateStr = '';
        if (s.timestamp) {
            var d = new Date(s.timestamp + 'Z');
            if (!isNaN(d)) {
                var pad = function(n) { return String(n).padStart(2, '0'); };
                dateStr = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
                          'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
            }
        }
        var contractType = s.contract.type || '';
        var optionType   = contractType.charAt(0).toUpperCase() + contractType.slice(1).toLowerCase();
        localStorage.setItem('bcs_pending_journal_trade', JSON.stringify({
            source:         'signal',
            ticker:         s.stock,
            tradeType:      'Option',
            direction:      'Long',
            optionType:     optionType,
            entryPrice:     s.contract.premium,
            strikePrice:    s.contract.strike,
            expirationDate: s.contract.expiration,
            contracts:      1,
            date:           dateStr,
            notes:          'Signal: ' + s.stock + ' ' + contractType.toUpperCase() +
                            ' $' + s.contract.strike + ' — Stock entry: $' + s.price
        }));
        window.location.href = 'trading-journal';
    };

    /* ── Filter bar (injected for bundle users only) ── */
    function injectFilterBar() {
        const header = document.querySelector('.signals-section-header');
        if (!header || document.getElementById('sig-filter-bar')) return;

        var tickerPills = '<button class="sig-filter-pill active" data-ticker="ALL">All</button>' +
            TICKERS.map(function (t) {
                return '<button class="sig-filter-pill" data-ticker="' + t + '">' + t + '</button>';
            }).join('');

        var bar = document.createElement('div');
        bar.id        = 'sig-filter-bar';
        bar.className = 'sig-filter-bar';
        bar.innerHTML =
            '<div class="sig-filter-group" id="sig-ticker-group">' + tickerPills + '</div>' +
            '<div class="sig-filter-divider"></div>' +
            '<div class="sig-filter-group">' +
                '<button class="sig-filter-pill active" data-dir="ALL">All</button>' +
                '<button class="sig-filter-pill call" data-dir="CALL">Calls</button>' +
                '<button class="sig-filter-pill put"  data-dir="PUT">Puts</button>' +
            '</div>';

        header.after(bar);

        bar.addEventListener('click', function (e) {
            var pill = e.target.closest('.sig-filter-pill');
            if (!pill) return;

            if (pill.dataset.ticker !== undefined) {
                bar.querySelectorAll('[data-ticker]').forEach(function (p) { p.classList.remove('active'); });
                pill.classList.add('active');
                _activeTicker = pill.dataset.ticker;
            } else if (pill.dataset.dir !== undefined) {
                bar.querySelectorAll('[data-dir]').forEach(function (p) { p.classList.remove('active'); });
                pill.classList.add('active');
                _activeDirection = pill.dataset.dir;
            }

            renderSignals(_allSignals);
        });
    }

    function stockUpper(s) {
        return String(s == null ? '' : s).trim().toUpperCase();
    }

    function normalizeSupabaseRow(row, id) {
        var ts = row.timestamp;
        if (ts && typeof ts === 'string') {
            ts = ts.replace('T', ' ').slice(0, 19);
        } else if (ts && typeof ts.toISOString === 'function') {
            ts = ts.toISOString().replace('T', ' ').slice(0, 19);
        } else {
            ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
        }
        return {
            id:           id || row.id,
            stock:        stockUpper(row.stock),
            price:        row.price,
            status:       row.status || 'Open',
            signal_title: row.signal_title || null,
            tp1_at:       row.tp1_at  || null,
            tp2_at:       row.tp2_at  || null,
            tp1_price:    row.tp1_price != null ? row.tp1_price : null,
            tp2_price:    row.tp2_price != null ? row.tp2_price : null,
            exit_reason:  row.exit_reason || null,
            exit_price:   row.exit_price  != null ? row.exit_price : null,
            closed_at:    row.closed_at   || null,
            vwap: row.vwap,
            mfi: row.mfi,
            timestamp: ts,
            contract: {
                type: row.contract_type,
                strike: row.strike,
                premium: row.premium,
                expiration: row.expiration,
                volume: row.volume || 0
            }
        };
    }

    /* ── Normalize flat backend/demo signal → nested contract shape for buildCard ── */
    function normalizeFlatSignalDoc(data, id) {
        var ts = data.timestamp;
        if (ts && typeof ts.toDate === 'function') {
            ts = ts.toDate().toISOString().replace('T', ' ').slice(0, 19);
        } else if (ts instanceof Date) {
            ts = ts.toISOString().replace('T', ' ').slice(0, 19);
        } else if (!ts) {
            ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
        }
        return {
            id:        id || data.id,
            stock:     stockUpper(data.stock),
            price:     data.price,
            vwap:      data.vwap,
            mfi:       data.mfi,
            timestamp: ts,
            contract: {
                type:       data.contractType,
                strike:     data.strike,
                premium:    data.premium,
                expiration: data.expiration,
                volume:     data.volume || 0
            }
        };
    }

    async function refreshChannelTogglesFromSupabase() {
        if (!_supabaseClient) return;
        try {
            var res = await _supabaseClient
                .from('bcs_site_documents')
                .select('data')
                .eq('id', 'signals')
                .maybeSingle();
            if (!res.error && res.data && res.data.data && typeof res.data.data === 'object') {
                _channelEnabled = res.data.data;
            }
        } catch (e) {
            console.warn('[BCS] channel toggles fetch failed:', e);
        }
    }

    async function pullSupabaseSignals() {
        if (!_supabaseClient) {
            _runREST();
            return;
        }
        try {
            var q = _supabaseClient
                .from('bcs_signals')
                .select('*')
                .order('timestamp', { ascending: false })
                .limit(_limit);
            if (_tickerFilter && _tickerFilter !== '__NO_ACCESS__') {
                q = q.ilike('stock', _tickerFilter);
            }
            var result = await q;
            if (result.error) {
                console.warn('[BCS] Supabase signals error:', result.error);
                _runREST();
                return;
            }
            _allSignals = (result.data || []).map(function (row) {
                return normalizeSupabaseRow(row, row.id);
            });
            _startRefreshLabel();
            renderSignals(_allSignals);
        } catch (e) {
            console.warn('[BCS] Supabase signals fetch failed:', e);
            _runREST();
        }
    }

    function listenSupabase() {
        pullSupabaseSignals();
        if (_interval) clearInterval(_interval);
        _interval = setInterval(pullSupabaseSignals, 30000);
    }

    /* ── REST polling fallback ── */
    async function _runREST() {
        const raw = await fetchSignalsREST();
        if (raw !== null) _allSignals = raw;
        _startRefreshLabel();
        renderSignals(_allSignals.length ? _allSignals : raw);

        if (_interval) clearInterval(_interval);
        _interval = setInterval(async function () {
            const fresh = await fetchSignalsREST();
            if (fresh !== null) _allSignals = fresh;
            _startRefreshLabel();
            renderSignals(_allSignals);
        }, 5 * 60 * 1000);
    }

    /* ── Public API ── */
    window.BCSSignals = {
        init: function (options) {
            _tickerFilter    = (options && options.tickerFilter) ? options.tickerFilter.toUpperCase() : null;
            _limit           = _tickerFilter ? 30 : 50;
            _activeTicker    = 'ALL';
            _activeDirection = 'ALL';
            _supabaseClient  = options && options.supabase ? options.supabase : null;
            if (options && Object.prototype.hasOwnProperty.call(options, 'channelEnabled')) {
                _channelEnabled = options.channelEnabled && typeof options.channelEnabled === 'object'
                    ? options.channelEnabled
                    : null;
            } else {
                _channelEnabled = null;
            }

            /* Demo mode: render mock signals, skip network fetch */
            if (window._BCS_DEMO_SIGNALS) {
                var demoSignals = window._BCS_DEMO_SIGNALS.map(function (s) {
                    return normalizeFlatSignalDoc(s, s.id);
                });
                window._BCS_DEMO_SIGNALS = null;
                _allSignals = demoSignals;
                _startRefreshLabel();
                renderSignals(demoSignals);
                return;
            }

            if (_supabaseClient) {
                var startListen = function () { listenSupabase(); };
                if (_channelEnabled && typeof _channelEnabled === 'object') {
                    startListen();
                } else {
                    refreshChannelTogglesFromSupabase().then(startListen).catch(startListen);
                }
            } else {
                _runREST();
            }
        },

        /* Re-filter the cached signals without a new fetch */
        filter: function (opts) {
            if (opts && opts.ticker)    _activeTicker    = opts.ticker.toUpperCase();
            if (opts && opts.direction) _activeDirection = opts.direction.toUpperCase();
            renderSignals(_allSignals);
        }
    };
})();

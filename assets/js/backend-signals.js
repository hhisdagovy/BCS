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

    const STOCK_SEARCH_ALIASES = {
        SPY:  ['S&P 500 ETF Trust', 'S&P 500 ETF'],
        TSLA: ['Tesla, Inc.', 'Tesla Inc.'],
        META: ['Meta Platforms'],
        AAPL: ['Apple Inc.'],
        NVDA: ['NVIDIA Corporation', 'NVIDIA Corp.'],
        AMZN: ['Amazon.com, Inc.', 'Amazon.com'],
    };

    /* ── Module-level state ── */
    var _tickerFilter    = null;   // hard lock for single-channel users (null = bundle/all)
    var _limit           = 9;
    var _interval        = null;
    var _allSignals      = [];     // cached last fetch result
    var _activeTicker    = 'ALL';  // user-selected filter pill
    var _activeDirection = 'ALL';  // 'ALL' | 'CALL' | 'PUT'
    var _activeStatus    = 'ALL';  // 'ALL' | 'OPEN' | 'TP_HIT' | 'CLOSED'
    var _tickerSearch    = '';
    var _supabaseClient  = null;   // set via BCSSignals.init({ supabase })
    /** @type {Record<string, boolean>|null|undefined} null/undefined = all channels on */
    var _channelEnabled  = null;

    /* ── Carousel state ── */
    var _carouselIndex        = 0;
    var _carouselSignals      = [];     // current filtered set rendered in carousel
    var _autoplayTimer        = null;   // auto-rotate interval
    var _carouselClickWired   = false;  // ensure click handler is attached only once

    /* ── View mode: Stage 4 command center (legacy carousel/grid helpers retained below) ── */
    var _viewMode = 'command';

    /* ── Refresh label state ── */
    var _lastFetchTs       = null;
    var _refreshLabelTimer = null;

    /* ── Helpers ── */
    function parseSignalDate(ts) {
        if (!ts) return null;
        if (ts && typeof ts.toDate === 'function') return ts.toDate();
        if (ts instanceof Date) return isNaN(ts) ? null : ts;

        var raw = String(ts).trim();
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
            raw = raw.replace(' ', 'T') + 'Z';
        } else if (/^\d{4}-\d{2}-\d{2}T/.test(raw) && !/[zZ]|[+-]\d\d:?\d\d$/.test(raw)) {
            raw += 'Z';
        }

        var d = new Date(raw);
        return isNaN(d) ? null : d;
    }

    function timeAgo(ts) {
        const d = parseSignalDate(ts);
        if (!d) return '';
        const diff = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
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
        if (!exp) return { label: '', cls: '' };
        try {
            var d = new Date(exp + 'T12:00:00');
            var now = new Date();
            var todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            var expMidnight   = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            var diffDays = Math.round((expMidnight - todayMidnight) / 86400000);
            var datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            if (diffDays < 0)   return { label: datePart, cls: 'expired' };
            if (diffDays === 0) return { label: datePart, cls: 'urgent' };
            if (diffDays <= 3)  return { label: datePart, cls: 'soon' };
            return { label: datePart, cls: '' };
        } catch (_) { return { label: exp, cls: '' }; }
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtMoney(v) {
        if (v == null || v === '') return '';
        var n = parseFloat(v);
        return isNaN(n) ? '' : '$' + n.toFixed(2);
    }

    function fmtNum(v, decimals) {
        if (v == null || v === '') return '';
        var n = parseFloat(v);
        return isNaN(n) ? '' : n.toFixed(decimals == null ? 2 : decimals);
    }

    function fmtInt(v) {
        if (v == null || v === '') return '';
        var n = parseInt(v, 10);
        return isNaN(n) ? '' : n.toLocaleString();
    }

    function formatSignalDateTime(ts) {
        var d = parseSignalDate(ts);
        if (!d) return '';
        return d.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'America/New_York'
        }) + ' ' + d.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'America/New_York'
        });
    }

    function formatSignalDateParts(ts) {
        var d = parseSignalDate(ts);
        if (!d) return null;
        return {
            date: d.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'America/New_York'
            }),
            time: d.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'America/New_York'
            })
        };
    }

    function hasOwn(obj, key) {
        return Object.prototype.hasOwnProperty.call(obj || {}, key);
    }

    function compactSearchText(value) {
        return stockUpper(value).replace(/[^A-Z0-9]/g, '');
    }

    function signalSearchTerms(s) {
        var ticker = stockUpper(s && s.stock);
        var terms = [ticker];
        ['company', 'company_name', 'stock_name', 'name', 'ticker_name', 'symbol_name'].forEach(function (key) {
            if (s && s[key]) terms.push(s[key]);
        });
        (STOCK_SEARCH_ALIASES[ticker] || []).forEach(function (alias) {
            terms.push(alias);
        });
        return terms;
    }

    function signalMatchesSearch(s, query) {
        var needle = stockUpper(query);
        var compactNeedle = compactSearchText(query);
        if (!needle) return true;

        return signalSearchTerms(s).some(function (term) {
            var haystack = stockUpper(term);
            if (haystack.indexOf(needle) !== -1) return true;
            return compactNeedle && compactSearchText(term).indexOf(compactNeedle) !== -1;
        });
    }

    function formatDuration(exp) {
        if (!exp) return '';
        try {
            var d = new Date(exp + 'T12:00:00');
            if (isNaN(d)) return '';
            var now = new Date();
            var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            var expiry = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            var diffDays = Math.round((expiry - today) / 86400000);
            if (diffDays < 0) return 'Expired';
            if (diffDays === 0) return '0D Left';
            return diffDays + 'D Left';
        } catch (_) {
            return '';
        }
    }

    function buildChartHref(stock) {
        var ticker = stockUpper(stock).toLowerCase();
        return ticker ? 'pages/signals/' + ticker + '-signal.html' : 'signal-history';
    }

    function getStatusMeta(s) {
        var raw = String(s.status || 'Open').trim();
        var lower = raw.toLowerCase();
        var reason = String(s.exit_reason || '').trim();
        var stopped = (lower === 'closed' || lower === 'stopped') && /stop|failed/i.test(reason);

        if (stopped) return { label: 'Stopped', dataStatus: 'stopped', cls: 'stopped' };
        if (lower.indexOf('tp2') !== -1) return { label: 'TP2 Hit', dataStatus: 'tp2', cls: 'tp2' };
        if (lower.indexOf('tp1') !== -1) return { label: 'TP1 Hit', dataStatus: 'tp1', cls: 'tp1' };
        if (lower === 'closed') return { label: 'Closed', dataStatus: 'closed', cls: 'closed' };
        if (lower === 'open' || !raw) return { label: 'Open', dataStatus: 'open', cls: 'open' };
        return { label: raw, dataStatus: 'open', cls: 'open' };
    }

    function signalHasTpHit(s) {
        var statusLower = String(s.status || '').toLowerCase();
        var reasonLower = String(s.exit_reason || '').toLowerCase();
        return !!s.tp1_at || !!s.tp2_at ||
            statusLower.indexOf('tp1') !== -1 ||
            statusLower.indexOf('tp2') !== -1 ||
            reasonLower.indexOf('tp1') !== -1 ||
            reasonLower.indexOf('tp2') !== -1 ||
            reasonLower.indexOf('tp3') !== -1;
    }

    function signalMatchesStatus(s, status) {
        var normalized = String(status || 'ALL').toUpperCase();
        var statusLower = String(s.status || 'Open').toLowerCase();
        if (normalized === 'ALL') return true;
        if (normalized === 'OPEN') return statusLower === 'open' || statusLower === '';
        if (normalized === 'TP_HIT') return signalHasTpHit(s);
        if (normalized === 'CLOSED') return statusLower === 'closed' || statusLower === 'stopped';
        return true;
    }

    function buildDetailCell(label, value, extraClass) {
        if (value == null || value === '' || value === '-') return '';
        return '<div class="sig-contract-cell ' + (extraClass || '') + '">' +
            '<span>' + escapeHtml(label) + '</span>' +
            '<strong>' + escapeHtml(value) + '</strong>' +
        '</div>';
    }

    function buildSignalMetricCell(label, value) {
        if (value == null || value === '' || value === '-') return '';
        return '<div class="sig-metric-cell">' +
            '<span>' + escapeHtml(label) + '</span>' +
            '<strong>' + escapeHtml(value) + '</strong>' +
        '</div>';
    }

    function buildSignalMetricGrid(s, contract) {
        var rows = [
            buildSignalMetricCell('VWAP', fmtMoney(s.vwap)),
            buildSignalMetricCell('MFI', fmtNum(s.mfi, 1)),
            buildSignalMetricCell('Volume', fmtInt(contract.volume != null ? contract.volume : s.volume))
        ].filter(Boolean);

        if (!rows.length) return '';
        return '<div class="sig-metric-grid" aria-label="Signal Metrics">' + rows.join('') + '</div>';
    }

    function buildProgressRow(s, statusMeta) {
        var statusLower = String(s.status || '').toLowerCase();
        var reason = String(s.exit_reason || '').toLowerCase();
        var tp1Done = !!s.tp1_at || statusLower.indexOf('tp1') !== -1 || statusLower.indexOf('tp2') !== -1 || reason.indexOf('tp1') !== -1 || reason.indexOf('tp2') !== -1 || reason.indexOf('tp3') !== -1;
        var tp2Done = !!s.tp2_at || statusLower.indexOf('tp2') !== -1 || reason.indexOf('tp2') !== -1 || reason.indexOf('tp3') !== -1;
        var tp3Done = reason.indexOf('tp3') !== -1 || !!s.tp3_at;
        var stopDone = statusMeta.dataStatus === 'stopped';
        var terminalDone = !!s.closed_at || s.exit_price != null || statusMeta.dataStatus === 'closed' || statusMeta.dataStatus === 'stopped' || !!s.exit_reason;

        var steps = [{
            label: 'Entry',
            value: fmtMoney(s.price),
            valueLabel: 'Entry',
            dateParts: formatSignalDateParts(s.timestamp),
            cls: 'done entry',
            done: true
        }];

        if (hasOwn(s, 'tp1_at') || hasOwn(s, 'tp1_price') || tp1Done) {
            steps.push({
                label: 'TP1',
                value: fmtMoney(s.tp1_price),
                valueLabel: 'Price',
                dateParts: tp1Done ? formatSignalDateParts(s.tp1_at) : null,
                cls: tp1Done ? 'done tp1' : 'pending tp1',
                done: tp1Done
            });
        }

        if (hasOwn(s, 'tp2_at') || hasOwn(s, 'tp2_price') || tp2Done) {
            steps.push({
                label: 'TP2',
                value: fmtMoney(s.tp2_price),
                valueLabel: 'Price',
                dateParts: tp2Done ? formatSignalDateParts(s.tp2_at) : null,
                cls: tp2Done ? 'done tp2' : 'pending tp2',
                done: tp2Done
            });
        }

        if (hasOwn(s, 'tp3_at') || hasOwn(s, 'tp3_price') || tp3Done) {
            steps.push({
                label: 'TP3',
                value: fmtMoney(s.tp3_price != null ? s.tp3_price : (tp3Done ? s.exit_price : null)),
                valueLabel: 'Price',
                dateParts: tp3Done ? formatSignalDateParts(s.tp3_at || s.closed_at) : null,
                cls: tp3Done ? 'done tp3' : 'pending tp3',
                done: tp3Done
            });
        }

        if (hasOwn(s, 'stop_price') || hasOwn(s, 'stop') || stopDone || terminalDone) {
            var terminalLabel = statusMeta.dataStatus === 'stopped' ? 'Stop' : 'Closed';
            steps.push({
                label: terminalDone ? terminalLabel : 'Stop',
                value: fmtMoney(terminalDone ? s.exit_price : (s.stop_price != null ? s.stop_price : s.stop)),
                valueLabel: terminalDone ? 'Exit' : 'Stop',
                dateParts: terminalDone ? formatSignalDateParts(s.closed_at) : null,
                cls: terminalDone ? 'done ' + (statusMeta.dataStatus === 'stopped' ? 'stop' : 'closed') : 'pending stop',
                done: terminalDone
            });
        }

        var latestDoneIndex = -1;
        steps.forEach(function (step, index) {
            if (step.done) latestDoneIndex = index;
        });
        if (latestDoneIndex >= 0) {
            steps[latestDoneIndex].cls += ' current';
        }

        return '<div class="sig-progress-row" style="--sig-step-count:' + steps.length + ';">' +
            '<div class="sig-progress-label">Progress</div>' +
            '<div class="sig-progress-track">' +
                steps.map(function (step) {
                    return '<div class="sig-progress-step ' + step.cls + '">' +
                        '<span class="sig-progress-dot"></span>' +
                        '<span class="sig-progress-step-label">' + escapeHtml(step.label) + '</span>' +
                        (step.value ? '<span class="sig-progress-step-value">' + escapeHtml(step.valueLabel || 'Price') + ': ' + escapeHtml(step.value) + '</span>' : '') +
                        (step.dateParts ? '<span class="sig-progress-step-date">' + escapeHtml(step.dateParts.date) + '</span>' : '') +
                        (step.dateParts ? '<span class="sig-progress-step-time">' + escapeHtml(step.dateParts.time) + '</span>' : '') +
                    '</div>';
                }).join('') +
            '</div>' +
        '</div>';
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
        var contract = s.contract || {};
        const style    = STOCK_STYLES[s.stock] || { bg: 'rgba(201,176,55,0.1)', color: '#c9b037', top: 'linear-gradient(90deg,#c9b037,#e2cfb5)' };
        const typeLower = String(contract.type || '').toLowerCase();
        const isCall   = typeLower === 'call';
        const isPut    = typeLower === 'put';
        const dirClass = isCall ? 'call' : 'put';
        const dirIcon  = isCall ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
        const dirLabel = isCall ? 'CALL' : 'PUT';
        const directionLabel = (isCall || isPut)
            ? '<span class="sig-contract-type ' + dirClass + '"><i class="fas ' + dirIcon + '"></i> ' + dirLabel + '</span>'
            : '';
        const strike   = fmtMoney(contract.strike);
        const premium  = fmtMoney(contract.premium);
        const price    = fmtMoney(s.price) || '-';
        const expInfo  = formatExpWithUrgency(contract.expiration);
        const duration = formatDuration(contract.expiration);
        const statusMeta = getStatusMeta(s);
        const signalTime = timeAgo(s.timestamp);

        const signalTypeLabel = s.signal_title
            ? '<span class="sig-signal-type">' + escapeHtml(s.signal_title) + '</span>'
            : '';

        var contractDetails = [
            buildDetailCell('Strike', strike),
            buildDetailCell('Premium', premium),
            buildDetailCell('Expiry', expInfo.label, expInfo.cls ? 'sig-exp-' + expInfo.cls : ''),
            buildDetailCell('Duration', duration)
        ].join('');

        var journalSignal = escapeHtml(JSON.stringify(s));

        return '<div class="sig-card sig-featured-card" data-signal-id="' + escapeHtml(s.id != null ? String(s.id) : '') + '" data-status="' + statusMeta.dataStatus + '" style="--sig-top:' + style.top + ';">' +

            '<div class="sig-card-top">' +
                '<div class="sig-card-left">' +
                    '<span class="sig-ticker-badge" style="background:' + style.bg + ';color:' + style.color + ';">' + escapeHtml(s.stock || '-') + '</span>' +
                    directionLabel +
                    signalTypeLabel +
                '</div>' +
                '<div class="sig-card-right">' +
                    '<span class="sig-status-badge ' + statusMeta.cls + '">' + escapeHtml(statusMeta.label) + '</span>' +
                    (signalTime ? '<span class="sig-time">' + escapeHtml(signalTime) + '</span>' : '') +
                '</div>' +
            '</div>' +

            '<div class="sig-featured-body">' +
                '<div class="sig-entry-block">' +
                    '<span class="sig-entry-label">Entry Price</span>' +
                    '<div class="sig-entry-price">' + escapeHtml(price) + '</div>' +
                '</div>' +

                '<div class="sig-featured-details">' +
                    (contractDetails ? '<div class="sig-contract-grid">' + contractDetails + '</div>' : '') +
                    buildSignalMetricGrid(s, contract) +
                '</div>' +
            '</div>' +

            buildProgressRow(s, statusMeta) +

            '<div class="sig-card-actions">' +
                '<a class="sig-action-btn primary" href="' + escapeHtml(buildChartHref(s.stock)) + '" onclick="event.stopPropagation();">' +
                    '<i class="fas fa-chart-line"></i><span>View Chart</span>' +
                '</a>' +
                '<a class="sig-action-btn" href="signal-history" onclick="event.stopPropagation();">' +
                    '<i class="fas fa-clock-rotate-left"></i><span>View History</span>' +
                '</a>' +
                '<button type="button" class="sig-action-btn" data-signal="' + journalSignal + '" onclick="event.stopPropagation();window.logDashboardSignalToJournal(this);">' +
                    '<i class="fas fa-book-open"></i><span>Open Journal</span>' +
                '</button>' +
            '</div>' +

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
        if (active && _viewMode !== 'command') container.style.height = active.offsetHeight + 'px';

        var activityList = document.getElementById('sig-activity-list');
        if (activityList) {
            activityList.querySelectorAll('.sig-activity-row').forEach(function (row) {
                row.classList.toggle('active', parseInt(row.dataset.idx, 10) === index);
            });
        }

        _syncCommandFeaturedHeight();
    }

    function _syncCommandFeaturedHeight() {
        if (_viewMode !== 'command') return;
        var container = document.getElementById('latest-signals-list');
        if (!container) return;

        var active = container.querySelector('.sig-card.active');
        if (!active) {
            container.style.height = '';
            return;
        }

        active.style.minHeight = '';
        container.style.height = '';

        requestAnimationFrame(function () {
            var activityPanel = document.querySelector('.sig-activity-panel');
            var naturalHeight = active.scrollHeight || active.offsetHeight || 0;
            var activityHeight = activityPanel ? activityPanel.offsetHeight : 0;
            var targetHeight = Math.max(naturalHeight, activityHeight);
            if (!targetHeight) return;
            container.style.height = targetHeight + 'px';
            active.style.minHeight = targetHeight + 'px';
        });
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
        /* Resume autoplay only for the retained legacy carousel path. */
        if (_viewMode === 'carousel') _startAutoplay();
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
            var detailsBtn = e.target.closest('[data-sig-action="details"]');
            if (detailsBtn) {
                e.preventDefault();
                e.stopPropagation();
                if (card.classList.contains('active')) _toggleDetailPanel(card);
                return;
            }
            if (_viewMode === 'command') return;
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

    function buildActivityRow(s, index) {
        var contract = s.contract || {};
        var typeLower = String(contract.type || '').toLowerCase();
        var isCall = typeLower === 'call';
        var isPut = typeLower === 'put';
        var style = STOCK_STYLES[s.stock] || { bg: 'rgba(201,176,55,0.1)', color: '#c9b037' };
        var statusMeta = getStatusMeta(s);
        var signalTime = timeAgo(s.timestamp);
        var directionHtml = (isCall || isPut)
            ? '<span class="sig-activity-dir ' + (isCall ? 'call' : 'put') + '">' +
                '<i class="fas ' + (isCall ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down') + '"></i>' +
                (isCall ? 'CALL' : 'PUT') +
              '</span>'
            : '';

        return '<button type="button" class="sig-activity-row" data-idx="' + index + '">' +
            '<span class="sig-activity-ticker" style="background:' + style.bg + ';color:' + style.color + ';">' + escapeHtml(s.stock || '-') + '</span>' +
            '<span class="sig-activity-main">' +
                '<span class="sig-activity-top">' +
                    directionHtml +
                    (s.signal_title ? '<span class="sig-activity-type">' + escapeHtml(s.signal_title) + '</span>' : '') +
                '</span>' +
            '</span>' +
            '<span class="sig-activity-side">' +
                '<span class="sig-status-badge ' + statusMeta.cls + '">' + escapeHtml(statusMeta.label) + '</span>' +
                (signalTime ? '<span class="sig-time">' + escapeHtml(signalTime) + '</span>' : '') +
            '</span>' +
        '</button>';
    }

    function _renderActivityList(signals) {
        var list = document.getElementById('sig-activity-list');
        if (!list) return;
        var recent = (signals || []).slice(0, 6);
        if (!recent.length) {
            list.innerHTML = '<p class="sig-activity-empty">No recent signals.</p>';
            return;
        }
        list.innerHTML = recent.map(buildActivityRow).join('');
    }

    function _wireActivityList() {
        var list = document.getElementById('sig-activity-list');
        if (!list || list.dataset.wired === '1') return;
        list.dataset.wired = '1';
        list.addEventListener('click', function (e) {
            var row = e.target.closest('.sig-activity-row');
            if (!row) return;
            var idx = parseInt(row.dataset.idx, 10);
            if (isNaN(idx)) return;
            _closeDetailPanel();
            _updateCarousel(idx);
        });
    }

    /* ── Carousel: store filtered set and re-render from index 0 ── */
    function _buildCarousel(signals) {
        _carouselSignals = signals;
        _carouselIndex   = 0;
        _renderCarousel();
        _wireCarouselClick();
        _wireDetailPanel();
    }

    function _renderCommandCenter() {
        var container = document.getElementById('latest-signals-list');
        var outer = document.querySelector('.sig-carousel-outer');
        var footer = document.querySelector('.sig-carousel-footer');
        if (!container) return;

        if (_autoplayTimer) { clearInterval(_autoplayTimer); _autoplayTimer = null; }
        if (footer) footer.style.display = 'none';
        if (outer) outer.classList.remove('deck-mode', 'grid-mode');

        container.innerHTML = _carouselSignals.map(buildCard).join('');
        _renderActivityList(_carouselSignals);
        _updateCarousel(_carouselIndex);
    }

    function _buildCommandCenter(signals) {
        _carouselSignals = signals;
        _carouselIndex = Math.min(_carouselIndex || 0, Math.max(signals.length - 1, 0));
        _renderCommandCenter();
        _wireCarouselClick();
        _wireActivityList();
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

        _viewMode = 'command';
        if (container) container.classList.remove('grid-mode');
        if (outer)     { outer.classList.remove('grid-mode'); outer.classList.remove('deck-mode'); }
        if (footer)    footer.style.display = 'none';
        if (icon) { icon.className = 'fas fa-list'; }
        if (btn)  btn.classList.remove('active');
        _buildCommandCenter(signals);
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

    var _filtersWired = false;
    function _wireSignalFilters() {
        if (_filtersWired) return;
        var controls = document.getElementById('sig-bottom-controls');
        if (!controls) return;
        _filtersWired = true;

        controls.addEventListener('click', function (e) {
            var statusBtn = e.target.closest('[data-sig-status]');
            var dirBtn = e.target.closest('[data-sig-dir]');

            if (statusBtn) {
                controls.querySelectorAll('[data-sig-status]').forEach(function (btn) {
                    btn.classList.toggle('active', btn === statusBtn);
                });
                _activeStatus = statusBtn.dataset.sigStatus || 'ALL';
                _carouselIndex = 0;
                _closeDetailPanel();
                renderSignals(_allSignals);
                return;
            }

            if (dirBtn) {
                controls.querySelectorAll('[data-sig-dir]').forEach(function (btn) {
                    btn.classList.toggle('active', btn === dirBtn);
                });
                _activeDirection = dirBtn.dataset.sigDir || 'ALL';
                _carouselIndex = 0;
                _closeDetailPanel();
                renderSignals(_allSignals);
            }
        });

        var search = document.getElementById('sig-ticker-search');
        if (search) {
            search.addEventListener('input', function () {
                _tickerSearch = stockUpper(search.value);
                _carouselIndex = 0;
                _closeDetailPanel();
                renderSignals(_allSignals);
            });
        }
    }

    /* ── Render (applies active filter on top of _allSignals) ── */
    function renderSignals(signals) {
        var container = document.getElementById('latest-signals-list');
        var badge     = document.getElementById('latest-signals-count');
        if (!container) return;

        if (signals === null) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-circle-exclamation"></i> Could not reach signals server. Retrying…</p>';
            _renderActivityList([]);
            var footer = document.querySelector('.sig-carousel-footer');
            if (footer) footer.style.display = 'none';
            return;
        }

        /* Hard ticker lock for single-channel users */
        if (_tickerFilter === '__NO_ACCESS__') {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-hourglass-half"></i> Choose your channel in <a href="welcome-setup.html" style="color:var(--primary-gold);text-decoration:underline;">welcome setup</a> to see live signals.</p>';
            _renderActivityList([]);
            var footerNA = document.querySelector('.sig-carousel-footer');
            if (footerNA) footerNA.style.display = 'none';
            if (badge) badge.textContent = '0';
            return;
        }
        if (_tickerFilter) {
            signals = signals.filter(function (s) { return stockUpper(s.stock) === _tickerFilter; });
        } else {
            /* Bundle: apply ticker filter */
            if (_activeTicker !== 'ALL') {
                signals = signals.filter(function (s) { return stockUpper(s.stock) === _activeTicker; });
            }
        }

        /* Site-wide channel toggles */
        var singlePaidTicker = _tickerFilter && _tickerFilter !== '__NO_ACCESS__';
        if (_channelEnabled && typeof _channelEnabled === 'object' && !singlePaidTicker) {
            signals = signals.filter(function (s) {
                return _channelEnabled[stockUpper(s.stock)] !== false;
            });
        }

        if (_tickerSearch) {
            signals = signals.filter(function (s) {
                return signalMatchesSearch(s, _tickerSearch);
            });
        }
        if (_activeStatus !== 'ALL') {
            signals = signals.filter(function (s) {
                return signalMatchesStatus(s, _activeStatus);
            });
        }
        if (_activeDirection !== 'ALL') {
            signals = signals.filter(function (s) {
                return ((s.contract || {}).type || '').toLowerCase() === _activeDirection.toLowerCase();
            });
        }
        signals = signals.slice(0, 9);

        if (badge) badge.textContent = signals.length;

        /* Update quick-stat strips after signals load */
        _updateSignalStats(signals);

        if (signals.length === 0) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><i class="fas fa-satellite-dish"></i> No signals match this filter.</p>';
            _renderActivityList([]);
            var footer2 = document.querySelector('.sig-carousel-footer');
            if (footer2) footer2.style.display = 'none';
            return;
        }

        _wireSignalFilters();
        _wireViewToggle(signals);
        _applyViewMode(signals);
    }

    /* ── Update live signal quick stats used by the mission panels ── */
    function _updateSignalStats(filtered) {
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
            _activeStatus    = 'ALL';
            _tickerSearch    = '';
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

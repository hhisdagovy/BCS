// harness-visible:2026-07-01T06:30:00Z
(function () {
    const BACKEND_URL = 'https://api.bluechipsignals.online';

    const TICKERS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL'];

    const STOCK_STYLES = {
        SPY:  { bg: 'rgba(179,161,125,0.15)', color: '#c9b037', top: 'linear-gradient(90deg,#c9b037,#e2cfb5)' },
        TSLA: { bg: 'rgba(232,33,39,0.12)',   color: '#e82127', top: 'linear-gradient(90deg,#e82127,#ff6b6b)' },
        META: { bg: 'rgba(91,158,255,0.12)',   color: '#5b9eff', top: 'linear-gradient(90deg,#5b9eff,#93c5fd)' },
        AAPL: { bg: 'rgba(216,216,216,0.14)',  color: '#d8d8d8', top: 'linear-gradient(90deg,#c8c8c8,#e8e8e8)' },
        NVDA: { bg: 'rgba(118,185,0,0.12)',    color: '#76b900', top: 'linear-gradient(90deg,#76b900,#a3e635)' },
        AMZN: { bg: 'rgba(255,153,0,0.12)',    color: '#ff9900', top: 'linear-gradient(90deg,#ff9900,#fbbf24)' },
        CRM:  { bg: 'rgba(1,118,211,0.12)',    color: '#0176d3', top: 'linear-gradient(90deg,#0176d3,#5b9eff)' },
        SPCX: { bg: 'rgba(167,139,250,0.12)',  color: '#a78bfa', top: 'linear-gradient(90deg,#a78bfa,#c4b5fd)' },
        MSFT: { bg: 'rgba(0,164,239,0.12)',    color: '#00a4ef', top: 'linear-gradient(90deg,#00a4ef,#7dd3fc)' },
        GOOGL:{ bg: 'rgba(251,188,4,0.12)',    color: '#fbbc04', top: 'linear-gradient(90deg,#fbbc04,#fde68a)' },
    };

    const STOCK_SEARCH_ALIASES = {
        SPY:  ['S&P 500 ETF Trust', 'S&P 500 ETF'],
        TSLA: ['Tesla, Inc.', 'Tesla Inc.'],
        META: ['Meta Platforms'],
        AAPL: ['Apple Inc.'],
        NVDA: ['NVIDIA Corporation', 'NVIDIA Corp.'],
        AMZN: ['Amazon.com, Inc.', 'Amazon.com'],
        CRM:  ['Salesforce, Inc.', 'Salesforce'],
        SPCX: ['SpaceX', 'Space Exploration Technologies Corp'],
        MSFT: ['Microsoft Corporation', 'Microsoft Corp.'],
        GOOGL:['Alphabet Inc.', 'Alphabet'],
    };

    /* ── Module-level state ── */
    var _tickerFilter    = null;   // '__NO_ACCESS__', or the one Vigil pick
    var _tickerFilters   = null;   // the entitled set: Signum's six, Vigil's one, null for staff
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
    var _carouselSignals      = [];     // current filtered set rendered in command center
    var _carouselClickWired   = false;  // ensure click handler is attached only once

    /* ── Activity auto-fit state (desktop) ── */
    var _activityShown = 5;      // rows rendered in the panel; 5 base, up to 9
    var _autofitQueued = false;  // an autofit rAF is already scheduled
    var _autofitBusy   = false;  // an autofit measurement is in progress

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

    /* ── Entry/exit story composer (also used by dashboard channel trade rows) ──
     * Narratives derived ONLY from data the Algo logged on the signal row.
     * Entry prefers the AI story in context_json (fenced as AI-generated);
     * everything else is deterministic — nothing is invented.
     */
    function _fmtStoryDate(ts) {
        var d = parseSignalDate(ts);
        if (!d) return '';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
    }

    function signalIsClosed(s) {
        var lower = String((s && s.status) || '').toLowerCase();
        return !!(s && (s.closed_at || s.exit_price != null || lower === 'closed' || lower === 'stopped'));
    }

    function _dirWord(s) {
        var t = String(((s && s.contract) || {}).type || '').toLowerCase();
        return t === 'put' ? 'put' : 'call';
    }

    function composeEntryStory(s) {
        if (!s) return null;
        var ctx = s.context_json || null;
        var aiStory = ctx && (ctx.story_member || ctx.story_draft);
        if (aiStory) return { text: String(aiStory), ai: true, parts: [String(aiStory)] };

        var parts = [];
        var dir = _dirWord(s);
        var title = s.signal_title ? String(s.signal_title) : (dir === 'put' ? 'Put' : 'Call') + ' setup';
        var entry = parseFloat(s.price);
        var when = _fmtStoryDate(s.timestamp);
        parts.push((s.stock || '') + ' fired a ' + title + ' signal' + (when ? ' on ' + when : '') +
            (isNaN(entry) ? '.' : ' with shares at $' + entry.toFixed(2) + '.'));

        var vwap = parseFloat(s.vwap);
        if (!isNaN(entry) && !isNaN(vwap) && vwap) {
            var pct = (entry - vwap) / vwap * 100;
            if (pct > 0.15)       parts.push('Price was trading ' + pct.toFixed(2) + '% above the session average at the trigger — buyers were in control.');
            else if (pct < -0.15) parts.push('Price was ' + Math.abs(pct).toFixed(2) + '% below the session average at the trigger.');
            else                  parts.push('Price was hugging the session average — a balanced tape before the trigger fired.');
        }
        var mfi = parseFloat(s.mfi);
        if (!isNaN(mfi)) {
            if (mfi >= 70)      parts.push('Participation was elevated — flow leaned aggressive into the move.');
            else if (mfi >= 55) parts.push('Participation was healthy — enough flow to support the entry.');
            else if (mfi >= 40) parts.push('Participation was moderate — not overheated, but sufficient for the setup.');
            else                parts.push('Participation was light — structure and timing still aligned.');
        }
        var c = s.contract || {};
        if (c.strike != null) {
            var line = 'The live alert used the $' + parseFloat(c.strike) + ' ' + dir;
            if (c.expiration) line += ' expiring ' + formatExp(c.expiration);
            line += '.';
            if (c.premium != null) line += ' Entry premium was $' + parseFloat(c.premium).toFixed(2) + '.';
            parts.push(line);
        }
        return parts.length ? { text: parts.join(' '), ai: false, parts: parts } : null;
    }

    function composeExitStory(s) {
        if (!s || !signalIsClosed(s)) return null;
        var dir = _dirWord(s);
        var reason = String(s.exit_reason || '').trim();
        var rl = reason.toLowerCase();
        var parts = [];

        if (/stop/.test(rl)) {
            parts.push('The Algo closed this ' + s.stock + ' ' + dir + ' at its protective stop — the move went against the position past the level the system tolerates.');
        } else if (/tp\s*3|final/.test(rl)) {
            parts.push('The Algo closed this ' + s.stock + ' ' + dir + ' after price ran through the final profit target.');
        } else if (/tp\s*2/.test(rl)) {
            parts.push('The Algo closed this ' + s.stock + ' ' + dir + ' at the second profit target.');
        } else if (/tp\s*1/.test(rl)) {
            parts.push('The Algo closed this ' + s.stock + ' ' + dir + ' at the first profit target.');
        } else if (/fail|continuation/.test(rl)) {
            parts.push('The next session did not confirm the move, so the Algo cut this ' + s.stock + ' ' + dir + ' rather than hold a fading setup.');
        } else if (/expir/.test(rl)) {
            parts.push('This ' + s.stock + ' ' + dir + ' reached contract expiry and the Algo closed it.');
        } else {
            parts.push('The Algo closed this ' + s.stock + ' ' + dir + '.');
        }
        if (reason) parts.push('Logged exit reason: "' + reason + '".');

        var entry = parseFloat(s.price);
        var exit = s.exit_price != null ? parseFloat(s.exit_price) : NaN;
        var favorablePct = null;
        if (!isNaN(entry) && !isNaN(exit) && entry) {
            var movePct = (exit - entry) / entry * 100;
            var favorable = dir === 'put' ? movePct < 0 : movePct > 0;
            favorablePct = dir === 'put' ? -movePct : movePct;
            parts.push('Shares exited at $' + exit.toFixed(2) + ', ' + Math.abs(movePct).toFixed(2) + '% ' +
                (movePct >= 0 ? 'above' : 'below') + ' the $' + entry.toFixed(2) + ' entry — ' +
                (favorable ? 'in favor of' : 'against') + ' the ' + dir + ' side.');
        }

        var tps = [];
        if (s.tp1_at) tps.push('TP1' + (_fmtStoryDate(s.tp1_at) ? ' on ' + _fmtStoryDate(s.tp1_at) : ''));
        if (s.tp2_at) tps.push('TP2' + (_fmtStoryDate(s.tp2_at) ? ' on ' + _fmtStoryDate(s.tp2_at) : ''));
        if (tps.length) parts.push('The position reached ' + tps.join(' and ') + ' before the exit.');
        else if (!/tp/.test(rl)) parts.push('No profit target was reached before the exit.');

        var d0 = parseSignalDate(s.timestamp), d1 = parseSignalDate(s.closed_at);
        if (d0 && d1 && d1 > d0) {
            var mins = Math.round((d1 - d0) / 60000);
            var span;
            if (mins < 60) span = mins + (mins === 1 ? ' minute' : ' minutes');
            else if (mins < 1440) { var h = Math.round(mins / 60); span = h + (h === 1 ? ' hour' : ' hours'); }
            else { var days = Math.round(mins / 1440); span = days + (days === 1 ? ' day' : ' days'); }
            parts.push('The position was open for ' + span + '.');
        }
        return { text: parts.join(' '), pct: favorablePct, parts: parts };
    }

    window.BCSSignalStory = {
        entry: composeEntryStory,
        exit: composeExitStory,
        isClosed: signalIsClosed
    };

    /* ── Outcome + story helpers for the redesigned detail card ─────────
     * The story moved inside the card (the strip under the carousel is
     * gone). The exit story's percent is re-rendered as one signed,
     * one-color span ("+5.31%" all green, "-2.10%" all red) instead of
     * the bare "5.31%" the composer produces. */

    /* Human duration between entry and exit ("23 hours"), same math as
     * the exit story's "open for" sentence. Empty when unusable. */
    function signalDurationText(s) {
        var d0 = parseSignalDate(s.timestamp), d1 = parseSignalDate(s.closed_at);
        if (!d0 || !d1 || d1 <= d0) return '';
        var mins = Math.round((d1 - d0) / 60000);
        if (mins < 60) return mins + (mins === 1 ? ' minute' : ' minutes');
        if (mins < 1440) { var h = Math.round(mins / 60); return h + (h === 1 ? ' hour' : ' hours'); }
        var days = Math.round(mins / 1440);
        return days + (days === 1 ? ' day' : ' days');
    }

    /* Outcome of a closed signal: signed percent in the trade's favor,
     * the exit price, and how long it was open. Null unless closed with
     * parseable entry and exit prices. */
    function signalOutcome(s) {
        if (!s || !signalIsClosed(s)) return null;
        var exit = s.exit_price != null ? parseFloat(s.exit_price) : NaN;
        if (isNaN(exit)) return null;
        var pct = directionalPct(s, exit);
        if (pct == null) return null;
        return {
            pct: pct,
            cls: pct >= 0 ? 'pos' : 'neg',
            text: (pct >= 0 ? '+' : '-') + Math.abs(pct).toFixed(2) + '%',
            exit: fmtMoney(exit),
            duration: signalDurationText(s)
        };
    }

    /* Story HTML for the in-card story block. Escapes the composer text,
     * then swaps the exit story's bare percent for a signed, one-color
     * span. Entry stories carry no pct, so they pass through unchanged. */
    function storyHtml(story) {
        if (!story || !story.text) return '';
        var html = escapeHtml(story.text);
        if (story.pct != null && isFinite(story.pct)) {
            var raw = Math.abs(story.pct).toFixed(2) + '%';
            var signed = (story.pct >= 0 ? '+' : '-') + raw;
            var cls = story.pct >= 0 ? 'pos' : 'neg';
            html = html.replace(raw, '<span class="sig-story-pct ' + cls + '">' + signed + '</span>');
        }
        return html;
    }

    /* Story slice HTML: the same escaping and percent span as storyHtml,
     * over a subset of the story's sentences. The percent is replaced only
     * when it falls inside the slice, so the short version never shows a
     * bare percent and the full version keeps its colored span. */
    function storySliceHtml(story, sliceParts) {
        if (!story || !sliceParts || !sliceParts.length) return '';
        var html = escapeHtml(sliceParts.join(' '));
        if (story.pct != null && isFinite(story.pct)) {
            var raw = Math.abs(story.pct).toFixed(2) + '%';
            var signed = (story.pct >= 0 ? '+' : '-') + raw;
            var cls = story.pct >= 0 ? 'pos' : 'neg';
            html = html.replace(raw, '<span class="sig-story-pct ' + cls + '">' + signed + '</span>');
        }
        return html;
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

    /* One cell of the detail stat grid: small label over a strong value.
     * Returns '' when there is nothing to show, so the grid only renders
     * cells with real data. The label class lets the phone grid reorder
     * cells by CSS order without touching the DOM order desktop renders. */
    function buildStatCell(label, value, extraClass) {
        if (value == null || value === '' || value === '-') return '';
        return '<div class="sig-stat-cell sig-stat-' + String(label).toLowerCase() + (extraClass ? ' ' + extraClass : '') + '">' +
            '<span>' + escapeHtml(label) + '</span>' +
            '<strong>' + escapeHtml(value) + '</strong>' +
        '</div>';
    }


    function directionalPct(s, price) {
        var entry = parseFloat(s.price);
        var p = parseFloat(price);
        if (isNaN(entry) || isNaN(p) || !entry) return null;
        var dir = _dirWord(s);
        return (dir === 'put' ? (entry - p) : (p - entry)) / entry * 100;
    }



    /* ── Live position value ──────────────────────────────────────────────
     * An open card shows what the CONTRACT is worth now, not just what the
     * underlying did. The value is the latest REAL stored quote for the
     * contract while one is fresh (the collector sweeps every 5 minutes);
     * between sweeps it is modeled from the live share price, anchored to
     * the implied vol of that quote instead of the entry IV. With no
     * quote at all it falls back to the entry-IV model. See
     * bcs-options-pricing.mjs (repriceLive, STORED_QUOTE_MAX_AGE_MIN).
     * The basis is labeled on the card: a stored value says so in the
     * note, a modeled one keeps the "Modeled, not a broker fill" wording.
     *
     * Quotes come free from the ticker-tape poll in pages/dashboard-app.js
     * (Finnhub, 60s) via the 'bcs:quotes' event. Stored quotes are fetched
     * from the backend once per card per 4 minutes, never per tick.
     */
    var _pricing = null;
    var _pricingPromise = null;

    function _loadPricing() {
        if (_pricing) return Promise.resolve(_pricing);
        if (!_pricingPromise) {
            _pricingPromise = import('/assets/js/bcs-options-pricing.mjs?v=scanner-open-pnl')
                .then(function (m) { _pricing = m; return m; })
                .catch(function (e) {
                    console.warn('[BCS] options pricing module unavailable:', e);
                    return null;
                });
        }
        return _pricingPromise;
    }

    function _signalById(id) {
        for (var i = 0; i < _allSignals.length; i++) {
            if (String(_allSignals[i].id) === String(id)) return _allSignals[i];
        }
        return null;
    }

    function _fmtSigned(n, decimals) {
        var d = decimals == null ? 2 : decimals;
        return (n >= 0 ? '+' : '-') + '$' + Math.abs(n).toFixed(d);
    }



    /* ── CURRENT price row (open trades, phones) ────────────────────────
     * The live underlying price in the exit row's slot. Painted from the
     * same quote tick as the contract value, without re-rendering the
     * card. Green when the position is in the money in its direction
     * (CALL: spot above entry; PUT: spot below entry), red otherwise,
     * with the same faint tint as the exit row. The underlying can read
     * green while the premium P&L reads red on decay; the row follows
     * the underlying vs entry, the Contract Value box keeps its own
     * premium-based color. No quote yet means an em dash, same
     * unavailable handling as the live Contract Value block. After the
     * market closes the spot is the last close, so the row just stops
     * moving. */
    function _paintCurrentRows() {
        var rows = document.querySelectorAll('[data-current-for]');
        if (!rows.length) return;
        var quotes = window.bcsLiveQuotes || {};
        Array.prototype.forEach.call(rows, function (row) {
            var priceEl = row.querySelector('[data-current-price]');
            var s = _signalById(row.getAttribute('data-current-for'));
            if (!s || !priceEl) return;
            var spot = quotes[stockUpper(s.stock)];
            var entry = Number(s.price);
            if (spot == null || !isFinite(Number(spot)) || !isFinite(entry) || !entry) {
                priceEl.textContent = '—';
                if (row.classList) { row.classList.remove('sig-current-win'); row.classList.remove('sig-current-loss'); }
                return;
            }
            var inMoney = _dirWord(s) === 'put' ? Number(spot) < entry : Number(spot) > entry;
            priceEl.textContent = fmtMoney(spot);
            if (row.classList) {
                row.classList.toggle('sig-current-win', inMoney);
                row.classList.toggle('sig-current-loss', !inMoney);
            }
        });
    }

    /* ── Trend spark, Minimal (Example 3, Hamza's pick) ───────────────
     * A minimal sparkline of the REAL underlying price path over the
     * contract life, in the top-right empty space beside the entry/exit
     * prices on desktop, stacked under the prices on phones. Signed
     * percent vs entry up front (the same directionalPct the story and
     * the dots already use), green when winning, red when losing, the
     * same rule as the exit and CURRENT rows.
     *
     * Data: /api/replay/bars (1m bars, Yahoo via the backend, already
     * live and already used by the trade replay). One fetch per ET date
     * in [entry, close/now]. No bars, no spark: the container stays
     * empty and CSS hides it, so the card reads exactly as before.
     * Nothing is ever invented: a fabricated path never ships.
     *
     * Sessions draw separately: one line and one fill per ET date, with
     * a gap where no trading happened, so a dead day is never bridged
     * by a line that was never traded.
     *
     * Open trades show entry to the last traded bar with a current dot;
     * the path ends at the last bar, never at now, so no flat line drags
     * past the close into the night. The quote tick repaints only the
     * tail point and the percent from the cached bars, never a refetch,
     * same as the CURRENT row. */

    var SPARK_MAX_DAYS = 45;    // contract windows longer than this degrade to no spark
    var SPARK_MAX_POINTS = 64;  // downsampled path length
    var SPARK_W = 260, SPARK_H = 48;
    /* The aspect sets the rendered height at any card width: the chart
     * stretches to fill the price row, so a tall viewBox towers over
     * the entry/exit prices on a wide desktop (at 96 the SVG ran 241px
     * tall against a 128px price column and dangled far below the dots
     * block). At 48 the worst case, the 1760px container cap, renders
     * 120px tall, so the whole spark block (percent + chart) sits inside
     * the same band as the prices and the dots. */
    var _sparkLoading = {};     // signal id -> in-flight load
    var _sparkCache = {};       // signal id -> { bars, loadedAt, closed }
    var _sparkReady = {};       // signal id -> { s, bars, win }

    /* Contract window in epoch ms. Null when the entry or the end cannot
     * be parsed, the end precedes the entry, or the window is longer
     * than the replay lookback can serve in one card load. */
    function sparkWindow(s, nowMs) {
        if (!s) return null;
        var from = parseSignalDate(s.timestamp);
        var closed = signalIsClosed(s);
        var to = closed ? parseSignalDate(s.closed_at) : new Date(nowMs == null ? Date.now() : nowMs);
        if (!from || !to) return null;
        var fromMs = from.getTime(), toMs = to.getTime();
        if (!isFinite(fromMs) || !isFinite(toMs) || toMs <= fromMs) return null;
        if (toMs - fromMs > SPARK_MAX_DAYS * 86400000) return null;
        return { fromMs: fromMs, toMs: toMs, closed: closed };
    }

    /* ET calendar date (YYYY-MM-DD) for an epoch ms. */
    function _etDateStr(ms) {
        try {
            return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        } catch (_) {
            var d = new Date(ms);
            return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
        }
    }

    /* Every ET date in [fromMs, toMs], inclusive, in order. */
    function sparkEtDates(fromMs, toMs) {
        var dates = [];
        var end = _etDateStr(toMs);
        var parts = _etDateStr(fromMs).split('-');
        var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
        var guard = 0;
        while (guard++ <= SPARK_MAX_DAYS + 1) {
            var cur = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            dates.push(cur);
            if (cur >= end) break;
            var nxt = new Date(Date.UTC(y, m - 1, d + 1));
            y = nxt.getUTCFullYear(); m = nxt.getUTCMonth() + 1; d = nxt.getUTCDate();
        }
        return dates;
    }

    /* Group a time-sorted point list by ET date. A session is one
     * maximal run of points on the same calendar date in New York. */
    function sparkSegments(points) {
        var segs = [];
        (points || []).forEach(function (p) {
            if (!p) return;
            var day = _etDateStr(p.t);
            var last = segs[segs.length - 1];
            if (last && last.day === day) last.points.push(p);
            else segs.push({ day: day, points: [p] });
        });
        return segs;
    }

    /* Evenly spaced downsample of one session, first and last always
     * kept. Identical to the old whole-list pass when there is one
     * session, so a single-day trade renders exactly as before. */
    function _downsampleSegment(points, budget) {
        if (budget < 2) return points.slice(0, 1);
        if (points.length <= budget) return points.slice();
        var keep = [points[0]];
        var step = (points.length - 1) / (budget - 1);
        for (var i = 1; i < budget - 1; i++) keep.push(points[Math.round(i * step)]);
        keep.push(points[points.length - 1]);
        return keep;
    }

    /* 1m bars ([ts_ms, open, high, low, close, volume]) clipped to the
     * contract window, anchored on the true entry price at entry time
     * and the true end price at the end time, downsampled to at most
     * SPARK_MAX_POINTS with first and last always kept. Null when fewer
     * than two points survive, and null when no real bar falls inside the
     * window: entry and end anchors alone would draw a straight line
     * that was never traded, and a fabricated path never ships.
     *
     * The list is grouped by ET date before downsampling, so a session
     * keeps its own first and last points and the 64-point budget is
     * shared across sessions by size. Null also when no session keeps
     * two points: a lone anchor, or a lone bar on a dead day, is not
     * a path, and the gap between sessions is never bridged. */
    function sparkPoints(bars, fromMs, toMs, entryPrice, endPrice) {
        var entry = parseFloat(entryPrice), end = parseFloat(endPrice);
        if (!isFinite(entry) || !isFinite(end)) return null;
        var pts = [], real = 0;
        (bars || []).forEach(function (b) {
            if (!b || b[0] == null || b[4] == null) return;
            var t = Number(b[0]), c = Number(b[4]);
            if (!isFinite(t) || !isFinite(c)) return;
            if (t < fromMs || t > toMs) return;
            pts.push({ t: t, c: c });
            real++;
        });
        if (real === 0) return null;
        pts.sort(function (a, b) { return a.t - b.t; });
        var deduped = [];
        pts.forEach(function (p) {
            if (deduped.length && deduped[deduped.length - 1].t === p.t) deduped[deduped.length - 1] = p;
            else deduped.push(p);
        });
        deduped.unshift({ t: fromMs, c: entry });
        deduped.push({ t: toMs, c: end });
        /* The end anchor may land on the last bar's timestamp (the
         * render caps the window at the last traded bar, so the anchor
         * sits at that bar's time). A bar plus an anchor at one
         * timestamp is one point, not a path: drop the bar and keep the
         * anchor, which carries the true end price. Without this a lone
         * bar plus its own end anchor would fake a drawable session. */
        if (deduped.length >= 2 && deduped[deduped.length - 1].t === deduped[deduped.length - 2].t) {
            deduped.splice(deduped.length - 2, 1);
        }
        var segs = sparkSegments(deduped);
        var total = deduped.length;
        var budgets = segs.map(function (sg) {
            return Math.min(sg.points.length, Math.max(2, Math.floor(SPARK_MAX_POINTS * sg.points.length / total)));
        });
        var sum = budgets.reduce(function (a, b) { return a + b; }, 0);
        while (sum > SPARK_MAX_POINTS) {
            var bi = -1;
            budgets.forEach(function (b, i) { if (b > 1 && (bi < 0 || b > budgets[bi])) bi = i; });
            if (bi < 0) break;
            budgets[bi]--;
            sum--;
        }
        var out = [], drawable = false;
        segs.forEach(function (sg, i) {
            var kept = _downsampleSegment(sg.points, budgets[i]);
            if (kept.length >= 2) drawable = true;
            out = out.concat(kept);
        });
        if (!drawable) return null;
        return out.length >= 2 ? out : null;
    }

    /* Minimal spark SVG for a point list: soft area fill, one line, an
     * entry dot (white ring) and an end dot (filled). Data maps to a
     * plot box with insets, never the full viewBox, so the stroke and
     * the dots never clip at the frame edge.
     *
     * One polyline and one area polygon per trading session (ET date).
     * Sessions sit side by side with a fixed gap where no trading
     * happened, so a dead day like Thanksgiving never gets a line or a
     * fill across it. A session's width follows its traded time span,
     * so a minute of trading is the same horizontal distance in every
     * session. The vertical scale stays global, so sessions stay
     * comparable. A lone anchor draws no line and no fill. A faint
     * dashed bridge joins consecutive sessions that both drew a line,
     * so the path reads as one line; it carries no fill. */
    function sparkSvg(points, pctCls) {
        var color = pctCls === 'neg' ? '#f87171' : '#4ade80';
        var padL = 4, padR = 4, padT = 12, padB = 6;
        var plotW = SPARK_W - padL - padR, plotH = SPARK_H - padT - padB;
        var segs = sparkSegments(points);
        var min = Infinity, max = -Infinity;
        (points || []).forEach(function (p) { if (p.c < min) min = p.c; if (p.c > max) max = p.c; });
        if (!(max > min)) { max = min + Math.abs(min) * 0.01 + 0.5; min = min - Math.abs(min) * 0.01 - 0.5; }
        var GAP = 10, MIN_W = 10;
        var spans = segs.map(function (sg) { return sg.points[sg.points.length - 1].t - sg.points[0].t; });
        var totalSpan = spans.reduce(function (a, b) { return a + b; }, 0);
        var avail = plotW - GAP * (segs.length - 1);
        var widths = segs.map(function (sg, i) {
            return totalSpan > 0 ? Math.max(MIN_W, avail * spans[i] / totalSpan) : avail / segs.length;
        });
        var wSum = widths.reduce(function (a, b) { return a + b; }, 0);
        if (wSum > avail) widths = widths.map(function (w) { return w * avail / wSum; });
        var x0 = [], acc = padL;
        widths.forEach(function (w) { x0.push(acc); acc += w + GAP; });
        function X(i, t) {
            var sg = segs[i], first = sg.points[0].t, last = sg.points[sg.points.length - 1].t;
            var f = last > first ? (t - first) / (last - first) : 0.5;
            return (x0[i] + f * widths[i]).toFixed(1);
        }
        function Y(c) { return (padT + (1 - (c - min) / (max - min)) * plotH).toFixed(1); }
        var base = SPARK_H - padB;
        var parts = ['<svg class="sig-spark-svg" viewBox="0 0 ' + SPARK_W + ' ' + SPARK_H + '" aria-hidden="true">'];
        segs.forEach(function (sg, i) {
            if (sg.points.length < 2) return;
            var line = sg.points.map(function (p) { return X(i, p.t) + ',' + Y(p.c); }).join(' ');
            var area = line + ' ' + X(i, sg.points[sg.points.length - 1].t) + ',' + base + ' ' + X(i, sg.points[0].t) + ',' + base;
            parts.push('<polygon points="' + area + '" fill="' + color + '" fill-opacity="0.12"/>');
            parts.push('<polyline points="' + line + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
        });
        var first = segs[0].points[0], lastSeg = segs[segs.length - 1], last = lastSeg.points[lastSeg.points.length - 1];
        /* Overnight bridge: one faint dashed connector between consecutive
         * sessions that both drew a line, so the eye follows one continuous
         * path and the gap stops reading as a sudden rise or drop. No fill
         * under the bridge, and a lone point never gets one: a segment
         * that drew no line draws no bridge either. */
        segs.forEach(function (sg, i) {
            var next = segs[i + 1];
            if (!next || sg.points.length < 2 || next.points.length < 2) return;
            var a = sg.points[sg.points.length - 1], b = next.points[0];
            parts.push('<line class="sig-spark-bridge" x1="' + X(i, a.t) + '" y1="' + Y(a.c) + '" x2="' + X(i + 1, b.t) + '" y2="' + Y(b.c) + '" stroke="' + color + '" stroke-width="2" stroke-dasharray="4 3" opacity="0.35" stroke-linecap="round"/>');
        });
        parts.push('<circle cx="' + X(0, first.t) + '" cy="' + Y(first.c) + '" r="3.5" fill="#0b0b0e" stroke="#e8e8e8" stroke-width="1.5"/>');
        parts.push('<circle cx="' + X(segs.length - 1, last.t) + '" cy="' + Y(last.c) + '" r="3.5" fill="' + color + '"/>');
        parts.push('</svg>');
        return parts.join('');
    }

    /* End price for the spark: the exit price when closed, the live spot
     * when open and quoted, else the last bar close inside the window. */
    function _sparkEndPrice(s, bars, win) {
        if (win.closed) return parseFloat(s.exit_price);
        var quotes = window.bcsLiveQuotes || {};
        var spot = quotes[stockUpper(s.stock)];
        if (spot != null && isFinite(Number(spot))) return Number(spot);
        var last = null;
        (bars || []).forEach(function (b) {
            if (b && b[0] != null && b[4] != null && Number(b[0]) >= win.fromMs && Number(b[0]) <= win.toMs) last = Number(b[4]);
        });
        return last;
    }

    /* Render the spark into its container from cached bars: percent up
     * front (directionalPct, same logic as the story and the dots) plus
     * the SVG. Leaves the container empty and marks it unavailable
     * when the path cannot be built. */
    function _renderSpark(box, s, bars, win) {
        if (!box || !s || !win) return false;
        var endPrice = _sparkEndPrice(s, bars, win);
        /* End the path at the last traded bar, never at now: after the
         * close the window runs to Date.now() and the line from the
         * 16:00 bar to now draws a flat overnight drag across half the
         * spark. During the session the last bar is about a minute old
         * and the end anchor carries the live spot at that time. */
        var lastBarMs = null;
        (bars || []).forEach(function (b) {
            if (!b || b[0] == null || b[4] == null) return;
            var t = Number(b[0]);
            if (!isFinite(t) || t < win.fromMs || t > win.toMs) return;
            if (lastBarMs == null || t > lastBarMs) lastBarMs = t;
        });
        var endMs = lastBarMs != null ? lastBarMs : win.toMs;
        var points = sparkPoints(bars, win.fromMs, endMs, parseFloat(s.price), endPrice);
        if (!points) {
            /* Clear any earlier render: a stale path must never outlive
             * the bars that drew it. */
            box.innerHTML = '';
            box.setAttribute('data-spark-state', 'unavailable');
            /* The spark box is display:none while empty, so clearing it
             * shrinks the card: the list re-measures with it. */
            _syncCommandFeaturedHeight();
            return false;
        }
        var pct = directionalPct(s, endPrice);
        var pctCls = pct == null ? '' : (pct >= 0 ? 'pos' : 'neg');
        var pctText = pct == null ? '' : (pct >= 0 ? '+' : '-') + Math.abs(pct).toFixed(2) + '%';
        box.innerHTML = '<div class="sig-spark-pct ' + pctCls + '">' + escapeHtml(pctText) + '</div>' + sparkSvg(points, pctCls);
        box.setAttribute('data-spark-state', 'ready');
        var id = s.id != null ? String(s.id) : '';
        if (id) _sparkReady[id] = { s: s, bars: bars, win: win };
        /* The spark box is display:none while empty, so a rendered spark
         * adds height: the list re-measures with it instead of waiting
         * for the next quote tick. */
        _syncCommandFeaturedHeight();
        return true;
    }

    /* Fetch the window's bars (one replay call per ET date) and render.
     * Closed trades cache forever; open trades refetch after 60s so the
     * path keeps up with the session. A failed or empty fetch leaves
     * the container empty: the card reads as before, no fake path. */
    function _loadSparkFor(cardEl, s) {
        if (!cardEl || !s) return;
        var box = cardEl.querySelector('[data-spark-for]');
        if (!box) return;
        var id = s.id != null ? String(s.id) : '';
        if (!id) return;
        if (box.getAttribute('data-spark-state') === 'ready') return;
        if (_sparkLoading[id]) return;
        var win = sparkWindow(s, Date.now());
        if (!win) { box.setAttribute('data-spark-state', 'unavailable'); return; }
        var cached = _sparkCache[id];
        if (cached && (win.closed || Date.now() - cached.loadedAt < 60000)) {
            _renderSpark(box, s, cached.bars, win);
            return;
        }
        _sparkLoading[id] = true;
        box.setAttribute('data-spark-state', 'loading');
        var dates = sparkEtDates(win.fromMs, win.toMs);
        Promise.all(dates.map(function (d) {
            return fetch(BACKEND_URL + '/api/replay/bars?symbol=' + encodeURIComponent(stockUpper(s.stock)) + '&date=' + d, { cache: 'no-store' })
                .then(function (res) { return res.ok ? res.json() : null; })
                .then(function (j) { return (j && Array.isArray(j.bars)) ? j.bars : []; })
                .catch(function () { return []; });
        })).then(function (days) {
            delete _sparkLoading[id];
            var bars = [];
            days.forEach(function (day) { bars = bars.concat(day); });
            var now = document.querySelector('[data-spark-for="' + id + '"]');
            if (!now) return;
            _sparkCache[id] = { bars: bars, loadedAt: Date.now(), closed: win.closed };
            _renderSpark(now, s, bars, win);
        });
    }

    /* Load the spark for the active card only. The other eight cards
     * stay unloaded until the member steps to them. */
    function _loadActiveSpark() {
        var container = document.getElementById('latest-signals-list');
        if (!container) return;
        var active = container.querySelector('.sig-card.active');
        if (!active) return;
        var s = _signalById(active.getAttribute('data-signal-id'));
        _loadSparkFor(active, s);
    }

    /* Quote tick: repaint only the tail of each ready open spark from
     * the cached bars plus the live spot. No refetch, same as the
     * CURRENT row. Closed sparks never move. */
    function _paintSparkTails() {
        Object.keys(_sparkReady).forEach(function (id) {
            var rec = _sparkReady[id];
            if (!rec || !rec.win || rec.win.closed) return;
            var box = document.querySelector('[data-spark-for="' + id + '"]');
            if (!box) return;
            _renderSpark(box, rec.s, rec.bars, rec.win);
        });
    }

    /* Pure spark helpers, exposed for the test suite (same pattern as
     * window.BCSSignalStory). */
    window.BCSSignalSpark = {
        window: sparkWindow,
        dates: sparkEtDates,
        points: sparkPoints,
        segments: sparkSegments,
        svg: sparkSvg,
        render: _renderSpark,
        load: _loadSparkFor,
        loadActive: _loadActiveSpark,
        paintTails: _paintSparkTails
    };

    /* Stored quotes, one per open card, cached 4 minutes (the collector
     * sweeps every 5). A fetch never rejects: on failure the painter uses
     * whatever the cache holds, or nothing, and models the value. */
    var _liveQuoteCache = {};
    var QUOTE_CACHE_TTL_MS = 4 * 60 * 1000;

    function _storedQuoteFor(s, maxAge = QUOTE_CACHE_TTL_MS) {
        var contract = (s && s.contract) || {};
        var key = String(s.id);
        var hit = _liveQuoteCache[key];
        if (hit && (Date.now() - hit.fetchedAt) < maxAge) return Promise.resolve(hit.quote);
        var params = 'symbol=' + encodeURIComponent(stockUpper(s.stock)) +
            '&strike=' + encodeURIComponent(contract.strike) +
            '&expiry=' + encodeURIComponent(contract.expiration) +
            '&type=' + encodeURIComponent(contract.type);
        /* The quote route checks the plan server-side now, so the read
         * carries the session token. No session, no quote; the painter
         * models the value exactly as it does for a missing store row. */
        var session = _supabaseClient && _supabaseClient.auth
            ? _supabaseClient.auth.getSession().catch(function () { return null; })
            : Promise.resolve(null);
        return session.then(function (res) {
            var token = res && res.data && res.data.session && res.data.session.access_token;
            if (!token) throw new Error('No session for quote read');
            return fetch(BACKEND_URL + '/api/signals/latest-quote?' + params, {
                cache: 'no-store',
                signal: AbortSignal.timeout(12000),
                headers: { Authorization: 'Bearer ' + token }
            });
        })
            .then(function (r) { if (!r.ok) throw new Error('Scanner quote unavailable'); return r.json(); })
            .then(function (d) {
                var q = (d && d.quote) || null;
                _liveQuoteCache[key] = { quote: q, fetchedAt: Date.now() };
                return q;
            })
            .catch(function () { return (hit && hit.quote) || null; });
    }

    function _paintLiveReturns() {
        var blocks = document.querySelectorAll('[data-live-for]');
        if (!blocks.length) return;

        _loadPricing().then(function (pricing) {
            if (!pricing) return;
            var quotes = window.bcsLiveQuotes || {};

            /* Fetch the stored quotes first so the first paint can already
             * be real, but never let a slow or dead backend hold the paint
             * hostage: after 3s it paints from the cache (or modeled). */
            var fetches = [];
            Array.prototype.forEach.call(blocks, function (block) {
                var s0 = _signalById(block.getAttribute('data-live-for'));
                if (s0 && !signalIsClosed(s0)) fetches.push(_storedQuoteFor(s0));
            });
            var wait = Promise.all(fetches);
            var timeout = new Promise(function (resolve) { setTimeout(resolve, 3000); });
            Promise.race([wait, timeout]).then(function () {
            Array.prototype.forEach.call(blocks, function (block) {
                var valueEl = block.querySelector('[data-live-value]');
                var pctEl   = block.querySelector('[data-live-pct]');
                var totalEl = block.querySelector('[data-live-total]');
                var noteEl  = block.querySelector('[data-live-note]');
                var explEl  = block.querySelector('[data-live-explain-text]');
                var s = _signalById(block.getAttribute('data-live-for'));
                var contract = (s && s.contract) || {};
                var spot = s ? quotes[stockUpper(s.stock)] : null;
                var cached = s ? _liveQuoteCache[String(s.id)] : null;
                var storedQuote = cached ? cached.quote : null;

                function unavailable(msg) {
                    block.setAttribute('data-live-state', 'unavailable');
                    if (valueEl) valueEl.textContent = '—';
                    if (pctEl)   { pctEl.textContent = ''; pctEl.className = 'sig-live-pct'; }
                    if (totalEl) { totalEl.textContent = ''; totalEl.className = 'sig-live-total'; }
                    if (noteEl)  { noteEl.textContent = msg; noteEl.hidden = false; }
                }

                if (!s) { unavailable('Signal no longer in view.'); return; }
                if (spot == null) { unavailable('Live quote unavailable right now.'); return; }

                var res = pricing.repriceLive({
                    contract_type: contract.type,
                    strike:        contract.strike,
                    premium:       contract.premium,
                    price:         s.price,
                    expiration:    contract.expiration,
                    // bcs_signals timestamps are UTC clock strings (see the 'Z'
                    // convention used by the display code). The pricer must not
                    // read them as browser-local, or afternoon 0DTE entries land
                    // past the expiry cutoff and IV becomes unsolvable.
                    timestamp:     s.timestamp && s.timestamp.length === 19 ? s.timestamp + 'Z' : s.timestamp
                }, spot, Date.now(), { quote: storedQuote });

                if (!res.ok) {
                    unavailable(res.flag === 'premium-below-intrinsic' || res.flag === 'iv-unsolvable'
                        ? 'Contract data on this signal will not price cleanly, so no value is shown.'
                        : 'Not enough contract detail to value this position.');
                    return;
                }

                var pct = res.contractReturn * 100;
                var dir = res.perContract >= 0 ? 'pos' : 'neg';
                var isLowerBound = res.flag === 'intrinsic-lower-bound';
                block.setAttribute('data-live-state', 'ok');
                block.setAttribute('data-live-basis', res.basis || 'modeled');
                /* A filled value clears any earlier unavailable message:
                 * the note only ever carries why-no-value text, so a
                 * stale line must not sit under a good value. */
                if (noteEl) { noteEl.hidden = true; }

                if (valueEl) valueEl.textContent = (isLowerBound ? '≥ ' : '') + '$' + res.value.toFixed(2);
                if (pctEl) {
                    pctEl.textContent = (isLowerBound ? '≥ ' : '') + (pct < 0 ? '-' : '+') + Math.abs(pct).toFixed(1) + '%';
                    pctEl.className = 'sig-live-pct ' + dir;
                }
                if (totalEl) {
                    /* Per contract, no quantity multiplier: there is no
                     * contracts control anymore, so the total is the
                     * per-contract P&L, the same basis as Realized P&L. */
                    totalEl.textContent = (isLowerBound ? '≥ ' : '') + _fmtSigned(res.perContract, 0);
                    totalEl.className = 'sig-live-total ' + dir;
                }

                /* No freshness line (Hamza 2026-12-01): the "Stored quote
                 * from N min ago." note is gone. The note element stays
                 * for the unavailable messages only. */

                if (explEl) {
                    explEl.textContent = isLowerBound
                      ? 'Modeled, not a broker fill. The stored option premium is below the intrinsic value implied by the entry share-price snapshot, so no valid implied volatility exists. We show the contract\'s minimum value from the live share price and strike. Its market value can be higher while time remains.'
                      : res.basis === 'stored'
                      ? 'Real market quote, $' + Number(res.quoteMid).toFixed(2) + ' from ' + Math.round(res.quoteAgeMin) + ' min ago. The value is the latest stored quote for this contract, not a model. Between sweeps the value is modeled from the live share price of $' + Number(spot).toFixed(2) + ', anchored to the implied volatility of that quote.'
                      : res.anchorSource === 'quote'
                      ? 'Modeled, not a broker fill. We reprice the same contract at the live share price of $' + Number(spot).toFixed(2) + ' with the time left to expiry. ' +
                        'Of the ' + _fmtSigned(res.perContract, 0) + ' per contract, ' + _fmtSigned(res.move, 0) +
                        ' is the share-price move and ' + _fmtSigned(res.decay, 0) + ' is time decay. ' +
                        'It holds volatility fixed from the latest stored quote, so a real fill will differ, usually by more on losers.'
                      :
                        'Modeled, not a broker fill. We solve the implied volatility that explains the ' +
                        '$' + Number(contract.premium).toFixed(2) + ' entry premium, then reprice the same contract ' +
                        'at the live share price of $' + Number(spot).toFixed(2) + ' with the time left to expiry. ' +
                        'Of the ' + _fmtSigned(res.perContract, 0) + ' per contract, ' + _fmtSigned(res.move, 0) +
                        ' is the share-price move and ' + _fmtSigned(res.decay, 0) + ' is time decay. ' +
                        'It holds volatility fixed from entry, so a real fill will differ, usually by more on losers.';
                }
            });
            /* The paint can change a card's height (a filled value, a
             * hidden note), so the list re-measures with it instead of
             * waiting for the next quote tick. */
            _syncCommandFeaturedHeight();
            });
        });
    }

    var _liveWired = false;
    function _wireLiveReturns() {
        if (_liveWired) return;
        var container = document.getElementById('latest-signals-list');
        if (!container) return;
        _liveWired = true;

        container.addEventListener('click', function (e) {
            var explain = e.target.closest('[data-live-explain]');
            if (explain) {
                e.stopPropagation();
                var block = explain.closest('.sig-live-block');
                var text = block && block.querySelector('[data-live-explain-text]');
                if (text) {
                    text.hidden = !text.hidden;
                    explain.setAttribute('aria-expanded', text.hidden ? 'false' : 'true');
                }
            }
        });

        document.addEventListener('bcs:quotes', _paintLiveReturns);
        document.addEventListener('bcs:quotes', _paintCurrentRows);
        document.addEventListener('bcs:quotes', _paintSparkTails);
        /* A quote repaint can change the live block's height, so the
         * panel re-balances on the same tick. */
        document.addEventListener('bcs:quotes', _scheduleAutofit);
        /* Same tick, same reason: a freshly filled (or newly unavailable)
         * quote can change a card's natural height, so the list height
         * re-measures with it. */
        document.addEventListener('bcs:quotes', _syncCommandFeaturedHeight);
    }

    /* ── Refresh label (dynamic "Updated Xs ago") ── */
    function _updateRefreshLabel() {
        var el = document.getElementById('signals-refresh-note');
        if (!el) return;
        if (!_lastFetchTs) {
            el.innerHTML = '<img class="bcs-icon" src="/assets/icons/refresh.svg" width="24" height="24" alt="" aria-hidden="true"> Refreshing…';
            return;
        }
        var secs = Math.floor((Date.now() - _lastFetchTs) / 1000);
        var text = secs < 5 ? 'just now' : secs < 60 ? secs + 's ago' : Math.floor(secs / 60) + 'm ago';
        el.innerHTML = '<img class="bcs-icon" src="/assets/icons/refresh.svg" width="24" height="24" alt="" aria-hidden="true"> Updated ' + text;
    }

    function _startRefreshLabel() {
        _lastFetchTs = Date.now();
        _updateRefreshLabel();
        if (_refreshLabelTimer) clearInterval(_refreshLabelTimer);
        _refreshLabelTimer = setInterval(_updateRefreshLabel, 15000);
    }

    /* ── Card builder ── */
    /* ── Merged mobile card (Option 2, C1) ──
     * On phones the activity panel is gone, so the card carries its own
     * header: the trade itself, centered and big, with prev/next arrows on
     * the edges and a dots row under it showing the position in the list.
     * Rendered in every card and hidden on desktop by CSS. The arrows and
     * dots step through the carousel via _updateCarousel, the same call the
     * activity panel arrows use; nothing about the stepping is rebuilt.
     * The footer closes the card with the View All link and the position
     * count ("4 of 9"). index/all come from Array.map; a direct call
     * without them falls back to the live carousel state. */
    /* Helpers for the split modules (backend-signals-dots.js,
     * backend-signals-pnl.js). Those files are loaded before this one
     * and expose window.BCSProgressDots / window.BCSPnlBlocks; the
     * helpers are passed in so the modules stay pure functions of
     * their arguments and never reach back into this IIFE. */
    var _dotsHelpers = { escapeHtml: escapeHtml, fmtMoney: fmtMoney, formatSignalDateParts: formatSignalDateParts, directionalPct: directionalPct };
    var _pnlHelpers = { escapeHtml: escapeHtml, signalIsClosed: signalIsClosed };

    function buildMergedHead(s, index, total) {
        var statusMeta = getStatusMeta(s);
        var statusTime = timeAgo(s.timestamp);
        var statusLine = statusMeta.label + (statusTime ? ' · ' + statusTime : '');
        var dir = _dirWord(s);
        var dots = '';
        for (var i = 0; i < total; i++) {
            dots += '<button type="button" class="sig-carousel-dot' + (i === index ? ' active' : '') + '" data-sig-merged-dot="' + i + '" aria-label="Go to signal ' + (i + 1) + ' of ' + total + '"></button>';
        }
        return '<div class="sig-merged-head">' +
            '<button type="button" class="sig-merged-arrow" data-sig-merged-nav="-1" aria-label="Previous signal"><img class="bcs-icon" src="/assets/icons/chevron-left.svg" width="24" height="24" alt="" aria-hidden="true"></button>' +
            '<div class="sig-merged-title">' +
                '<span class="sig-merged-ticker">' + escapeHtml(s.stock || '-') + '</span>' +
                '<span class="sig-detail-dir ' + dir + '">' + dir.toUpperCase() + '</span>' +
                '<span class="sig-merged-status">' + escapeHtml(statusLine) + '</span>' +
            '</div>' +
            '<button type="button" class="sig-merged-arrow" data-sig-merged-nav="1" aria-label="Next signal"><img class="bcs-icon" src="/assets/icons/chevron-right.svg" width="24" height="24" alt="" aria-hidden="true"></button>' +
        '</div>' +
        '<div class="sig-merged-dots">' + dots + '</div>';
    }

    function buildMergedFoot(index, total) {
        if (!total) return '';
        return '<div class="sig-merged-foot">' +
            '<a href="signal-history" class="sig-merged-link">View All Signals &amp; History<img class="bcs-icon" src="/assets/icons/arrow-right.svg" width="24" height="24" alt="" aria-hidden="true"></a>' +
            '<span class="sig-merged-count">' + (index + 1) + ' of ' + total + '</span>' +
        '</div>';
    }

    function buildCard(s, index, all) {
        var contract = s.contract || {};
        var total = (all && all.length) || _carouselSignals.length || 0;
        var ownIndex = (typeof index === 'number' && index >= 0) ? index : _carouselIndex;
        const style    = STOCK_STYLES[s.stock] || { bg: 'rgba(201,176,55,0.1)', color: '#c9b037', top: 'linear-gradient(90deg,#c9b037,#e2cfb5)' };
        const strike   = fmtMoney(contract.strike);
        const premium  = fmtMoney(contract.premium);
        const price    = fmtMoney(s.price) || '-';
        const expInfo  = formatExpWithUrgency(contract.expiration);
        const duration = formatDuration(contract.expiration);
        const statusMeta = getStatusMeta(s);
        var dir = _dirWord(s);
        var isClosed = signalIsClosed(s);
        var outcome = signalOutcome(s);
        var story = isClosed ? composeExitStory(s) : composeEntryStory(s);
        var storyLabel = isClosed ? 'Why this position closed' : 'Why this position opened';
        var storyFence = isClosed
            ? 'Derived from the Algo’s logged exit data'
            : (story && story.ai
                ? 'AI-generated context · may contain inaccuracies'
                : 'Derived from the signal’s logged entry data');
        var expiryValue = expInfo.label + (duration && duration !== '-' ? ' · ' + duration : '');

        /* DOM order stays Strike, Premium, Expiry, VWAP, MFI, Volume, so
         * desktop renders exactly as before. The right-column mark rides
         * on MFI now, not Premium: on phones the CSS order rules lay the
         * grid out as Strike / MFI, Premium / VWAP, Expiry / Volume, and
         * the right column (MFI, VWAP, Volume) right-aligns under the
         * entry price. The mark is inert above 768px, so desktop is
         * unaffected by which cells carry it. */
        var statCells = [
            buildStatCell('Strike', strike),
            buildStatCell('Premium', premium),
            buildStatCell('Expiry', expiryValue, expInfo.cls ? 'sig-exp-' + expInfo.cls : ''),
            buildStatCell('VWAP', fmtMoney(s.vwap), 'sig-stat-right'),
            buildStatCell('MFI', fmtNum(s.mfi, 1), 'sig-stat-right'),
            buildStatCell('Volume', fmtInt(contract.volume != null ? contract.volume : s.volume), 'sig-stat-right')
        ].filter(Boolean).join('');

        /* The exit row mirrors the entry row exactly: same label size, same
         * big price size, at every breakpoint, because it reuses the entry
         * classes. The outcome percent and the open-duration tail are gone
         * from this line; the why-closed story still carries the percent.
         * The win/loss class drives the C1 outcome color on phones only. */
        var exitLine = '';
        if (outcome) {
            exitLine = '<div class="sig-entry-block sig-exit-block sig-exit-' + (outcome.cls === 'pos' ? 'win' : 'loss') + '">' +
                '<span class="sig-entry-label">Exited</span>' +
                '<div class="sig-entry-price">' + escapeHtml(outcome.exit) + '</div>' +
            '</div>';
        }

        /* CURRENT row, open trades only: the live underlying price in the
         * exit row's slot, same big-price row. Painted by _paintCurrentRows
         * from the quote tick, never by a re-render. When the trade closes
         * the card re-renders with the EXITED row instead; no state
         * machine, the render already distinguishes open vs closed. */
        var currentLine = '';
        if (!isClosed) {
            currentLine = '<div class="sig-entry-block sig-current-block" data-current-for="' + escapeHtml(s.id != null ? String(s.id) : '') + '">' +
                '<span class="sig-entry-label">Current stock price</span>' +
                '<div class="sig-entry-price" data-current-price>—</div>' +
            '</div>';
        }

        return '<div class="sig-card sig-featured-card" data-signal-id="' + escapeHtml(s.id != null ? String(s.id) : '') + '" data-status="' + statusMeta.dataStatus + '" style="--sig-top:' + style.top + ';">' +

            /* Merged mobile head (Hamza 2026-11-29): the ticker and the
             * left/right buttons sit at the top of the card again. Hidden
             * on desktop by CSS, so desktop is unaffected. */
            buildMergedHead(s, ownIndex, total) +

            /* One column now: the timeline cards are gone, so there is no
             * tall left column for the right side to fall short of. DOM
             * order is story, prices, stats, live value, dots, head; on
             * phones that reads why it closed, entry, exit, stats,
             * Progress, name and controls. On desktop the grid lifts the
             * dots up beside the prices (see the detail-col grid rules in
             * dashboard.css). */
            '<div class="sig-detail-col">' +
                '<div class="sig-detail-head">' +
                    '<div class="sig-detail-title">' +
                        '<span class="sig-detail-ticker">' + escapeHtml(s.stock || '-') + '</span>' +
                        '<span class="sig-detail-dir ' + dir + '">' + dir.toUpperCase() + '</span>' +
                    '</div>' +
                    '</div>' +
                    '<div class="sig-price-row">' +
                        '<div class="sig-price-col">' +
                            '<div class="sig-entry-block">' +
                                '<span class="sig-entry-label">Entry Price</span>' +
                                '<div class="sig-entry-price">' + escapeHtml(price) + '</div>' +
                            '</div>' +
                            currentLine +
                            exitLine +
                        '</div>' +
                        '<div class="sig-spark" data-spark-for="' + escapeHtml(s.id != null ? String(s.id) : '') + '" data-spark-state=""></div>' +
                    '</div>' +
            /* Why below the chart (Hamza 2026-11-29): the why-opened /
             * why-closed story reads directly under the spark chart,
             * before the stat grid, so the numbers follow the reason. */
            (storyHtml(story) ? (function () {
                var storyParts = (story && story.parts && story.parts.length) ? story.parts : null;
                var hasMore = !!storyParts && storyParts.length > 2;
                var shortHtml = hasMore ? storySliceHtml(story, storyParts.slice(0, 2)) : storyHtml(story);
                var restHtml = hasMore ? storySliceHtml(story, storyParts.slice(2)) : '';
                return '<div class="sig-story' + (hasMore ? ' sig-story-has-more' : '') + '">' +
                    '<div class="sig-story-head">' +
                        '<div class="sig-story-label">' + escapeHtml(storyLabel) + '</div>' +
                        (hasMore ? '<button type="button" class="sig-story-expand" data-story-expand aria-expanded="false">Read more</button>' : '') +
                    '</div>' +
                    '<p class="sig-story-text">' + shortHtml + '</p>' +
                    (hasMore ? '<p class="sig-story-text-full" data-story-full hidden>' + restHtml + '</p>' : '') +
                    '<div class="sig-story-fence">' + escapeHtml(storyFence) + '</div>' +
                '</div>' +
                '<div class="sig-story-rule" aria-hidden="true"></div>';
            })() : '') +
                (statCells ? '<div class="sig-stat-grid">' + statCells + '</div>' : '') +
                window.BCSPnlBlocks.buildLiveReturnBlock(s, _pnlHelpers) +
                window.BCSPnlBlocks.buildRealizedPnlBlock(s, _pnlHelpers) +
                window.BCSProgressDots.buildProgressDots(s, statusMeta, _dotsHelpers) +
            '</div>' +

            buildMergedFoot(ownIndex, total) +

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

        var activityList = document.getElementById('sig-activity-list');
        if (activityList) {
            _markActivityRow(index);
        }

        _syncCommandFeaturedHeight();
        _loadActiveSpark();
        _scheduleAutofit();
    }

    /* The featured list keeps ONE height: the tallest card in the feed.
     * Sizing to the active card resized the whole left side on every
     * signal switch, which reads as a shuffle. Every card is stretched
     * to the tallest one's height, so switching signals never moves
     * anything below the list. The height is re-measured on feed render,
     * window resize, quote ticks, and story expand/collapse, the only
     * moments a card's natural height can change. */
    function _syncCommandFeaturedHeight() {
        var container = document.getElementById('latest-signals-list');
        if (!container) return;

        var cards = container.querySelectorAll('.sig-card');
        if (!cards.length) {
            container.style.height = '';
            return;
        }

        /* Clear stretched heights so the measurement reads natural heights. */
        Array.prototype.forEach.call(cards, function (card) { card.style.minHeight = ''; });
        container.style.height = '';

        requestAnimationFrame(function () {
            var tallest = 0;
            Array.prototype.forEach.call(cards, function (card) {
                /* offsetHeight, not scrollHeight: the card carries a 1px
                 * border top and bottom, and scrollHeight excludes it,
                 * so a scrollHeight measure leaves the container 2px
                 * short of the cards' rendered height. */
                var h = card.offsetHeight || card.scrollHeight || 0;
                if (h > tallest) tallest = h;
            });
            if (!tallest) return;
            container.style.height = tallest + 'px';
            Array.prototype.forEach.call(cards, function (card) { card.style.minHeight = tallest + 'px'; });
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
            if (!_carouselSignals.length) return;
            /* Merged mobile header: arrows step one trade, dots jump to one.
             * Same _updateCarousel the activity panel arrows call. */
            var mergedNav = e.target.closest('[data-sig-merged-nav]');
            if (mergedNav) {
                e.preventDefault();
                var n = _carouselSignals.length;
                var delta = parseInt(mergedNav.getAttribute('data-sig-merged-nav'), 10) || 0;
                _closeDetailPanel();
                _updateCarousel((_carouselIndex + delta + n) % n);
                return;
            }
            var mergedDot = e.target.closest('[data-sig-merged-dot]');
            if (mergedDot) {
                e.preventDefault();
                var idx = parseInt(mergedDot.getAttribute('data-sig-merged-dot'), 10);
                if (isNaN(idx)) return;
                _closeDetailPanel();
                _updateCarousel(idx);
                return;
            }
            /* Progress dots (phones): tapping a dot swaps the detail line
             * under the dots to that step. No re-render, no carousel move. */
            var progDot = e.target.closest('[data-prog-dot]');
            if (progDot) {
                e.preventDefault();
                var dotsBlock = progDot.closest('.sig-progress-dots');
                if (!dotsBlock) return;
                var allDots = dotsBlock.querySelectorAll('[data-prog-dot]');
                Array.prototype.forEach.call(allDots, function (d) {
                    if (d.classList && d.classList.toggle) d.classList.toggle('selected', d === progDot);
                });
                return;
            }
            /* Story expand (phones): the close description reads two
             * sentences by default; the button top-right reveals the full
             * explanation. No re-render, no carousel move. */
            var storyBtn = e.target.closest('[data-story-expand]');
            if (storyBtn) {
                e.preventDefault();
                var storyBlock = storyBtn.closest('.sig-story');
                if (!storyBlock) return;
                var full = storyBlock.querySelector('[data-story-full]');
                if (!full) return;
                var expanded = full.hasAttribute('hidden');
                if (expanded) full.removeAttribute('hidden');
                else full.setAttribute('hidden', '');
                if (storyBlock.classList) storyBlock.classList.toggle('sig-story-expanded', expanded);
                storyBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
                storyBtn.textContent = expanded ? 'Show less' : 'Read more';
                /* An expanded story can outgrow the tallest card, so the
                 * list re-measures instead of clipping the card. */
                _syncCommandFeaturedHeight();
                return;
            }
            var detailsBtn = e.target.closest('[data-sig-action="details"]');
            if (detailsBtn) {
                e.preventDefault();
                e.stopPropagation();
                if (card.classList.contains('active')) _toggleDetailPanel(card);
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

    /* Minimal activity row: ticker in a fixed-width column, direction,
     * status, relative time. No momentum label, no boxes. */
    function buildActivityRow(s, index) {
        var contract = s.contract || {};
        var typeLower = String(contract.type || '').toLowerCase();
        var isCall = typeLower === 'call';
        var isPut = typeLower === 'put';
        var statusMeta = getStatusMeta(s);
        var signalTime = timeAgo(s.timestamp);
        var directionHtml = (isCall || isPut)
            ? '<span class="sig-activity-dir ' + (isCall ? 'call' : 'put') + '">' + (isCall ? 'CALL' : 'PUT') + '</span>'
            : '';

        var symbol = String(s.stock || '').toUpperCase();
        var archiveState = signalIsClosed(s) || s.closedAt ? 'closed' : 'open';
        return '<button type="button" class="sig-activity-row" data-idx="' + index + '" data-db-symbol="' + escapeHtml(symbol) + '" data-db-state="' + archiveState + '" aria-expanded="false">' +
            '<span class="sig-activity-ticker">' + escapeHtml(s.stock || '-') + '</span>' +
            directionHtml +
            '<span class="sig-activity-side">' +
                '<span class="sig-status-badge ' + statusMeta.cls + '">' + escapeHtml(statusMeta.label) + '</span>' +
                (signalTime ? '<span class="sig-time">' + escapeHtml(signalTime) + '</span>' : '') +
            '</span>' +
        '</button>';
    }

    /* Base list is the 5 most recent signals. The desktop auto-fit adds
     * rows from the already-fetched feed when the detail card is taller;
     * it never renders fewer than 5 (when 5 exist) or more than 9. */
    function _renderActivityList(signals) {
        var list = document.getElementById('sig-activity-list');
        if (!list) return;
        var all = signals || [];
        _activityShown = Math.max(0, Math.min(5, all.length));
        if (list.classList) list.classList.remove('sig-activity-spread');
        if (!all.length) {
            list.innerHTML = '<p class="sig-activity-empty">No recent signals.</p>';
            return;
        }
        list.innerHTML = all.slice(0, _activityShown).map(buildActivityRow).join('');
    }

    /* Marks the row for the selected trade; no-ops when that trade has no
     * row on screen (the list shows 5 of 9 by default). Shared by the
     * carousel step and the auto-fit re-render. */
    function _markActivityRow(index) {
        var list = document.getElementById('sig-activity-list');
        if (!list) return;
        list.querySelectorAll('.sig-activity-row').forEach(function (row) {
            row.classList.toggle('active', parseInt(row.dataset.idx, 10) === index);
        });
    }

    /* ── Activity auto-fit (desktop) ────────────────────────────────────
     * The panel stretches to the card height by the grid, so its
     * offsetHeight never reveals its natural height. Park it at
     * flex-start for one measurement inside the same rAF (nothing paints
     * in between), read the natural height and the natural row height
     * while it is parked, then decide in one pass: add rows from the
     * already-fetched feed until the heights match (cap 9), and spread
     * the rows evenly when 9 still fall short. One add-rows pass and one
     * spread decision per run, so it cannot oscillate. Mobile never runs
     * it: the panel is hidden there. */
    function _isDesktopViewport() {
        try {
            if (window.matchMedia) return window.matchMedia('(min-width: 769px)').matches;
            if (typeof window.innerWidth === 'number') return window.innerWidth > 768;
        } catch (_) { /* fall through to the desktop default */ }
        return true;
    }

    function _scheduleAutofit() {
        if (_autofitQueued) return;
        _autofitQueued = true;
        var raf = (typeof window !== 'undefined' && window.requestAnimationFrame) || function (fn) { return setTimeout(fn, 0); };
        raf(function () {
            _autofitQueued = false;
            _autofitActivity();
        });
    }

    function _setActivitySpread(list, on) {
        if (!list || !list.classList) return;
        list.classList.toggle('sig-activity-spread', !!on);
    }

    function _autofitActivity() {
        if (document.querySelector('.db-chart-pair') || !_isDesktopViewport() || _autofitBusy) return;
        var panel = document.querySelector('.sig-activity-panel');
        var list = document.getElementById('sig-activity-list');
        var container = document.getElementById('latest-signals-list');
        if (!panel || !list || !container) return;
        var card = container.querySelector('.sig-card.active');
        if (!card) return;
        var cardH = card.offsetHeight;
        if (!cardH) return;
        _autofitBusy = true;
        try {
            var prevAlign = panel.style ? panel.style.alignSelf : undefined;
            if (panel.style) panel.style.alignSelf = 'flex-start';
            var naturalH = panel.offsetHeight;
            var firstRow = list.querySelector('.sig-activity-row');
            var rowH = firstRow ? firstRow.offsetHeight : 0;
            if (panel.style) panel.style.alignSelf = prevAlign || '';
            if (!naturalH || !rowH) return;
            if (naturalH >= cardH) {
                _setActivitySpread(list, false);
                return;
            }
            var total = _carouselSignals.length;
            var add = Math.min(total - _activityShown, Math.ceil((cardH - naturalH) / rowH));
            if (add > 0) {
                _activityShown += add;
                list.innerHTML = _carouselSignals.slice(0, _activityShown).map(buildActivityRow).join('');
                _markActivityRow(_carouselIndex);
                naturalH += add * rowH;
            }
            _setActivitySpread(list, naturalH < cardH && _activityShown >= total);
        } finally {
            _autofitBusy = false;
        }
    }

    var _autofitResizeWired = false;
    function _wireAutofitResize() {
        if (_autofitResizeWired) return;
        _autofitResizeWired = true;
        window.addEventListener('resize', function () {
            _syncCommandFeaturedHeight();
            _scheduleAutofit();
        });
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
            if (list.closest('.db-alerts')) {
                const open=row.getAttribute('aria-expanded')==='true';
                list.querySelectorAll('.db-alert-detail').forEach(node=>node.remove());
                list.querySelectorAll('.sig-activity-row').forEach(button=>button.setAttribute('aria-expanded','false'));
                if (open) return;
                const signal=_carouselSignals[idx];
                if (!signal) return;
                row.setAttribute('aria-expanded','true');
                const detail=document.createElement('div');
                detail.className='db-alert-detail';
                const copy=document.createElement('span');
                copy.textContent=signal.signalTitle || signal.signal_title || getStatusMeta(signal).label;
                const link=document.createElement('a');link.className='db-inline-link';link.textContent='Open in History ↗';
                link.href='/trade-desk.html?'+new URLSearchParams({historyTicker:row.dataset.dbSymbol})+'#history';
                detail.append(copy,link);row.after(detail);
                return;
            }
            _closeDetailPanel();
            _updateCarousel(idx);
        });
    }


    function _wireActivityArrows() {
        var panel = document.querySelector('.sig-activity-panel');
        if (!panel || panel.dataset.arrowsWired === '1') return;
        panel.dataset.arrowsWired = '1';
        panel.querySelectorAll('.sig-activity-arrow').forEach(function (btn) {
            btn.addEventListener('click', function () {
                /* Step through the signals, not the rendered rows: the
                 * panel shows 5 of 9 by default, so the row count would
                 * strand trades 6 through 9. */
                var rows = _carouselSignals.length || document.querySelectorAll('#sig-activity-list .sig-activity-row').length;
                if (!rows) return;
                var delta = btn.classList.contains('sig-activity-prev') ? -1 : 1;
                _closeDetailPanel();
                _updateCarousel((_carouselIndex + delta + rows) % rows);
            });
        });
    }


    function _renderCommandCenter() {
        var container = document.getElementById('latest-signals-list');
        var outer = document.querySelector('.sig-carousel-outer');
        var footer = document.querySelector('.sig-carousel-footer');
        if (!container) return;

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
        _wireActivityArrows();
        _wireDetailPanel();
        _wireLiveReturns();
        _wireAutofitResize();
        _paintLiveReturns();
        _paintCurrentRows();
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

    function finiteAlertNumber(value) {
        if (value == null || !['string','number'].includes(typeof value) || String(value).trim() === '') return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    function compactEntryDate(s) {
        // REST already supplies a raw timestamp. Supabase normalization keeps
        // a separate source value so its legacy display fallback cannot look
        // like a recorded entry in the compact Dashboard.
        return parseSignalDate(s.recordedEntryAt === undefined ? s.timestamp : s.recordedEntryAt);
    }

    // One premium leg for the compact detail. The engine nulls the _real
    // pair unless BOTH legs are real, so a closed trade can hold a real
    // entry premium and a modeled exit (or the reverse) with both _real
    // fields empty. The detail falls back to the leg's own stored premium
    // and labels that leg from its own source fields: real only on a
    // present _real value or a live-quote origin with a midpoint/last
    // source, modeled on a bs_model source, unlabeled when the row does
    // not prove either. The pair-level premium_modeled flag never labels
    // a leg, since it cannot say which leg was modeled.
    function compactPremiumLeg(realValue, fallbackValue, source, origin) {
        const real = finiteAlertNumber(realValue);
        const fallback = finiteAlertNumber(fallbackValue);
        const value = real != null && real >= 0 ? real
            : fallback != null && fallback >= 0 ? fallback : null;
        if (value == null) return { value: null, kind: null };
        if (['bs_model', 'modeled'].includes(source) ||
            ['bs_model', 'modeled'].includes(origin)) {
            return { value, kind: 'modeled' };
        }
        const provenReal = (real != null && real >= 0) ||
            (['moomoo_live', 'moomoo_store'].includes(origin) &&
             ['midpoint', 'lastPrice'].includes(source));
        return { value, kind: provenReal ? 'real' : null };
    }

    function compactEntryPremium(s) {
        return compactPremiumLeg(
            s.entry_premium_real,
            s.contract?.premium ?? s.premium,
            s.entry_premium_source ?? s.entryPremiumSource,
            s.entry_premium_origin ?? s.entryPremiumOrigin);
    }

    function compactExitPremium(s) {
        return compactPremiumLeg(
            s.exit_premium_real,
            s.exit_premium ?? s.exitPremium,
            s.exit_premium_source ?? s.exitPremiumSource,
            s.exit_premium_origin ?? s.exitPremiumOrigin);
    }

    // The open P&L estimate basis stays stricter than the display value:
    // only an observed opening quote may price it, never a modeled or
    // unprovenanced premium the detail now shows with its label.
    function compactOpenPnlEntry(s) {
        const recorded = finiteAlertNumber(s.entry_premium_real);
        if (recorded > 0) return recorded;
        if (s.premium_modeled === true ||
            !['moomoo_live', 'moomoo_store'].includes(s.entry_premium_origin) ||
            !['midpoint', 'lastPrice'].includes(s.entry_premium_source)) return null;
        const premium = finiteAlertNumber(s.contract?.premium);
        return premium > 0 ? premium : null;
    }

    async function readCompactOpenPnl(s, entry) {
        const c = s.contract || {};
        if (signalIsClosed(s) || s.closedAt || !(entry > 0) || !(finiteAlertNumber(c.strike) > 0) ||
            !/^(call|put)$/i.test(c.type || '') || !c.expiration) return null;
        const pricing = await _loadPricing();
        if (!pricing || !(pricing.yearsToExpiry(Date.now(), c.expiration) > 0)) return null;
        // Follow the existing 30-second dashboard refresh, not the
        // older signal carousel's longer cache. The scanner sets cadence.
        const quote = await _storedQuoteFor(s, 25_000);
        const cached = _liveQuoteCache[String(s.id)];
        return pricing.scannerOpenPnl({
            entry, enteredAt: compactEntryDate(s)?.getTime(),
            quote, fetchedAt: cached?.fetchedAt
        });
    }

    // Closed-trade dollars for the recent alerts list. The engine's
    // realized_pnl wins whenever it exists, since it is the settled
    // figure from two real legs. When it is null but both stored
    // premiums are present, the list still shows the arithmetic
    // (December 23rd, 2026: the CRM put read as a bare dash beside
    // closed rows with dollars), marked estimated unless both legs
    // prove real, so a modeled or unprovenanced leg never prints as
    // settled money. With a leg missing there is no honest number,
    // and the row names which premium is absent instead of a dash.
    function compactClosedPnl(s, entryLeg, exitLeg) {
        const realized = finiteAlertNumber(s.realized_pnl);
        if (realized != null) return { dollars: realized, estimated: false, missing: null };
        const entryUsable = entryLeg.value > 0;
        const exitUsable = exitLeg.value != null && exitLeg.value >= 0;
        if (entryUsable && exitUsable) {
            return {
                dollars: Math.round((exitLeg.value - entryLeg.value) * 10000) / 100,
                estimated: !(entryLeg.kind === 'real' && exitLeg.kind === 'real'),
                missing: null
            };
        }
        return {
            dollars: null,
            estimated: false,
            missing: !entryUsable && !exitUsable ? 'premiums' : !exitUsable ? 'exit' : 'entry'
        };
    }

    function compactAlertRow(s) {
        const status = getStatusMeta(s);
        const flags = window.BCSProgressDots?.progressFlags?.(s, status);
        const closed = signalIsClosed(s) || !!s.closedAt;
        const entryLeg = compactEntryPremium(s);
        const exitLeg = closed ? compactExitPremium(s) : { value: null, kind: null };
        const openPnlEntry = closed ? null : compactOpenPnlEntry(s);
        const closedPnl = closed ? compactClosedPnl(s, entryLeg, exitLeg)
            : { dollars: null, estimated: false, missing: null };
        return {
            key: String(s.id ?? [s.stock,s.timestamp,s.contract?.type].join('|')),
            symbol: stockUpper(s.stock),
            direction: s.contract?.type,
            strike: finiteAlertNumber(s.contract?.strike),
            expiration: s.contract?.expiration || null,
            name: s.signalTitle || s.signal_title || s.signal || s.signal_type || '',
            entryAt: compactEntryDate(s)?.toISOString(),
            exitAt: closed ? parseSignalDate(s.closed_at || s.closedAt)?.toISOString() : null,
            entryPremium: entryLeg.value,
            entryPremiumKind: entryLeg.kind,
            exitPremium: exitLeg.value,
            exitPremiumKind: exitLeg.kind,
            closed,
            label: status.label,
            // Planned levels, always. A reached target used to swap in
            // the actual touch price, which quietly moved the target to
            // wherever price went and made the plan look exact.
            levels: [s.play_tp1,s.play_tp2,s.play_tp3].map((value,i)=>{
                const planned = finiteAlertNumber(value);
                return {level:planned > 0 ? planned : null,hit:!!flags?.['tp'+(i+1)+'Done']};
            }),
            // Stop loss: the live trailing stop while open, planned stop
            // otherwise. Display only, never recomputed here.
            stop: (() => {
                const live = closed ? null : finiteAlertNumber(s.active_stop_price);
                const planned = finiteAlertNumber(s.play_stop);
                const level = live > 0 ? live : planned;
                // hit rides the same shared flags as the targets:
                // stopDone means the trade closed on a stop or a
                // failed continuation, never a time close. The
                // detail used to receive no stop outcome at all,
                // so it could not tell a fired stop from a plan.
                return {level: level > 0 ? level : null, hit: !!flags?.stopDone, live: live > 0 && planned > 0 && Math.abs(live - planned) > 0.01};
            })(),
            pnl: closedPnl.dollars,
            pnlEstimated: closedPnl.estimated,
            pnlMissing: closedPnl.missing,
            readOpenPnl: openPnlEntry > 0 ? () => readCompactOpenPnl(s, openPnlEntry) : null
        };
    }

    /* ── Render (applies active filter on top of _allSignals) ── */
    function renderSignals(signals) {
        var container = document.getElementById('latest-signals-list');
        var badge     = document.getElementById('latest-signals-count');
        const compact = document.getElementById('dd-alert-list');
        if (!container && !compact) return;
        const emitCompact = (rows, unavailable=false) => {
            document.dispatchEvent(new CustomEvent('bcs:dashboard-alerts',{
                detail:{unavailable,filtered:!!_tickerFilter,rows:rows.map(compactAlertRow)}
            }));
        };
        if (compact && signals === null) {emitCompact([],true);return;}
        if (compact && _tickerFilter === '__NO_ACCESS__') {emitCompact([]);return;}

        if (signals === null) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><img class="bcs-icon" src="/assets/icons/alert.svg" width="24" height="24" alt="" aria-hidden="true"> Could not reach signals server. Retrying…</p>';
            _renderActivityList([]);
            var footer = document.querySelector('.sig-carousel-footer');
            if (footer) footer.style.display = 'none';
            return;
        }

        /* The entitled set decides before anything renders. Signum gets
         * its six here, not just in the tape, because a lock the feed
         * ignores is decoration. Staff pass no set and see the fleet. */
        if (_tickerFilter === '__NO_ACCESS__') {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><img class="bcs-icon" src="/assets/icons/time.svg" width="24" height="24" alt="" aria-hidden="true"> Choose your Signal Engine in <a href="welcome-setup.html" style="color:var(--primary-gold);text-decoration:underline;">welcome setup</a> to see live signals.</p>';
            _renderActivityList([]);
            var footerNA = document.querySelector('.sig-carousel-footer');
            if (footerNA) footerNA.style.display = 'none';
            if (badge) badge.textContent = '0';
            return;
        }
        if (_tickerFilters) {
            signals = signals.filter(function (s) { return _tickerFilters.includes(stockUpper(s.stock)); });
            if (_activeTicker !== 'ALL') {
                signals = signals.filter(function (s) { return stockUpper(s.stock) === _activeTicker; });
            }
        } else if (_tickerFilter) {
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
        if (compact) {emitCompact(signals);return;}
        signals = signals.slice(0, 9);

        if (badge) badge.textContent = signals.length;

        /* Update quick-stat strips after signals load */
        _updateSignalStats(signals);

        if (signals.length === 0) {
            container.style.height = '';
            container.innerHTML = '<p class="sig-empty"><img class="bcs-icon" src="/assets/icons/broadcast.svg" width="24" height="24" alt="" aria-hidden="true"> No signals match this filter.</p>';
            _renderActivityList([]);
            var footer2 = document.querySelector('.sig-carousel-footer');
            if (footer2) footer2.style.display = 'none';
            return;
        }

        _wireSignalFilters();
        _buildCommandCenter(signals);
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
        window.location.href = '/trade-desk.html';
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
            tp3_at:       row.tp3_at  || null,
            tp1_price:    row.tp1_price != null ? row.tp1_price : null,
            tp2_price:    row.tp2_price != null ? row.tp2_price : null,
            // Planned play levels at signal time (engine PR, bcs_signals
            // play_tp1/play_tp2/play_tp3/play_stop). These are the TARGETS
            // the dots show above each circle, distinct from tp1_price /
            // tp2_price, which are the ACTUAL touch prices once a target
            // hits. Past signals keep NULLs here; the dots show a dash
            // rather than a reconstructed level, never an invented price.
            play_tp1:     row.play_tp1 != null ? row.play_tp1 : null,
            play_tp2:     row.play_tp2 != null ? row.play_tp2 : null,
            play_tp3:     row.play_tp3 != null ? row.play_tp3 : null,
            play_stop:    row.play_stop != null ? row.play_stop : null,
            active_stop_price: row.active_stop_price != null ? row.active_stop_price : null,
            exit_reason:  row.exit_reason || null,
            exit_price:   row.exit_price  != null ? row.exit_price : null,
            closed_at:    row.closed_at   || null,
            // Real P&L (engine PR #131, backend PR #753): realized_pnl is
            // dollars per contract, present only when both premium legs are
            // real. A modeled trade carries null here, never a dollar figure.
            entry_premium_source: row.entry_premium_source || null,
            entry_premium_origin: row.entry_premium_origin || null,
            // Per-leg stored premiums ride along too: the _real pair is
            // null whenever either leg is modeled, and the compact detail
            // falls back to each leg's own premium with its own label.
            exit_premium:         row.exit_premium != null ? row.exit_premium : null,
            exit_premium_source:  row.exit_premium_source || null,
            exit_premium_origin:  row.exit_premium_origin  || null,
            entry_premium_real:   row.entry_premium_real != null ? row.entry_premium_real : null,
            exit_premium_real:    row.exit_premium_real  != null ? row.exit_premium_real  : null,
            realized_pnl:         row.realized_pnl       != null ? row.realized_pnl       : null,
            premium_source:       row.premium_source     || null,
            premium_modeled:      row.premium_modeled    != null ? row.premium_modeled    : null,
            vwap: row.vwap,
            mfi: row.mfi,
            timestamp: ts,
            recordedEntryAt: row.timestamp ?? null,
            contract: {
                type: row.contract_type,
                strike: row.strike,
                premium: row.premium,
                expiration: row.expiration,
                volume: row.volume || 0
            },
            context_json: row.context_json || null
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
            recordedEntryAt: data.timestamp ?? null,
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
                .abortSignal(AbortSignal.timeout(12000))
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
            renderSignals(null);
            return;
        }
        try {
            var q = _supabaseClient
                .from('bcs_signals')
                .select('*')
                .order('timestamp', { ascending: false })
                .limit(_limit);
            // Ask only for engines this member paid for. Row-level
            // security would refuse the rest anyway; the query should
            // not request them in the first place.
            if (_tickerFilters) {
                q = q.in('stock', _tickerFilters);
            } else if (_tickerFilter && _tickerFilter !== '__NO_ACCESS__') {
                q = q.ilike('stock', _tickerFilter);
            }
            var result = await q.abortSignal(AbortSignal.timeout(12000));
            if (result.error) {
                // No backend fallback anymore. The old one read the same
                // table through an unauthenticated route, which is why
                // that route is gone; the 30s poll retries this path.
                console.warn('[BCS] Supabase signals error:', result.error);
                renderSignals(_allSignals.length ? _allSignals : null);
                return;
            }
            _allSignals = (result.data || []).map(function (row) {
                return normalizeSupabaseRow(row, row.id);
            });
            _startRefreshLabel();
            renderSignals(_allSignals);
        } catch (e) {
            console.warn('[BCS] Supabase signals fetch failed:', e);
            renderSignals(_allSignals.length ? _allSignals : null);
        }
    }

    function listenSupabase() {
        pullSupabaseSignals();
        if (_interval) clearInterval(_interval);
        // A hidden tab doesn't need a fresh alert list every 30 seconds,
        // and it definitely doesn't need the list rebuilt under it.
        _interval = setInterval(() => { if (!document.hidden) pullSupabaseSignals(); }, 30000);
        if (!listenSupabase._vis) {
            listenSupabase._vis = true;
            document.addEventListener('visibilitychange', () => { if (!document.hidden) pullSupabaseSignals(); });
        }
    }

    /* ── Public API ── */
    window.BCSSignals = {
        init: function (options) {
            _tickerFilter    = (options && options.tickerFilter) ? options.tickerFilter.toUpperCase() : null;
            _tickerFilters   = (options && Array.isArray(options.tickerFilters) && options.tickerFilters.length)
                ? options.tickerFilters.map(function (t) { return String(t).toUpperCase(); })
                : null;
            _limit           = _tickerFilter && !_tickerFilters ? 30 : 50;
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

            if (_supabaseClient) {
                var startListen = function () { listenSupabase(); };
                if (_channelEnabled && typeof _channelEnabled === 'object') {
                    startListen();
                } else {
                    refreshChannelTogglesFromSupabase().then(startListen).catch(startListen);
                }
            } else {
                renderSignals(null);
            }
        },

        /* Re-filter the cached signals without a new fetch */
        filter: function (opts) {
            if (opts && opts.ticker)    _activeTicker    = opts.ticker.toUpperCase();
            if (opts && opts.direction) _activeDirection = opts.direction.toUpperCase();
            renderSignals(_allSignals);
        },

        /* Re-paint channel detail stats after carousel moves DOM nodes */
        rerenderHero: function () {
            if (typeof window.renderHeroSignals === 'function') {
                window.renderHeroSignals(_allSignals);
            }
        }
    };
})();

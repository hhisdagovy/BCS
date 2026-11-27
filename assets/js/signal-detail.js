/* signal-detail.js
 * Shared signal detail panel used by signal-history.html (inline row expansion)
 * and dashboard.html (panel below the carousel).
 *
 * Single export: window.buildSignalDetailHtml(signal) → string
 *
 * The signal shape is whatever the /api/signals/latest endpoint returns
 * (see _signals_json_from_supabase_rows in backend/main_flask.py).
 */
(function () {
    'use strict';

    var STYLE_INJECTED = false;

    function injectStyle() {
        if (STYLE_INJECTED) return;
        STYLE_INJECTED = true;
        var css = ''
            + '.sig-detail {'
            +   'display:grid; grid-template-columns: 1fr 1fr; gap:1.5rem;'
            +   'padding:1.25rem 1.5rem; background:rgba(255,255,255,0.02);'
            +   'border-top:1px solid rgba(255,255,255,0.06);'
            +   'border-bottom:1px solid rgba(255,255,255,0.06);'
            + '}'
            /* ── Stats grid ── */
            + '.sig-detail-section h4 {'
            +   'margin:0 0 0.7rem 0; font-size:0.75rem; font-weight:700;'
            +   'letter-spacing:0.08em; text-transform:uppercase;'
            +   'color:rgba(255,255,255,0.65);'
            + '}'
            + '.sig-detail-section + .sig-detail-section {'
            +   'border-top:1px solid rgba(255,255,255,0.06); padding-top:1.25rem;'
            + '}'
            + '.sig-detail-grid {'
            +   'display:grid; grid-template-columns:repeat(2,1fr); gap:0.5rem 1rem;'
            + '}'
            + '.sig-detail-grid .label {'
            +   'font-size:0.6rem; color:rgba(255,255,255,0.4);'
            +   'text-transform:uppercase; letter-spacing:0.05em;'
            + '}'
            + '.sig-detail-grid .value {'
            +   'font-size:0.85rem; font-weight:600; color:rgba(255,255,255,0.92);'
            +   'margin-top:0.1rem;'
            + '}'
            + '.sig-detail-grid .value.muted { color:rgba(255,255,255,0.45); font-weight:500; }'

            /* ── Timeline ── */
            + '.sig-timeline {'
            +   'position:relative; padding-left:1.4rem;'
            + '}'
            + '.sig-timeline::before {'
            +   'content:""; position:absolute; left:0.45rem; top:0.4rem; bottom:0.4rem;'
            +   'width:2px; background:rgba(255,255,255,0.08);'
            + '}'
            + '.sig-step {'
            +   'position:relative; padding-bottom:1rem;'
            + '}'
            + '.sig-step:last-child { padding-bottom:0; }'
            + '.sig-step::before {'
            +   'content:""; position:absolute; left:-1.05rem; top:0.18rem;'
            +   'width:0.7rem; height:0.7rem; border-radius:50%;'
            +   'background:#1a1a1a; border:2px solid rgba(255,255,255,0.18);'
            + '}'
            + '.sig-step.done::before {'
            +   'background:#4ade80; border-color:#4ade80;'
            +   'box-shadow:0 0 0 3px rgba(74,222,128,0.18);'
            + '}'
            + '.sig-step.tp1.done::before { background:#f59e0b; border-color:#f59e0b; box-shadow:0 0 0 3px rgba(245,158,11,0.2); }'
            + '.sig-step.tp2.done::before { background:#84cc16; border-color:#84cc16; box-shadow:0 0 0 3px rgba(132,204,22,0.2); }'
            + '.sig-step.closed.done.loss::before { background:#ef4444; border-color:#ef4444; box-shadow:0 0 0 3px rgba(239,68,68,0.2); }'

            + '.sig-step-title {'
            +   'font-size:0.78rem; font-weight:700; color:rgba(255,255,255,0.85);'
            +   'letter-spacing:0.02em;'
            + '}'
            + '.sig-step.pending .sig-step-title { color:rgba(255,255,255,0.3); font-weight:500; }'
            + '.sig-step-meta {'
            +   'display:flex; flex-wrap:wrap; gap:0.4rem 0.85rem; margin-top:0.18rem;'
            +   'font-size:0.66rem; color:rgba(255,255,255,0.55);'
            + '}'
            + '.sig-step-meta .price { color:rgba(255,255,255,0.8); font-weight:600; }'
            + '.sig-step-reason {'
            +   'margin-top:0.2rem; font-size:0.66rem; font-style:italic; color:rgba(255,255,255,0.55);'
            + '}'

            /* ── Tooltips ── */
            + '.sig-tip {'
            +   'position:relative; display:inline-flex; align-items:center;'
            + '}'
            + '.sig-tip-icon {'
            +   'display:inline-flex; align-items:center; justify-content:center;'
            +   'width:13px; height:13px; border-radius:50%;'
            +   'background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.15);'
            +   'color:rgba(255,255,255,0.4); font-size:8px; font-weight:700;'
            +   'cursor:help; margin-left:4px; flex-shrink:0; line-height:1;'
            +   'transition:background 0.15s;'
            + '}'
            + '.sig-tip-icon:hover { background:rgba(201,176,55,0.18); color:#c9b037; border-color:rgba(201,176,55,0.35); }'
            + '.sig-tip-bubble {'
            +   'display:none; position:absolute; bottom:calc(100% + 6px); left:50%;'
            +   'transform:translateX(-50%);'
            +   'width:200px; padding:0.5rem 0.65rem;'
            +   'background:#0d1120; border:1px solid rgba(201,176,55,0.25);'
            +   'border-radius:8px; font-size:0.65rem; line-height:1.45;'
            +   'color:rgba(255,255,255,0.75); z-index:100; pointer-events:none;'
            +   'box-shadow:0 4px 16px rgba(0,0,0,0.5);'
            + '}'
            + '.sig-tip-bubble::after {'
            +   'content:""; position:absolute; top:100%; left:50%; transform:translateX(-50%);'
            +   'border:5px solid transparent; border-top-color:#0d1120;'
            + '}'
            + '.sig-tip.open .sig-tip-bubble { display:block; }'
            + '@media (max-width:720px){'
            +   '.sig-detail{grid-template-columns:1fr;gap:1.25rem;padding:1rem;min-width:0;}'
            +   '.sig-detail-section,.sig-detail-grid>div{min-width:0;}'
            +   '.sig-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:44px;gap:0.5rem 0.9rem;}'
            +   '.sig-detail-grid>div{display:grid;grid-template-rows:16px 1fr;align-items:start;}'
            +   '.sig-detail-grid .value{overflow-wrap:anywhere;}'
            +   '.sig-detail-section+.sig-detail-section{padding-top:1rem;}'
            +   '.sig-timeline{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:0.2rem 0 0;}'
            +   '.sig-timeline::before{left:10%;right:10%;top:0.55rem;bottom:auto;width:auto;height:2px;}'
            +   '.sig-step,.sig-step:last-child{padding:1.45rem 0.15rem 0;text-align:center;min-width:0;}'
            +   '.sig-step::before{left:50%;top:0.18rem;transform:translateX(-50%);}'
            +   '.sig-step-title{font-size:0.62rem;line-height:1.25;}'
            +   '.sig-step-meta,.sig-step-reason{display:none;}'
            +   '.sig-track-wrap{display:none;}'
            + '}'
            /* ── The Play chart (history: illustrated chart, live chart on demand) ── */
            + '.sig-play{margin:0 0 1.25rem;padding:1rem 1.1rem;background:rgba(255,255,255,0.03);'
            +   'border:1px solid rgba(255,255,255,0.08);border-radius:12px;}'
            + '.sig-play-col{min-width:0;}'
            + '.sig-play-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:0.3rem;}'
            + '.sig-play-head h4{margin:0;font-size:0.75rem;font-weight:700;letter-spacing:0.08em;'
            +   'text-transform:uppercase;color:rgba(255,255,255,0.65);}'
            + '.sig-play-dir{font-size:0.68rem;font-weight:800;letter-spacing:0.06em;'
            +   'padding:0.2rem 0.65rem;border-radius:999px;}'
            + '.sig-play-dir.call{color:#4ade80;background:rgba(74,222,128,0.12);border:1px solid rgba(74,222,128,0.35);}'
            + '.sig-play-dir.put{color:#f87171;background:rgba(248,113,113,0.12);border:1px solid rgba(248,113,113,0.35);}'
            + '.sig-play-sub{font-size:0.72rem;color:rgba(255,255,255,0.5);margin-bottom:0.35rem;}'
            + '.sig-play-foot{display:flex;align-items:center;justify-content:space-between;'
            +   'margin-top:0.75rem;}'
            + '.sig-play-link{background:none;border:none;padding:0;font-size:0.72rem;font-weight:600;'
            +   'color:#c9b037;cursor:pointer;text-decoration:underline;text-underline-offset:2px;}'
            + '.sig-play-link:hover{color:#e2c94a;}'
            + '.sig-play-tv{margin-top:0.75rem;}'
            + '.sig-play-tv[hidden]{display:none;}'
            + '.sig-play-outcome{font-size:0.68rem;font-weight:800;letter-spacing:0.08em;'
            +   'padding:0.28rem 0.75rem;border-radius:999px;}'
            + '.sig-play-outcome.win{color:#4ade80;background:rgba(74,222,128,0.12);border:1px solid rgba(74,222,128,0.35);}'
            + '.sig-play-outcome.loss{color:#f87171;background:rgba(248,113,113,0.12);border:1px solid rgba(248,113,113,0.35);}'
            + '.sig-play-outcome.open{color:#fbbf24;background:rgba(251,191,36,0.1);border:1px solid rgba(251,191,36,0.3);}'
            + '.sig-play-chart-toggle{display:inline-flex;align-items:center;gap:0.45rem;margin:0 0 1.25rem;'
            +   'font-size:0.72rem;font-weight:700;letter-spacing:0.03em;color:#c9b037;'
            +   'background:rgba(201,176,55,0.07);border:1px solid rgba(201,176,55,0.3);'
            +   'padding:0.45rem 0.95rem;border-radius:9px;cursor:pointer;'
            +   'transition:background 0.2s,color 0.2s;}'
            + '.sig-play-chart-toggle:hover{background:rgba(201,176,55,0.15);color:#e2c94a;}'
            + '.sig-play-chart-toggle + .sig-play-chart-toggle{margin-left:0.5rem;}'
            + '.sig-play-chart{margin:0 0 1.25rem;}'
            + '.sig-play-chart[hidden]{display:none;}'
            + '.sig-play-chart-empty{padding:1rem;color:rgba(255,255,255,0.5);font-size:0.78rem;}'
            + '@media (max-width:720px){'
            +   '.sig-play{padding:0.85rem;}'
            + '}'
            + '';
        var s = document.createElement('style');
        s.setAttribute('data-source', 'signal-detail.js');
        s.textContent = css;
        document.head.appendChild(s);
    }

    function fmtMoney(v) {
        if (v == null || v === '') return '—';
        var n = parseFloat(v);
        return isNaN(n) ? '—' : '$' + n.toFixed(2);
    }
    function fmtNum(v, decimals) {
        if (v == null || v === '') return '—';
        var n = parseFloat(v);
        return isNaN(n) ? '—' : n.toFixed(decimals == null ? 2 : decimals);
    }
    function fmtInt(v) {
        if (v == null || v === '') return '—';
        var n = parseInt(v, 10);
        return isNaN(n) ? '—' : n.toLocaleString();
    }
    function fmtTs(v) {
        if (!v) return '—';
        var raw = (typeof v === 'string' && v.length === 19) ? v + 'Z' : v;
        var d = (v && v.toDate) ? v.toDate() : new Date(raw);
        if (isNaN(d)) return '—';
        var tz = 'America/New_York';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz })
             + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    }
    function fmtExp(v) {
        if (!v) return '—';
        try {
            var d = new Date(v + 'T12:00:00');
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        } catch (_) { return v; }
    }
    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function pickField(s, snake, camel) {
        if (s[snake] != null) return s[snake];
        if (camel && s[camel] != null) return s[camel];
        return null;
    }

    /* Map common shapes:
     *   API:           { contract: { type, strike, premium, expiration, volume }, price, ... }
     *   history mapDb: { contractType, strike, premium, expiration, price, ... }
     */
    function normalize(s) {
        var contract = s.contract || {};
        return {
            stock:        s.stock || '',
            contractType: contract.type || s.contractType || s.contract_type || '',
            strike:       contract.strike != null ? contract.strike : s.strike,
            premium:      contract.premium != null ? contract.premium : s.premium,
            expiration:   contract.expiration || s.expiration,
            volume:       contract.volume != null ? contract.volume : s.volume,
            price:        s.price,
            vwap:         s.vwap,
            mfi:          s.mfi,
            signalTitle:  pickField(s, 'signal_title', 'signalTitle'),
            timestamp:    s.timestamp,
            status:       s.status || 'Open',
            tp1At:        pickField(s, 'tp1_at', 'tp1At'),
            tp2At:        pickField(s, 'tp2_at', 'tp2At'),
            tp1Price:     pickField(s, 'tp1_price', 'tp1Price'),
            tp2Price:     pickField(s, 'tp2_price', 'tp2Price'),
            exitReason:   pickField(s, 'exit_reason', 'exitReason'),
            exitPrice:    pickField(s, 'exit_price', 'exitPrice'),
            closedAt:     pickField(s, 'closed_at', 'closedAt'),
            playEntry:    pickField(s, 'play_entry', 'playEntry'),
            playTp1:      pickField(s, 'play_tp1', 'playTp1'),
            playTp2:      pickField(s, 'play_tp2', 'playTp2'),
            playTp3:      pickField(s, 'play_tp3', 'playTp3'),
            playStop:     pickField(s, 'play_stop', 'playStop'),
            playLoggedAt: pickField(s, 'play_logged_at', 'playLoggedAt')
        };
    }

    var TIPS = {
        'VWAP':    'Volume-Weighted Average Price — signals near VWAP tend to be higher confidence entries.',
        'MFI':     'Money Flow Index — measures buying vs selling pressure. 0–20 = oversold, 80–100 = overbought.',
        'Strike':  'The price at which your option contract can be exercised.',
        'Premium': 'The cost per share to buy the option contract (multiply by 100 for total cost).',
        'Expiry':  'The date the option contract expires. After this date the contract is worthless.'
    };

    function tipLabel(label) {
        if (!TIPS[label]) return label;
        return '<span class="sig-tip">'
             + label
             + '<span class="sig-tip-icon" data-tip="' + escapeHtml(TIPS[label]) + '">?</span>'
             + '<span class="sig-tip-bubble">' + escapeHtml(TIPS[label]) + '</span>'
             + '</span>';
    }

    var _tooltipWired = false;
    function wireTooltips(container) {
        if (!container) return;
        container.querySelectorAll('.sig-tip-icon').forEach(function (icon) {
            icon.addEventListener('mouseenter', function () {
                icon.closest('.sig-tip').classList.add('open');
            });
            icon.addEventListener('mouseleave', function () {
                icon.closest('.sig-tip').classList.remove('open');
            });
            icon.addEventListener('click', function (e) {
                e.stopPropagation();
                var tip = icon.closest('.sig-tip');
                tip.classList.toggle('open');
            });
        });
        // Close on outside click
        if (!_tooltipWired) {
            _tooltipWired = true;
            document.addEventListener('click', function () {
                document.querySelectorAll('.sig-tip.open').forEach(function (t) { t.classList.remove('open'); });
            });
        }
    }

    function buildStatsGrid(s) {
        var rows = [
            ['Entry Price', fmtMoney(s.price)],
            ['Strike',      fmtMoney(s.strike)],
            ['Premium',     fmtMoney(s.premium)],
            ['Expiry',      fmtExp(s.expiration)],
            ['VWAP',        fmtMoney(s.vwap)],
            ['MFI',         fmtNum(s.mfi, 1)],
            ['Volume',      fmtInt(s.volume)],
            ['Signal Type', s.signalTitle ? escapeHtml(s.signalTitle) : '<span class="muted">—</span>']
        ];
        return '<div class="sig-detail-section">'
            + '<h4>Entry Details</h4>'
            + '<div class="sig-detail-grid">'
            + rows.map(function (r) {
                return '<div><div class="label">' + tipLabel(r[0]) + '</div>'
                     + '<div class="value">' + r[1] + '</div></div>';
            }).join('')
            + '</div></div>';
    }

    function buildTimeline(s) {
        var lossReasons = ['Initial Stop Hit', 'Next-Day Continuation Failed'];
        var isLoss = s.exitReason && lossReasons.indexOf(s.exitReason) !== -1;

        var entryStep = {
            cls:   'entry done',
            title: 'Signal Fired',
            ts:    s.timestamp,
            price: s.price,
            priceLabel: 'Entry'
        };

        var tp1Step = {
            cls:   'tp1 ' + (s.tp1At ? 'done' : 'pending'),
            title: 'TP1 Hit',
            ts:    s.tp1At,
            price: s.tp1Price,
            priceLabel: 'Price'
        };

        var tp2Step = {
            cls:   'tp2 ' + (s.tp2At ? 'done' : 'pending'),
            title: 'TP2 Hit',
            ts:    s.tp2At,
            price: s.tp2Price,
            priceLabel: 'Price'
        };

        var closedStep = {
            cls:    'closed ' + (s.closedAt ? 'done' : 'pending') + (isLoss ? ' loss' : ''),
            title:  s.closedAt
                      ? (isLoss ? 'Stopped Out' : 'Closed')
                      : 'Closed',
            ts:     s.closedAt,
            price:  s.exitPrice,
            priceLabel: 'Exit',
            reason: s.exitReason
        };

        var steps = [entryStep, tp1Step, tp2Step, closedStep];

        return '<div class="sig-detail-section">'
            + '<h4>Lifecycle</h4>'
            + '<div class="sig-timeline">'
            + steps.map(function (st) {
                var meta = '';
                if (st.ts) {
                    meta += '<span>' + fmtTs(st.ts) + '</span>';
                }
                if (st.price != null) {
                    meta += '<span>' + st.priceLabel + ': <span class="price">'
                         + fmtMoney(st.price) + '</span></span>';
                }
                var reasonHtml = (st.reason)
                    ? '<div class="sig-step-reason">Reason: ' + escapeHtml(st.reason) + '</div>'
                    : '';
                return '<div class="sig-step ' + st.cls + '">'
                    + '<div class="sig-step-title">' + st.title + '</div>'
                    + (meta ? '<div class="sig-step-meta">' + meta + '</div>' : '')
                    + reasonHtml
                    + '</div>';
            }).join('')
            + '</div></div>';
    }

    /* ── Play breakdown: the plan (entry) vs what actually happened (TP touches,
     * exit). Used by the signal history page, where rows review past decisions
     * instead of replaying the live chart. Prices are stock levels, matching
     * the engine; the planned TP targets are not stored, so TP rows show the
     * actual touch or "Not hit". */
    function playOutcome(s) {
        var st = String(s.status || '').toLowerCase();
        var resolved = !!s.closedAt || st === 'closed';
        if (!resolved) return { label: 'OPEN', cls: 'open' };
        var reason = String(s.exitReason || '');
        if (['Initial Stop Hit', 'Next-Day Continuation Failed'].indexOf(reason) !== -1) {
            return { label: 'LOSS', cls: 'loss' };
        }
        var tpHit = (s.tp1At && s.tp1Price != null) || (s.tp2At && s.tp2Price != null)
            || st === 'tp1' || st === 'tp2'
            || /tp\s?\d/i.test(reason) || /target/i.test(reason);
        if (tpHit) return { label: 'WIN', cls: 'win' };
        return { label: 'CLOSED', cls: 'open' };
    }

    /* The Play: illustrated session chart with play levels, in the visual
     * language of the prediction view (candles, E/TP/X level lines,
     * expected-range shading, touch markers). Replaces the old text list,
     * which duplicated the lifecycle section. Draws what exists; planned
     * TPs that were never logged are omitted, never invented. */
    function buildPlayChart(s, opts) {
        var isCall = String(s.contractType || '').toLowerCase() === 'call';
        var dirLabel = isCall ? 'CALL' : 'PUT';

        var subParts = [];
        if (s.stock) subParts.push(escapeHtml(String(s.stock)));
        if (s.strike != null && s.strike !== '') subParts.push('Strike ' + fmtMoney(s.strike));
        if (s.expiration) subParts.push('Exp ' + fmtExp(s.expiration));
        if (s.premium != null && s.premium !== '') subParts.push('Premium ' + fmtMoney(s.premium));
        if (s.signalTitle) subParts.push(escapeHtml(s.signalTitle));

        function num(v) { return (v == null || v === '') ? '' : String(v); }
        var demo = !!(opts && opts.demoMode);
        var oc = playOutcome(s);

        return '<div class="sig-play">'
            + '<div class="sig-play-head"><h4>The Play</h4>'
            + '<span class="sig-play-dir ' + (isCall ? 'call' : 'put') + '">' + dirLabel + '</span></div>'
            + (subParts.length ? '<div class="sig-play-sub">' + subParts.join(' \u00b7 ') + '</div>' : '')
            + '<div data-play-chart'
            + ' data-stock="' + escapeHtml(String(s.stock || '')) + '"'
            + ' data-direction="' + escapeHtml(String(s.contractType || '')) + '"'
            + ' data-timestamp="' + escapeHtml(String(s.timestamp || '')) + '"'
            + ' data-play-entry="' + num(s.playEntry != null ? s.playEntry : s.price) + '"'
            + ' data-play-tp1="' + num(s.playTp1) + '"'
            + ' data-play-tp2="' + num(s.playTp2) + '"'
            + ' data-play-tp3="' + num(s.playTp3) + '"'
            + ' data-play-stop="' + num(s.playStop) + '"'
            + (demo ? ' data-demo="1"' : '')
            + '></div>'
            + '<div class="sig-play-foot">'
            + '<button type="button" class="sig-play-link" data-sig-play-chart-toggle'
            + ' data-ticker="' + escapeHtml(String(s.stock || '')) + '" aria-expanded="false">'
            + '<span>View live chart</span></button>'
            + '<span class="sig-play-outcome ' + oc.cls + '">' + oc.label + '</span>'
            + '</div>'
            + '<div class="sig-play-tv" data-sig-play-chart hidden></div>'
            + '</div>';
    }

    function wirePlayChart(container) {
        if (!container || typeof container.querySelectorAll !== 'function') return;
        container.querySelectorAll('[data-play-chart]').forEach(function (el) {
            if (el.dataset.wired === '1') return;
            el.dataset.wired = '1';
            function numAttr(name) {
                var v = el.getAttribute(name);
                if (v == null || v === '') return null;
                var n = parseFloat(v);
                return isNaN(n) ? null : n;
            }
            var mount = window.BCSPlayChart && window.BCSPlayChart.mount;
            if (typeof mount === 'function') {
                mount(el, {
                    stock: el.getAttribute('data-stock'),
                    direction: el.getAttribute('data-direction'),
                    timestamp: el.getAttribute('data-timestamp'),
                    demoMode: el.getAttribute('data-demo') === '1',
                    responsive: !!el.closest('.sig-detail-history'),
                    play: {
                        entry: numAttr('data-play-entry'),
                        tp1: numAttr('data-play-tp1'),
                        tp2: numAttr('data-play-tp2'),
                        tp3: numAttr('data-play-tp3'),
                        stop: numAttr('data-play-stop')
                    }
                });
            } else {
                el.innerHTML = '<div class="sig-play-chart-empty">Chart unavailable.</div>';
            }
        });
    }

    function wirePlayChartToggle(container) {
        if (!container || typeof container.querySelectorAll !== 'function') return;
        container.querySelectorAll('[data-sig-play-chart-toggle]').forEach(function (btn) {
            if (btn.dataset.wired === '1') return;
            btn.dataset.wired = '1';
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                var scope = btn.closest('.sig-play') || btn.parentNode;
                var wrap = scope.querySelector('[data-sig-play-chart]');
                if (!wrap) return;
                var isHidden = wrap.hasAttribute('hidden');
                var label = btn.querySelector('span');
                if (isHidden) {
                    if (!wrap.dataset.loaded) {
                        var html = (typeof window.bcsTVChartHtml === 'function')
                            ? window.bcsTVChartHtml(btn.getAttribute('data-ticker')) : '';
                        wrap.innerHTML = html
                            || '<div class="sig-play-chart-empty">Chart unavailable.</div>';
                        wrap.dataset.loaded = '1';
                    }
                    wrap.removeAttribute('hidden');
                    btn.setAttribute('aria-expanded', 'true');
                    if (label) label.textContent = 'Hide live chart';
                } else {
                    wrap.setAttribute('hidden', '');
                    btn.setAttribute('aria-expanded', 'false');
                    if (label) label.textContent = 'View live chart';
                }
            });
        });
    }

    function buildReplayToggle(s, opts) {
        /* History view only, never in demo mode (demo signals are fabricated). */
        if (!opts || !opts.playBreakdownFirst || opts.demoMode) return '';
        function num(v) { return (v == null || v === '') ? '' : String(v); }
        return '<button type="button" class="sig-play-chart-toggle" data-sig-replay-toggle'
            + ' data-stock="' + escapeHtml(String(s.stock || '')) + '"'
            + ' data-direction="' + escapeHtml(String(s.contractType || '')) + '"'
            + ' data-timestamp="' + escapeHtml(String(s.timestamp || '')) + '"'
            + ' data-play-entry="' + num(s.playEntry) + '"'
            + ' data-play-tp1="' + num(s.playTp1) + '"'
            + ' data-play-tp2="' + num(s.playTp2) + '"'
            + ' data-play-tp3="' + num(s.playTp3) + '"'
            + ' data-play-stop="' + num(s.playStop) + '"'
            + ' aria-expanded="false">'
            + '<i class="fas fa-play"></i><span>Replay the day</span></button>'
            + '<div class="sig-play-chart" data-sig-replay hidden></div>';
    }

    function wireReplayToggle(container) {
        if (!container || typeof container.querySelectorAll !== 'function') return;
        container.querySelectorAll('[data-sig-replay-toggle]').forEach(function (btn) {
            if (btn.dataset.wired === '1') return;
            btn.dataset.wired = '1';
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                var wrap = btn.parentNode.querySelector('[data-sig-replay]');
                if (!wrap) return;
                var isHidden = wrap.hasAttribute('hidden');
                var label = btn.querySelector('span');
                function numAttr(name) {
                    var v = btn.getAttribute(name);
                    if (v == null || v === '') return null;
                    var n = parseFloat(v);
                    return isNaN(n) ? null : n;
                }
                if (isHidden) {
                    if (!wrap.dataset.loaded) {
                        var hasPlay = numAttr('data-play-entry') != null
                            && numAttr('data-play-tp1') != null
                            && numAttr('data-play-stop') != null;
                        if (typeof window.BCSReplay === 'object'
                                && typeof window.BCSReplay.mount === 'function') {
                            window.BCSReplay.mount(wrap, {
                                stock: btn.getAttribute('data-stock'),
                                direction: btn.getAttribute('data-direction'),
                                timestamp: btn.getAttribute('data-timestamp'),
                                play: hasPlay ? {
                                    entry: numAttr('data-play-entry'),
                                    tp1:   numAttr('data-play-tp1'),
                                    tp2:   numAttr('data-play-tp2'),
                                    tp3:   numAttr('data-play-tp3'),
                                    stop:  numAttr('data-play-stop')
                                } : null
                            });
                        } else {
                            wrap.innerHTML = '<div class="sig-play-chart-empty">'
                                + 'Replay unavailable.</div>';
                        }
                        wrap.dataset.loaded = '1';
                    }
                    wrap.removeAttribute('hidden');
                    btn.setAttribute('aria-expanded', 'true');
                    if (label) label.textContent = 'Hide replay';
                } else {
                    wrap.setAttribute('hidden', '');
                    btn.setAttribute('aria-expanded', 'false');
                    if (label) label.textContent = 'Replay the day';
                }
            });
        });
    }

    function buildTrackButton(s, rawSignal) {
        var params = new URLSearchParams();
        if (rawSignal && rawSignal.id) params.set('from_signal', rawSignal.id);
        if (s.stock)        params.set('ticker',    s.stock.toUpperCase());
        if (s.contractType) params.set('direction', s.contractType.charAt(0).toUpperCase() + s.contractType.slice(1).toLowerCase());
        if (s.premium != null) params.set('entry',  s.premium);
        if (s.strike  != null) params.set('strike', s.strike);
        if (s.expiration)      params.set('expiry', s.expiration);
        var href = 'trade-planner?' + params.toString();
        return '<div class="sig-track-wrap" style="padding:0.85rem 1.5rem 1rem;border-top:1px solid rgba(255,255,255,0.05);">'
             + '<a href="' + escapeHtml(href) + '" class="sig-track-btn">'
             + '<img class="bcs-icon" src="/assets/icons/crosshairs.svg" width="24" height="24" alt="" aria-hidden="true"> Track this signal →'
             + '</a></div>';
    }

    window.buildSignalDetailHtml = function (rawSignal, containerEl, opts) {
        injectStyle();
        if (containerEl) requestAnimationFrame(function () {
            wireTooltips(containerEl);
            wirePlayChart(containerEl);
            wirePlayChartToggle(containerEl);
            wireReplayToggle(containerEl);
        });
        // Inject track-button style once
        if (!document.querySelector('style[data-source="sig-track-btn"]')) {
            var btnStyle = document.createElement('style');
            btnStyle.setAttribute('data-source', 'sig-track-btn');
            btnStyle.textContent = '.sig-track-btn{'
                + 'display:inline-flex;align-items:center;gap:0.45rem;'
                + 'font-size:0.72rem;font-weight:700;letter-spacing:0.04em;'
                + 'color:#c9b037;text-decoration:none;'
                + 'border:1px solid rgba(201,176,55,0.3);'
                + 'background:rgba(201,176,55,0.07);'
                + 'padding:0.38rem 0.9rem;border-radius:8px;'
                + 'transition:background 0.2s,color 0.2s;}'
                + '.sig-track-btn:hover{background:rgba(201,176,55,0.15);color:#e2c94a;}';
            document.head.appendChild(btnStyle);
        }
        var s = normalize(rawSignal || {});
        var playFirst = !!(opts && opts.playBreakdownFirst);
        var tvChart = (typeof window.bcsTVChartHtml === 'function')
            ? window.bcsTVChartHtml(s.stock) : '';
        /* History view: illustrated play chart first, live chart lazy behind a
         * small link. Everything lives in one column wrapper so the 2-col
         * grid never stretches an empty cell. Everywhere else: chart first. */
        var topBlock = playFirst
            ? '<div class="sig-play-col">' + buildPlayChart(s, opts) + buildReplayToggle(s, opts) + '</div>'
            : tvChart;
        var details = buildStatsGrid(s) + buildTimeline(s);
        return '<div class="sig-detail' + (playFirst ? ' sig-detail-history' : '') + '">'
             + topBlock
             + (playFirst ? '<div class="sig-detail-info">' + details + '</div>' : details)
             + '</div>'
             + buildTrackButton(s, rawSignal);
    };
})();

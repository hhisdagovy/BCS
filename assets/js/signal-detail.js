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
            + '@media (max-width:720px){ .sig-detail{ grid-template-columns:1fr; gap:1.25rem;} }'

            /* ── Stats grid ── */
            + '.sig-detail-section h4 {'
            +   'margin:0 0 0.7rem 0; font-size:0.65rem; font-weight:700;'
            +   'letter-spacing:0.1em; text-transform:uppercase;'
            +   'color:rgba(255,255,255,0.45);'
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
        var d = (v && v.toDate) ? v.toDate() : new Date(v);
        if (isNaN(d)) return '—';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
             + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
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
            closedAt:     pickField(s, 'closed_at', 'closedAt')
        };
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
            ['Type',        s.signalTitle ? escapeHtml(s.signalTitle) : '<span class="muted">—</span>']
        ];
        return '<div class="sig-detail-section">'
            + '<h4>Signal Stats</h4>'
            + '<div class="sig-detail-grid">'
            + rows.map(function (r) {
                return '<div><div class="label">' + r[0] + '</div>'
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

    window.buildSignalDetailHtml = function (rawSignal) {
        injectStyle();
        var s = normalize(rawSignal || {});
        return '<div class="sig-detail">'
             + buildStatsGrid(s)
             + buildTimeline(s)
             + '</div>';
    };
})();

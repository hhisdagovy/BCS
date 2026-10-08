/* signal-play-chart.js
 *
 * THE PLAY chart for the signal detail/history view.
 *
 * window.BCSPlayChart.mount(containerEl, opts) renders an SVG:
 * 1-minute candlesticks for the signal's trading day, the planned play
 * levels as labeled horizontal lines (E entry dashed white, TP1/TP2 green,
 * X stop red dashed), expected-range shading between entry and the outer
 * target, a marker where the signal fired, and dots where price actually
 * tagged a target or cracked the stop. Handles call and put direction.
 * Works for OPEN signals (bars run through now) and closed ones.
 *
 * opts: { stock, direction: 'call'|'put', timestamp (ISO),
 *         play: { entry, tp1, tp2, stop } | null, demoMode }
 *
 * Real data only. Draws what exists; when a signal has no planned TPs the
 * chart shows price action plus the entry line, never invented levels.
 */
(function () {
    'use strict';

    var FLASK_BASE = 'https://api.bluechipsignals.online';
    var STYLE_DONE = false;

    function injectStyle() {
        if (STYLE_DONE) return;
        STYLE_DONE = true;
        var css = ''
            + '.sig-playc{margin:0.35rem 0 0;}'
            + '.sig-playc-status{font-size:0.72rem;color:rgba(255,255,255,0.45);padding:0.8rem 0;}'
            + '.sig-playc-note{font-size:0.66rem;color:rgba(255,255,255,0.38);margin-top:0.45rem;}'
            + '.sig-playc svg{width:100%;height:auto;display:block;}'
            + '.sig-playc-levels{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0.6rem;margin-top:0.6rem;}'
            + '.sig-playc-level{display:flex;flex-direction:column;gap:0.2rem;font-size:0.6rem;color:rgba(255,255,255,0.45);}'
            + '.sig-playc-level strong{font-size:0.7rem;font-weight:600;color:#4ade80;font-variant-numeric:tabular-nums;}'
            + '.sig-playc-level-stop strong{color:#ff6b6b;}'
            + '.sig-playc-level.is-missing strong{color:rgba(255,255,255,0.45);}'
            + '@media(max-width:480px){.sig-playc-levels{grid-template-columns:repeat(2,minmax(0,1fr));}}'
            + '';
        var s = document.createElement('style');
        s.setAttribute('data-source', 'signal-play-chart.js');
        s.textContent = css;
        document.head.appendChild(s);
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function etDateStr(iso) {
        var d = new Date(iso);
        if (isNaN(d)) return null;
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
        }).format(d);
    }

    function fmtTimeET(tsMs) {
        return new Date(tsMs).toLocaleTimeString('en-US', {
            hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York'
        });
    }

    function fmtMoney(v) {
        if (v == null) return '';
        var n = parseFloat(v);
        return isNaN(n) ? '' : '$' + n.toFixed(2);
    }

    /* First touch of each planned level, in bar order. Guards null levels. */
    function detectEvents(bars, play, isCall, signalTsMs) {
        var evs = [];
        var hitTp1 = false, hitTp2 = false, hitStop = false;
        for (var i = 0; i < bars.length; i++) {
            var b = bars[i], h = b[2], l = b[3];
            if (isCall) {
                if (play.tp1 != null && !hitTp1 && h >= play.tp1) {
                    hitTp1 = true;
                    evs.push({ index: i, kind: 'tp1', price: play.tp1 });
                }
                if (play.tp2 != null && !hitTp2 && h >= play.tp2) {
                    hitTp2 = true;
                    evs.push({ index: i, kind: 'tp2', price: play.tp2 });
                }
                if (play.stop != null && !hitStop && l <= play.stop) {
                    hitStop = true;
                    evs.push({ index: i, kind: 'stop', price: play.stop });
                }
            } else {
                if (play.tp1 != null && !hitTp1 && l <= play.tp1) {
                    hitTp1 = true;
                    evs.push({ index: i, kind: 'tp1', price: play.tp1 });
                }
                if (play.tp2 != null && !hitTp2 && l <= play.tp2) {
                    hitTp2 = true;
                    evs.push({ index: i, kind: 'tp2', price: play.tp2 });
                }
                if (play.stop != null && !hitStop && h >= play.stop) {
                    hitStop = true;
                    evs.push({ index: i, kind: 'stop', price: play.stop });
                }
            }
        }
        return evs;
    }

    function buildSVG(bars, o) {
        var W = o.chartWidth || 360, H = o.chartHeight || 205, PL = 46, PR = 78, PT = 12, PB = 22;
        var iw = W - PL - PR, ih = H - PT - PB;
        var lo = Infinity, hi = -Infinity;
        bars.forEach(function (b) {
            if (b[3] < lo) lo = b[3];
            if (b[2] > hi) hi = b[2];
        });
        [o.entry, o.tp1, o.tp2, o.tp3, o.stop].forEach(function (v) {
            if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
        });
        if (!(hi > lo)) hi = lo + 1;
        var pad = (hi - lo) * 0.08;
        lo -= pad; hi += pad;

        var t0 = bars[0][0], t1 = bars[bars.length - 1][0];
        var span = Math.max(1, t1 - t0);
        function X(t) { return PL + iw * (t - t0) / span; }
        function Y(p) { return PT + ih * (1 - (p - lo) / (hi - lo)); }
        function pf(p) { return p >= 100 ? String(Math.round(p)) : p.toFixed(2); }

        var xR = W - PR;
        var xSig = o.signalTsMs ? Math.min(Math.max(X(o.signalTsMs), PL), xR) : PL;

        var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Price chart with play levels">';

        /* price gridlines */
        var g;
        for (g = 0; g <= 3; g++) {
            var p = lo + (hi - lo) * g / 3;
            var gy = Y(p).toFixed(1);
            s += '<line x1="' + PL + '" y1="' + gy + '" x2="' + xR + '" y2="' + gy
                + '" stroke="rgba(255,255,255,0.07)"/>'
                + '<text x="' + (PL - 4) + '" y="' + (+gy + 3) + '" fill="#5c5a6e"'
                + ' font-size="8" text-anchor="end">' + pf(p) + '</text>';
        }

        /* candles */
        var cw = Math.max(2, Math.min(10, iw / bars.length * 0.6));
        bars.forEach(function (b) {
            var col = b[4] >= b[1] ? '#3ddc84' : '#ff5c7a';
            var x = X(b[0]).toFixed(1);
            s += '<line x1="' + x + '" y1="' + Y(b[2]).toFixed(1) + '" x2="' + x
                + '" y2="' + Y(b[3]).toFixed(1) + '" stroke="' + col + '" stroke-width="1"/>';
            var top = Math.min(Y(b[1]), Y(b[4]));
            var hh = Math.max(1.5, Math.abs(Y(b[4]) - Y(b[1])));
            s += '<rect x="' + (X(b[0]) - cw / 2).toFixed(1) + '" y="' + top.toFixed(1)
                + '" width="' + cw.toFixed(1) + '" height="' + hh.toFixed(1)
                + '" fill="' + col + '"/>';
        });

        /* expected-range wedge: entry fanning to outer target and stop */
        var outer = o.tp3 != null ? o.tp3 : (o.tp2 != null ? o.tp2 : o.tp1);
        if (o.entry != null && outer != null) {
            var yE = Y(o.entry), yO = Y(outer);
            var fill = o.isCall ? 'rgba(61,220,132,0.10)' : 'rgba(255,92,122,0.10)';
            var pts;
            if (o.stop != null) {
                var yS = Y(o.stop);
                pts = xSig.toFixed(1) + ',' + yE.toFixed(1) + ' '
                    + xR.toFixed(1) + ',' + yO.toFixed(1) + ' '
                    + xR.toFixed(1) + ',' + yS.toFixed(1);
            } else {
                pts = xSig.toFixed(1) + ',' + yE.toFixed(1) + ' '
                    + xR.toFixed(1) + ',' + yE.toFixed(1) + ' '
                    + xR.toFixed(1) + ',' + yO.toFixed(1);
            }
            s += '<polygon points="' + pts + '" fill="' + fill + '"/>';
            var midY = (yO + yE) / 2;
            s += '<text x="' + (xR - 4).toFixed(1) + '" y="' + midY.toFixed(1)
                + '" fill="#8f8ba3" font-size="7" text-anchor="end">EXPECTED RANGE</text>';
        }

        /* level lines */
        function lvl(v, col, dash, lbl) {
            if (v == null) return '';
            var y = Y(v).toFixed(1);
            return '<line x1="' + PL + '" y1="' + y + '" x2="' + xR + '" y2="' + y
                + '" stroke="' + col + '" stroke-width="1.2"'
                + (dash ? ' stroke-dasharray="4,3"' : '') + '/>'
                + '<text x="' + (xR + 4) + '" y="' + (+y + 3) + '" fill="' + col
                + '" font-size="8">' + lbl + ' ' + Number(v).toFixed(2) + '</text>';
        }
        s += lvl(o.entry, '#e8e6f0', true, 'E');
        s += lvl(o.tp1, '#4ade80', false, 'TP1');
        s += lvl(o.tp2, '#22c55e', false, 'TP2');
        s += lvl(o.tp3, '#86efac', false, 'TP3');
        s += lvl(o.stop, '#ff5c7a', true, 'SL');

        /* signal-time marker */
        if (o.signalTsMs) {
            s += '<line x1="' + xSig.toFixed(1) + '" y1="' + PT + '" x2="' + xSig.toFixed(1)
                + '" y2="' + (H - PB) + '" stroke="#c9b037" stroke-width="1" stroke-dasharray="3,3" opacity="0.7"/>';
        }

        /* touch markers on the level lines */
        o.events.forEach(function (ev) {
            var x = X(bars[ev.index][0]);
            var col = ev.kind === 'stop' ? '#ff5c7a' : '#3ddc84';
            s += '<circle cx="' + x.toFixed(1) + '" cy="' + Y(ev.price).toFixed(1)
                + '" r="3.2" fill="' + col + '" stroke="rgba(0,0,0,0.6)" stroke-width="1"/>';
        });

        /* time axis */
        s += '<text x="' + PL + '" y="' + (H - 6) + '" fill="#5c5a6e" font-size="8">'
            + esc(fmtTimeET(t0)) + '</text>'
            + '<text x="' + xR + '" y="' + (H - 6) + '" fill="#5c5a6e" font-size="8" text-anchor="end">'
            + esc(fmtTimeET(t1)) + '</text>';

        return s + '</svg>';
    }

    function mount(containerEl, opts) {
        injectStyle();
        opts = opts || {};
        var stock = String(opts.stock || '').toUpperCase();
        var isCall = String(opts.direction || '').toLowerCase() === 'call';
        var play = opts.play || null;
        var entry = play && play.entry != null ? play.entry : null;
        var dateStr = opts.timestamp ? etDateStr(opts.timestamp) : null;
        var signalTsMs = opts.timestamp ? new Date(opts.timestamp).getTime() : 0;
        if (!signalTsMs) signalTsMs = 0;

        containerEl.innerHTML = '<div class="sig-playc">'
            + '<div class="sig-playc-status" data-playc-status>Loading price data…</div>'
            + '<div data-playc-body hidden></div>'
            + '</div>';

        var statusEl = containerEl.querySelector('[data-playc-status]');
        var bodyEl = containerEl.querySelector('[data-playc-body]');

        function fail(msg) { statusEl.textContent = msg; }

        if (opts.demoMode) { fail('Chart unavailable in preview.'); return; }
        if (!stock || !dateStr) { fail('Price data unavailable for this signal.'); return; }
        if (entry == null) { fail('No entry price for this signal.'); return; }

        var url = FLASK_BASE + '/api/replay/bars?symbol=' + encodeURIComponent(stock)
            + '&date=' + encodeURIComponent(dateStr);
        fetch(url, { cache: 'no-store' }).then(function (res) {
            return res.json().then(function (data) {
                return { ok: res.ok, status: res.status, data: data };
            });
        }).then(function (r) {
            if (!r.ok) {
                var msg = (r.data && r.data.error) || 'Price data unavailable.';
                fail(r.status === 404 ? 'No 1-minute price data for this date.' : msg);
                return;
            }
            var bars = (r.data && r.data.bars) || [];
            if (!bars.length) {
                fail('No 1-minute price data for this date (market holiday or data gap).');
                return;
            }
            var tp1 = play.tp1 != null ? play.tp1 : null;
            var tp2 = play.tp2 != null ? play.tp2 : null;
            var tp3 = play.tp3 != null ? play.tp3 : null;
            var stop = play.stop != null ? play.stop : null;
            var events = detectEvents(bars, { tp1: tp1, tp2: tp2, stop: stop }, isCall, signalTsMs);
            statusEl.hidden = true;
            bodyEl.hidden = false;
            function renderChart() {
                var width = Math.max(280, containerEl.clientWidth);
                var height = Math.min(280, Math.max(210, width * 0.34));
                var svg = buildSVG(bars, {
                    entry: entry, tp1: tp1, tp2: tp2, tp3: tp3, stop: stop,
                    isCall: isCall, signalTsMs: signalTsMs, events: events,
                    chartWidth: opts.responsive ? width / 1.35 : null,
                    chartHeight: opts.responsive ? height / 1.35 : null
                });
                var levels = [['TP1', tp1], ['TP2', tp2], ['TP3', tp3], ['SL', stop]];
                var note = '<div class="sig-playc-levels" aria-label="Planned price levels">';
                levels.forEach(function (level) {
                    note += '<div class="sig-playc-level' + (level[0] === 'SL' ? ' sig-playc-level-stop' : '') + (level[1] == null ? ' is-missing' : '') + '">'
                        + '<span>' + level[0] + '</span><strong>'
                        + (level[1] != null ? esc(fmtMoney(level[1])) : 'Not logged') + '</strong></div>';
                });
                note += '</div>';
                bodyEl.innerHTML = svg + note;
            }
            renderChart();
            if (opts.responsive && typeof ResizeObserver === 'function') {
                var previousWidth = containerEl.clientWidth;
                var observer = new ResizeObserver(function () {
                    if (!containerEl.isConnected) { observer.disconnect(); return; }
                    var width = containerEl.clientWidth;
                    if (Math.abs(width - previousWidth) < 1) return;
                    previousWidth = width;
                    renderChart();
                });
                observer.observe(containerEl);
            }
        }).catch(function () {
            fail('Price data is temporarily unavailable. Try again later.');
        });
    }

    window.BCSPlayChart = { mount: mount };
})();

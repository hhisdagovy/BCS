/* signal-play-chart.js
 *
 * THE PLAY chart for the signal detail/history view.
 *
 * window.BCSPlayChart.mount(containerEl, opts) renders an SVG:
 * 1-minute candlesticks spanning the full trade, entry through close,
 * across days when the trade runs multiple days (same-day trades are
 * unchanged, one date only). Sessions are joined into one continuous
 * run: bars sit in index order with a small fixed gap between days,
 * so the overnight dead time does not open a hole in the middle of
 * the chart. A timeframe picker (1m, 5m, 15m, 1h) folds the same
 * 1-minute bars into wider candles, no extra fetch; the chart opens
 * on 15m because 1m reads crammed on a multi-day trade. The planned
 * play levels as labeled horizontal lines (E entry dashed white,
 * TP1/TP2 green, X stop red dashed), expected-range shading between
 * entry and the outer target, a marker where the signal fired, and
 * dots where price actually tagged a target or cracked the stop.
 * Handles call and put direction. Works for OPEN signals (bars run
 * through today) and closed ones.
 *
 * opts: { stock, direction: 'call'|'put', timestamp (ISO),
 *         closedTimestamp (ISO, optional), play: { entry, tp1, tp2, stop } | null, demoMode }
 *
 * Real data only. Draws what exists; when a signal has no planned TPs the
 * chart shows price action plus the entry line, never invented levels.
 */
(function () {
    'use strict';

    var FLASK_BASE = 'https://api.bluechipsignals.online';
    var STYLE_DONE = false;
    var TIMEFRAMES = [1, 5, 15, 60];

    function tfLabel(m) { return m >= 60 ? '1h' : m + 'm'; }

    function injectStyle() {
        if (STYLE_DONE) return;
        STYLE_DONE = true;
        var css = ''
            + '.sig-playc{position:relative;margin:0.35rem 0 0;}'
            + '.sig-playc-status{position:absolute;z-index:1;top:50%;left:50%;transform:translate(-50%,-50%);'
            + 'width:max-content;max-width:calc(100% - 1rem);box-sizing:border-box;padding:0.35rem 0.6rem;'
            + 'border-radius:5px;background:#050810;color:#c9b037;font-size:0.72rem;text-align:center;white-space:normal;}'
            + '.sig-playc-status[hidden],.sig-playc [hidden]{display:none;}'
            + '.sig-playc-failed .bcs-skeleton{visibility:hidden;animation:none;}'
            + '.sig-playc-tf.sig-playc-preview-controls button{background:rgba(201,176,55,0.12);color:transparent;'
            + 'border-color:transparent;pointer-events:none;}'
            + '.sig-playc-silhouette{background:transparent;fill:rgba(201,176,55,0.12);stroke:none;}'
            + '.sig-playc-note{font-size:0.66rem;color:rgba(255,255,255,0.38);margin-top:0.45rem;}'
            + '.sig-playc svg{width:100%;height:auto;display:block;}'
            + '.sig-playc-tf{display:flex;gap:0.3rem;justify-content:flex-end;margin-bottom:0.3rem;}'
            + '.sig-playc-tf button{background:transparent;border:1px solid rgba(255,255,255,0.18);'
            + 'color:rgba(255,255,255,0.55);font-size:0.66rem;font-weight:600;padding:0.15rem 0.5rem;'
            + 'border-radius:999px;cursor:pointer;}'
            + '.sig-playc-tf button.on{border-color:#c9b037;color:#c9b037;}'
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

    /* "Dec 1, 9:30 AM" in ET, for the time axis on a multi-day chart. */
    function fmtDateTimeET(tsMs) {
        return new Date(tsMs).toLocaleString('en-US', {
            timeZone: 'America/New_York',
            month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
        });
    }

    /* "Dec 1" in ET, for the day-boundary label on a multi-day chart. */
    function fmtDateET(tsMs) {
        return new Date(tsMs).toLocaleString('en-US', {
            timeZone: 'America/New_York', month: 'short', day: 'numeric'
        });
    }

    /* ET calendar dates from start through end, inclusive, capped at 14
     * so a long-running trade cannot fan out into dozens of fetches. */
    function etDatesBetween(startStr, endStr) {
        var out = [startStr];
        if (!startStr || !endStr || startStr === endStr) return out;
        var d = new Date(startStr + 'T12:00:00Z');
        for (var i = 0; i < 13; i++) {
            d = new Date(d.getTime() + 24 * 60 * 60 * 1000);
            var s = d.toISOString().slice(0, 10);
            out.push(s);
            if (s === endStr) break;
        }
        return out;
    }


    /* Fold 1-minute bars into N-minute candles: open from the first
     * bar in the bucket, high the max high, low the min low, close
     * from the last bar. Buckets are consecutive bars within one ET
     * day, never across days, so a session always starts a fresh
     * bucket. minutes <= 1 returns the bars unchanged. */
    function aggregateBars(bars, minutes) {
        if (minutes <= 1) return bars.slice();
        var out = [];
        var cur = null;
        var curDate = null;
        var count = 0;
        for (var i = 0; i < bars.length; i++) {
            var b = bars[i];
            var d = etDateStr(b[0]);
            if (cur == null || d !== curDate || count >= minutes) {
                cur = [b[0], b[1], b[2], b[3], b[4]];
                out.push(cur);
                curDate = d;
                count = 1;
            } else {
                if (b[2] > cur[2]) cur[2] = b[2];
                if (b[3] < cur[3]) cur[3] = b[3];
                cur[4] = b[4];
                count++;
            }
        }
        return out;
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
        var W = o.chartWidth || 360, H = o.chartHeight || 205, PL = 30, PR = 8, PT = 12, PB = 22;
        var iw = W - PL - PR, ih = H - PT - PB;
        var lo = Infinity, hi = -Infinity;
        bars.forEach(function (b) {
            if (b[3] < lo) lo = b[3];
            if (b[2] > hi) hi = b[2];
        });
        [o.entry, o.tp1, o.tp2, o.tp3, o.stop, o.activeStop].forEach(function (v) {
            if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
        });
        if (!(hi > lo)) hi = lo + 1;
        var pad = (hi - lo) * 0.08;
        lo -= pad; hi += pad;

        var t0 = bars[0][0], t1 = bars[bars.length - 1][0];
        /* Sessions are joined, not time-spaced: on a time-proportional
         * axis the overnight dead time (17+ hours with no bars) eats
         * most of the width and the chart reads as two islands with a
         * hole between them. Bars sit in index order with a small fixed
         * gap between days, so the chart reads as one continuous run
         * and the day change is marked by the dashed line, not by
         * empty space. A single-day trade has one session, so its
         * layout is byte-identical to before. */
        var GAP_PX = 12;
        var sessionCount = 1;
        for (var si = 1; si < bars.length; si++) {
            if (etDateStr(bars[si][0]) !== etDateStr(bars[si - 1][0])) sessionCount++;
        }
        var barW = (iw - GAP_PX * (sessionCount - 1)) / bars.length;
        var xs = [];
        var gapBefore = 0;
        for (var xi = 0; xi < bars.length; xi++) {
            if (xi > 0 && etDateStr(bars[xi][0]) !== etDateStr(bars[xi - 1][0])) gapBefore++;
            xs.push(PL + (xi * barW) + (gapBefore * GAP_PX) + barW / 2);
        }
        /* Bar timestamps map to their precomputed center. The signal
         * time is not a bar timestamp, so it maps to the first bar at
         * or after it. */
        function X(t) {
            if (t <= bars[0][0]) return xs[0];
            if (t >= bars[bars.length - 1][0]) return xs[bars.length - 1];
            var lo = 0, hi = bars.length - 1;
            while (lo < hi) {
                var mid = (lo + hi) >> 1;
                if (bars[mid][0] < t) lo = mid + 1; else hi = mid;
            }
            return xs[lo];
        }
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
        var cw = Math.max(2, Math.min(10, barW * 0.6));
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
                + '<text x="' + (xR - 4) + '" y="' + (+y + 3) + '" fill="' + col
                + '" font-size="8" text-anchor="end" paint-order="stroke" stroke="rgba(8,8,18,0.85)" stroke-width="3">' + lbl + ' ' + Number(v).toFixed(2) + '</text>';
        }
        s += lvl(o.entry, '#e8e6f0', true, 'E');
        s += lvl(o.tp1, '#4ade80', false, 'TP1');
        s += lvl(o.tp2, '#22c55e', false, 'TP2');
        s += lvl(o.tp3, '#86efac', false, 'TP3');
        s += lvl(o.stop, '#ff5c7a', true, 'SL');
        /* Live trailing stop, open positions only: the engine's current
         * stop, drawn solid next to the planned SL (dashed) so the two
         * read apart. Skipped when it matches the planned stop (before
         * TP1 the live stop IS the planned stop) so the labels never
         * collide on the same line. Display only, never used for event
         * detection. */
        if (o.activeStop != null && (o.stop == null || Math.abs(o.activeStop - o.stop) > 0.01)) {
            s += lvl(o.activeStop, '#ff5c7a', false, 'Live stop');
        }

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

        /* time axis: dates ride along when the trade spans days, and a
         * dashed line marks each new trading day in the middle of the
         * fixed gap between sessions, so the day change reads as a
         * seam in one continuous chart, not a data hole. */
        var multiDay = etDateStr(t0) !== etDateStr(t1);
        var fmtAxis = multiDay ? fmtDateTimeET : fmtTimeET;
        if (multiDay) {
            var prevDate = etDateStr(bars[0][0]);
            for (var bi = 1; bi < bars.length; bi++) {
                var bd = etDateStr(bars[bi][0]);
                if (bd !== prevDate) {
                    prevDate = bd;
                    var bx = ((xs[bi - 1] + xs[bi]) / 2).toFixed(1);
                    s += '<line x1="' + bx + '" y1="' + PT + '" x2="' + bx
                        + '" y2="' + (H - PB) + '" stroke="rgba(255,255,255,0.18)"'
                        + ' stroke-width="1" stroke-dasharray="3,3"/>'
                        + '<text x="' + (+bx + 3) + '" y="' + (PT + 8) + '" fill="#8f8ba3"'
                        + ' font-size="7">' + esc(fmtDateET(bars[bi][0])) + '</text>';
                }
            }
        }
        s += '<text x="' + PL + '" y="' + (H - 6) + '" fill="#5c5a6e" font-size="8">'
            + esc(fmtAxis(t0)) + '</text>'
            + '<text x="' + xR + '" y="' + (H - 6) + '" fill="#5c5a6e" font-size="8" text-anchor="end">'
            + esc(fmtAxis(t1)) + '</text>';

        return s + '</svg>';
    }

    // Use the exact same viewBox as the finished chart. These marks are
    // decorative skeletons, not a price series or an implied direction.
    function chartSize(container, responsive) {
        if (!responsive) return { width: 360, height: 205 };
        var width = Math.max(280, container.clientWidth);
        return { width: width / 1.35, height: Math.min(280, Math.max(210, width * 0.34)) / 1.35 };
    }

    function buildLoadingChart(size) {
        var W = size.width, H = size.height, right = W - 8;
        var ctrl = '<div class="sig-playc-tf sig-playc-preview-controls">'
            + TIMEFRAMES.map(function (m) {
                return '<button class="bcs-skeleton" type="button" disabled>' + tfLabel(m) + '</button>';
            }).join('') + '</div>';
        var svg = '<svg class="sig-playc-silhouette bcs-skeleton" viewBox="0 0 ' + W + ' ' + H + '">';
        for (var i = 0; i < 4; i++) {
            var y = 12 + (H - 34) * i / 3;
            svg += '<line x1="30" x2="' + right + '" y1="' + y + '" y2="' + y
                + '" stroke="rgba(255,255,255,0.07)"/>'
                + '<rect x="7" y="' + (y - 2) + '" width="17" height="4" rx="2"/>';
        }
        var candle = (right - 30) / 15;
        for (var j = 0; j < 15; j++) {
            var mark = H * (0.15 + (j % 3) * 0.07);
            svg += '<rect x="' + (30 + (j + 0.25) * candle) + '" y="' + ((H - mark) / 2 - 5)
                + '" width="' + Math.min(7, candle * 0.5) + '" height="' + mark + '" rx="2"/>';
        }
        svg += '<rect x="30" y="' + (H - 10) + '" width="32" height="4" rx="2"/>'
            + '<rect x="' + (right - 32) + '" y="' + (H - 10) + '" width="32" height="4" rx="2"/>';
        return ctrl + svg + '</svg>';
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
        /* End of the trade: the close date for a closed signal, today
         * for an open one. The chart spans entry through close, across
         * days when the trade runs multiple days. */
        var endStr = opts.closedTimestamp ? etDateStr(opts.closedTimestamp) : null;
        if (!endStr) endStr = etDateStr(new Date().toISOString());
        var dates = etDatesBetween(dateStr, endStr);

        containerEl.innerHTML = '<div class="sig-playc">'
            + '<div class="sig-playc-status bcs-load-status" data-playc-status role="status">Loading replay bars…</div>'
            + '<div data-playc-loading aria-hidden="true">' + buildLoadingChart(chartSize(containerEl, opts.responsive)) + '</div>'
            + '<div data-playc-body aria-busy="true" hidden></div>'
            + '</div>';

        var statusEl = containerEl.querySelector('[data-playc-status]');
        var bodyEl = containerEl.querySelector('[data-playc-body]');
        var loadingEl = containerEl.querySelector('[data-playc-loading]');
        /* Same timing as member-loading.mjs (160ms before showing,
           320ms hold). This file is a classic script and can't import
           it, so the numbers are mirrored here on purpose. The chart
           shape keeps its geometry while invisible. */
        var loadShownAt = 0, loadSettled = false;
        if (loadingEl) loadingEl.style.visibility = 'hidden';
        if (statusEl) statusEl.style.visibility = 'hidden';
        var loadTimer = setTimeout(function () {
            loadShownAt = performance.now();
            if (loadingEl) loadingEl.style.visibility = '';
            if (statusEl) statusEl.style.visibility = '';
        }, 160);
        function settleLoading() {
            if (loadSettled) return Promise.resolve();
            loadSettled = true;
            clearTimeout(loadTimer);
            var left = loadShownAt ? 320 - (performance.now() - loadShownAt) : 0;
            return new Promise(function (resolve) {
                setTimeout(function () {
                    if (loadingEl) loadingEl.style.visibility = '';
                    if (statusEl) statusEl.style.visibility = '';
                    resolve();
                }, Math.max(0, left));
            });
        }
        var render = function () {
            if (loadingEl) loadingEl.innerHTML = buildLoadingChart(chartSize(containerEl, opts.responsive));
        };
        if (opts.responsive && typeof ResizeObserver === 'function') {
            var previousWidth = containerEl.clientWidth;
            var observer = new ResizeObserver(function () {
                if (!containerEl.isConnected) { observer.disconnect(); return; }
                var width = containerEl.clientWidth;
                if (Math.abs(width - previousWidth) < 1) return;
                previousWidth = width;
                render();
            });
            observer.observe(containerEl);
        }

        function fail(msg) {
            settleLoading().then(function () { failNow(msg); });
        }
        function failNow(msg) {
            statusEl.textContent = msg;
            bodyEl.hidden = true;
            bodyEl.setAttribute('aria-busy', 'false');
            // Retain just the geometry so the surrounding detail does not jump.
            if (loadingEl) {
                loadingEl.hidden = false;
                loadingEl.classList.add('sig-playc-failed');
            }
        }

        if (opts.demoMode) { fail('Chart unavailable in preview.'); return; }
        if (!stock || !dateStr) { fail('Price data unavailable for this signal.'); return; }
        if (entry == null) { fail('No entry price for this signal.'); return; }

        /* One fetch per ET date in the trade, in parallel. A date with no
         * bars (weekend, holiday, gap) is skipped, not fatal; the chart
         * only fails when no date returns bars at all. */
        var checked = 0;
        Promise.all(dates.map(function (d) {
            var url = FLASK_BASE + '/api/replay/bars?symbol=' + encodeURIComponent(stock)
                + '&date=' + encodeURIComponent(d);
            var request = { cache: 'no-store' };
            if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
                request.signal = AbortSignal.timeout(18000);
            }
            return fetch(url, request).then(function (res) {
                return res.json().then(function (data) {
                    return { ok: res.ok, status: res.status, data: data };
                });
            }).catch(function () { return { ok: false, status: 0, data: null }; })
                .then(function (result) {
                    checked++;
                    if (checked < dates.length) {
                        statusEl.textContent = 'Loading replay bars · ' + checked + ' of ' + dates.length + ' days checked';
                    }
                    return result;
                });
        })).then(function (results) {
            if (containerEl.isConnected === false) return;
            var bars = [];
            results.forEach(function (r) {
                if (r.ok && r.data && r.data.bars && r.data.bars.length) {
                    bars = bars.concat(r.data.bars);
                }
            });
            if (!bars.length) {
                fail(results.some(function (result) { return result.ok; })
                    ? 'No 1-minute price data for this trade (market holiday or data gap).'
                    : 'Price data is temporarily unavailable. Try again later.');
                return;
            }
            var tp1 = play.tp1 != null ? play.tp1 : null;
            var tp2 = play.tp2 != null ? play.tp2 : null;
            var tp3 = play.tp3 != null ? play.tp3 : null;
            var stop = play.stop != null ? play.stop : null;
            var activeStop = play.activeStop != null ? play.activeStop : null;
            /* Timeframe picker: 1m is the raw feed and reads crammed
             * on a multi-day trade, so the chart opens on 15m. The
             * buttons re-fold the same 1m bars, no extra fetch. */
            var timeframe = 15;
            function renderChart() {
                var agg = aggregateBars(bars, timeframe);
                var events = detectEvents(agg, { tp1: tp1, tp2: tp2, stop: stop }, isCall, signalTsMs);
                var size = chartSize(containerEl, opts.responsive);
                var svg = buildSVG(agg, {
                    entry: entry, tp1: tp1, tp2: tp2, tp3: tp3, stop: stop,
                    activeStop: activeStop,
                    isCall: isCall, signalTsMs: signalTsMs, events: events,
                    chartWidth: size.width, chartHeight: size.height
                });
                var ctrl = '<div class="sig-playc-tf" data-playc-tf>'
                    + TIMEFRAMES.map(function (m) {
                        return '<button type="button" data-tf="' + m + '"'
                            + (m === timeframe ? ' class="on"' : '') + '>'
                            + tfLabel(m) + '</button>';
                    }).join('') + '</div>';
                bodyEl.innerHTML = ctrl + svg;
            }
            if (typeof bodyEl.addEventListener === 'function') {
                bodyEl.addEventListener('click', function (ev) {
                    var btn = ev.target.closest ? ev.target.closest('[data-tf]') : null;
                    if (!btn) return;
                    var m = parseInt(btn.getAttribute('data-tf'), 10);
                    if (!m || m === timeframe) return;
                    timeframe = m;
                    renderChart();
                });
            }
            renderChart();
            render = renderChart;
            settleLoading().then(function () {
                bodyEl.hidden = false;
                bodyEl.setAttribute('aria-busy', 'false');
                if (loadingEl) loadingEl.hidden = true;
                statusEl.hidden = true;
            });
        }).catch(function () {
            fail('Price data is temporarily unavailable. Try again later.');
        });
    }

    window.BCSPlayChart = { mount: mount };
})();

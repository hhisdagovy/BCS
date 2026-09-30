/* signal-replay.js
 * Trade replay for the signal history page.
 *
 * window.BCSReplay.mount(containerEl, opts) renders a replay panel:
 * 1-minute candlesticks for the signal's trading day, the planned play
 * levels drawn as horizontal lines, a playhead that advances through the
 * day, markers when price tags a target or cracks the stop, plus
 * play/pause, speed and scrubber controls.
 *
 * opts: { stock, direction: 'call'|'put', timestamp (ISO),
 *         play: { entry, tp1, tp2, tp3, stop } | null }
 *
 * Real data only. When the signal has no logged play levels, the panel
 * says so instead of inventing them.
 */
(function () {
    'use strict';

    var FLASK_BASE = 'https://api.bluechipsignals.online';
    var STYLE_DONE = false;

    var SPEEDS = [
        { label: '1x',  bps: 4 },
        { label: '4x',  bps: 16 },
        { label: '16x', bps: 64 }
    ];

    function injectStyle() {
        if (STYLE_DONE) return;
        STYLE_DONE = true;
        var css = ''
            + '.sig-replay{padding:1rem 1.5rem 1.25rem;border-top:1px solid rgba(255,255,255,0.06);'
            + 'background:rgba(0,0,0,0.25);}'
            + '.sig-replay-head{display:flex;align-items:baseline;justify-content:space-between;'
            + 'margin-bottom:0.6rem;}'
            + '.sig-replay-head h5{margin:0;font-size:0.72rem;font-weight:700;letter-spacing:0.08em;'
            + 'text-transform:uppercase;color:rgba(255,255,255,0.75);}'
            + '.sig-replay-date{font-size:0.66rem;color:rgba(255,255,255,0.4);}'
            + '.sig-replay-status{font-size:0.72rem;color:rgba(255,255,255,0.55);padding:0.9rem 0;}'
            + '.sig-replay-canvas{width:100%;display:block;border-radius:8px;'
            + 'background:rgba(255,255,255,0.015);border:1px solid rgba(255,255,255,0.05);}'
            + '.sig-replay-scrub{display:flex;align-items:center;gap:0.7rem;margin-top:0.7rem;}'
            + '.sig-replay-scrub input[type=range]{flex:1;accent-color:#c9b037;height:4px;}'
            + '.sig-replay-time{font-size:0.7rem;font-weight:600;color:rgba(255,255,255,0.8);'
            + 'min-width:7.5rem;text-align:right;font-variant-numeric:tabular-nums;}'
            + '.sig-replay-controls{display:flex;align-items:center;gap:0.5rem;margin-top:0.6rem;'
            + 'flex-wrap:wrap;}'
            + '.sig-replay-btn{display:inline-flex;align-items:center;gap:0.4rem;font-size:0.7rem;'
            + 'font-weight:700;color:#e8e8e8;background:rgba(255,255,255,0.06);'
            + 'border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:0.42rem 0.85rem;'
            + 'cursor:pointer;transition:background 0.15s;}'
            + '.sig-replay-btn:hover{background:rgba(255,255,255,0.1);}'
            + '.sig-replay-btn.primary{color:#0d0d0d;background:#c9b037;border-color:#c9b037;}'
            + '.sig-replay-btn.primary:hover{background:#d8c14a;}'
            + '.sig-replay-btn.speed[aria-pressed=true]{color:#c9b037;border-color:rgba(201,176,55,0.5);'
            + 'background:rgba(201,176,55,0.1);}'
            + '.sig-replay-events{margin:0.7rem 0 0;padding:0;list-style:none;max-height:7.5rem;'
            + 'overflow-y:auto;font-size:0.68rem;}'
            + '.sig-replay-events li{padding:0.28rem 0;border-top:1px solid rgba(255,255,255,0.05);'
            + 'color:rgba(255,255,255,0.65);display:flex;gap:0.6rem;}'
            + '.sig-replay-events li:first-child{border-top:none;}'
            + '.sig-replay-events .ev-t{color:rgba(255,255,255,0.35);font-variant-numeric:tabular-nums;'
            + 'min-width:4.6rem;}'
            + '.sig-replay-events .ev-tp1,.sig-replay-events .ev-tp2{color:#4ade80;font-weight:600;}'
            + '.sig-replay-events .ev-stop{color:#ef4444;font-weight:600;}'
            + '.sig-replay-events .ev-signal{color:#c9b037;font-weight:600;}'
            + '.sig-replay-legend{display:flex;gap:1rem;flex-wrap:wrap;margin-top:0.6rem;'
            + 'font-size:0.64rem;color:rgba(255,255,255,0.5);}'
            + '.sig-replay-legend span{display:inline-flex;align-items:center;gap:0.35rem;}'
            + '.sig-replay-legend i{display:inline-block;width:1.4rem;height:2px;}'
            + '@media (max-width:720px){.sig-replay{padding:0.9rem 1rem 1.1rem;}}'
            + '';
        var s = document.createElement('style');
        s.setAttribute('data-source', 'signal-replay.js');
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

    function fmtDateET(iso) {
        var d = new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleDateString('en-US', {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
            timeZone: 'America/New_York'
        });
    }

    function fmtMoney(v) {
        if (v == null) return '';
        var n = parseFloat(v);
        return isNaN(n) ? '' : '$' + n.toFixed(2);
    }

    /* Scan bars once for level touches. Returns events sorted by bar index. */
    function detectEvents(bars, play, isCall, signalTsMs) {
        var evs = [];
        var tp1 = play.tp1, tp2 = play.tp2, stop = play.stop;
        var hitTp1 = false, hitTp2 = false, hitStop = false, sigMarked = false;
        for (var i = 0; i < bars.length; i++) {
            var b = bars[i], ts = b[0], h = b[2], l = b[3];
            if (!sigMarked && signalTsMs && ts >= signalTsMs) {
                evs.push({ index: i, ts: ts, kind: 'signal', price: null });
                sigMarked = true;
            }
            if (isCall) {
                if (!hitTp1 && h >= tp1) {
                    hitTp1 = true;
                    evs.push({ index: i, ts: ts, kind: 'tp1', price: tp1 });
                }
                if (!hitTp2 && h >= tp2) {
                    hitTp2 = true;
                    evs.push({ index: i, ts: ts, kind: 'tp2', price: tp2 });
                }
                if (!hitStop && l <= stop) {
                    hitStop = true;
                    evs.push({ index: i, ts: ts, kind: 'stop', price: stop });
                }
            } else {
                if (!hitTp1 && l <= tp1) {
                    hitTp1 = true;
                    evs.push({ index: i, ts: ts, kind: 'tp1', price: tp1 });
                }
                if (!hitTp2 && l <= tp2) {
                    hitTp2 = true;
                    evs.push({ index: i, ts: ts, kind: 'tp2', price: tp2 });
                }
                if (!hitStop && h >= stop) {
                    hitStop = true;
                    evs.push({ index: i, ts: ts, kind: 'stop', price: stop });
                }
            }
        }
        return evs;
    }

    function eventLabel(kind) {
        if (kind === 'tp1') return 'TP1 tagged';
        if (kind === 'tp2') return 'TP2 tagged';
        if (kind === 'stop') return 'Stop cracked';
        if (kind === 'signal') return 'Signal fired';
        return kind;
    }

    function mount(containerEl, opts) {
        injectStyle();
        opts = opts || {};
        var stock = String(opts.stock || '').toUpperCase();
        var isCall = String(opts.direction || '').toLowerCase() === 'call';
        var play = opts.play || null;
        var dateStr = opts.timestamp ? etDateStr(opts.timestamp) : null;
        var signalTsMs = opts.timestamp ? new Date(opts.timestamp).getTime() : 0;

        var html = '<div class="sig-replay">'
            + '<div class="sig-replay-head"><h5>Trade replay</h5>'
            + '<span class="sig-replay-date">' + esc(fmtDateET(opts.timestamp)) + '</span></div>'
            + '<div class="sig-replay-status" data-rp-status>Loading price data…</div>'
            + '<div data-rp-body hidden>'
            + '<canvas class="sig-replay-canvas" data-rp-canvas></canvas>'
            + '<div class="sig-replay-scrub">'
            + '<input type="range" data-rp-scrub min="0" value="0" step="1" aria-label="Replay position">'
            + '<span class="sig-replay-time" data-rp-time>—</span>'
            + '</div>'
            + '<div class="sig-replay-controls">'
            + '<button type="button" class="sig-replay-btn primary" data-rp-play>'
            + '<i class="fas fa-play"></i><span>Play</span></button>'
            + '<button type="button" class="sig-replay-btn" data-rp-restart>'
            + '<i class="fas fa-rotate-left"></i><span>Restart</span></button>'
            + SPEEDS.map(function (sp, i) {
                return '<button type="button" class="sig-replay-btn speed" data-rp-speed="' + i + '"'
                    + ' aria-pressed="' + (i === 1 ? 'true' : 'false') + '">' + sp.label + '</button>';
            }).join('')
            + '</div>'
            + '<div class="sig-replay-legend">'
            + '<span><i style="background:#ffffff"></i>Entry ' + esc(fmtMoney(play && play.entry)) + '</span>'
            + '<span><i style="background:#4ade80"></i>TP1 ' + esc(fmtMoney(play && play.tp1)) + '</span>'
            + '<span><i style="background:#22c55e"></i>TP2 ' + esc(fmtMoney(play && play.tp2)) + '</span>'
            + '<span><i style="background:#ef4444"></i>Stop ' + esc(fmtMoney(play && play.stop)) + '</span>'
            + '</div>'
            + '<ul class="sig-replay-events" data-rp-events></ul>'
            + '</div></div>';
        containerEl.innerHTML = html;

        var statusEl = containerEl.querySelector('[data-rp-status]');
        var bodyEl = containerEl.querySelector('[data-rp-body]');

        function fail(msg) {
            statusEl.textContent = msg;
        }

        if (!play || play.entry == null || play.tp1 == null || play.stop == null) {
            fail('No replay for this signal. Play levels were not logged when it fired.');
            return;
        }
        if (!stock || !dateStr) {
            fail('No replay for this signal. Missing symbol or date.');
            return;
        }

        var url = FLASK_BASE + '/api/replay/bars?symbol=' + encodeURIComponent(stock)
            + '&date=' + encodeURIComponent(dateStr);
        fetch(url, { cache: 'no-store' }).then(function (res) {
            return res.json().then(function (data) {
                return { ok: res.ok, status: res.status, data: data };
            });
        }).then(function (r) {
            if (!r.ok) {
                var msg = (r.data && r.data.error) || 'Price data unavailable.';
                fail(r.status === 404
                    ? 'No 1-minute price data for this date. ' + msg
                    : msg);
                return;
            }
            var bars = (r.data && r.data.bars) || [];
            if (!bars.length) {
                fail('No 1-minute price data for this date (market holiday or data gap).');
                return;
            }
            start(bars);
        }).catch(function () {
            fail('Price data is temporarily unavailable. Try again later.');
        });

        function start(bars) {
            statusEl.hidden = true;
            bodyEl.hidden = false;

            var canvas = containerEl.querySelector('[data-rp-canvas]');
            var scrub = containerEl.querySelector('[data-rp-scrub]');
            var timeEl = containerEl.querySelector('[data-rp-time]');
            var playBtn = containerEl.querySelector('[data-rp-play]');
            var restartBtn = containerEl.querySelector('[data-rp-restart]');
            var speedBtns = containerEl.querySelectorAll('[data-rp-speed]');
            var eventsEl = containerEl.querySelector('[data-rp-events]');

            var events = detectEvents(bars, play, isCall, signalTsMs);
            var evPtr = 0;

            var st = {
                idx: 0,
                playing: false,
                speedIdx: 1,
                lastTick: 0,
                acc: 0
            };
            scrub.max = String(bars.length - 1);

            var lo = Infinity, hi = -Infinity;
            bars.forEach(function (b) {
                if (b[3] < lo) lo = b[3];
                if (b[2] > hi) hi = b[2];
            });
            [play.entry, play.tp1, play.tp2, play.stop].forEach(function (p) {
                if (p != null) {
                    if (p < lo) lo = p;
                    if (p > hi) hi = p;
                }
            });
            var pad = (hi - lo) * 0.08 || 1;
            lo -= pad; hi += pad;

            function sizeCanvas() {
                var dpr = window.devicePixelRatio || 1;
                var w = canvas.clientWidth, h = canvas.clientHeight;
                if (!w || !h) return;
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
                draw();
            }

            function xFor(i, plotW, padL) {
                return padL + (i / Math.max(1, bars.length - 1)) * plotW;
            }
            function yFor(p, plotH, padT) {
                return padT + (1 - (p - lo) / (hi - lo)) * plotH;
            }

            function draw() {
                var dpr = window.devicePixelRatio || 1;
                var W = canvas.width, H = canvas.height;
                if (!W || !H) return;
                var ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, W, H);
                var padL = 8 * dpr, padR = 64 * dpr, padT = 14 * dpr, padB = 20 * dpr;
                var plotW = W - padL - padR, plotH = H - padT - padB;
                if (plotW <= 0 || plotH <= 0) return;

                var n = st.idx;
                var cw = plotW / bars.length;

                /* candles up to the playhead */
                for (var i = 0; i <= n && i < bars.length; i++) {
                    var b = bars[i];
                    var x = xFor(i, plotW, padL);
                    var yo = yFor(b[1], plotH, padT), yh = yFor(b[2], plotH, padT);
                    var yl = yFor(b[3], plotH, padT), yc = yFor(b[4], plotH, padT);
                    var up = b[4] >= b[1];
                    ctx.strokeStyle = up ? '#4ade80' : '#ef4444';
                    ctx.fillStyle = up ? '#4ade80' : '#ef4444';
                    ctx.lineWidth = Math.max(1, cw * 0.25);
                    ctx.beginPath();
                    ctx.moveTo(x, yh); ctx.lineTo(x, yl);
                    ctx.stroke();
                    var bw = Math.max(1, cw * 0.6);
                    var top = Math.min(yo, yc), bh = Math.max(1, Math.abs(yc - yo));
                    ctx.fillRect(x - bw / 2, top, bw, bh);
                }

                /* level lines */
                var levels = [
                    { p: play.entry, color: '#ffffff', label: 'Entry', dash: [5 * dpr, 4 * dpr] },
                    { p: play.tp1,   color: '#4ade80', label: 'TP1',   dash: [] },
                    { p: play.tp2,   color: '#22c55e', label: 'TP2',   dash: [] },
                    { p: play.stop,  color: '#ef4444', label: 'Stop',  dash: [] }
                ];
                ctx.font = (10 * dpr) + 'px system-ui, sans-serif';
                ctx.textBaseline = 'middle';
                levels.forEach(function (lv) {
                    if (lv.p == null) return;
                    var y = yFor(lv.p, plotH, padT);
                    ctx.save();
                    ctx.strokeStyle = lv.color;
                    ctx.globalAlpha = 0.85;
                    ctx.lineWidth = 1.2 * dpr;
                    ctx.setLineDash(lv.dash);
                    ctx.beginPath();
                    ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y);
                    ctx.stroke();
                    ctx.restore();
                    ctx.fillStyle = lv.color;
                    ctx.globalAlpha = 0.9;
                    ctx.fillText(lv.label + ' ' + fmtMoney(lv.p), padL + plotW + 6 * dpr, y);
                    ctx.globalAlpha = 1;
                });

                /* event markers up to the playhead */
                events.forEach(function (ev) {
                    if (ev.index > n) return;
                    var x = xFor(ev.index, plotW, padL);
                    var color = ev.kind === 'stop' ? '#ef4444'
                              : ev.kind === 'signal' ? '#c9b037' : '#4ade80';
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.arc(x, padT - 6 * dpr, 3 * dpr, 0, Math.PI * 2);
                    ctx.fill();
                });

                /* playhead */
                var px = xFor(Math.min(n, bars.length - 1), plotW, padL);
                ctx.strokeStyle = '#c9b037';
                ctx.lineWidth = 1.5 * dpr;
                ctx.beginPath();
                ctx.moveTo(px, padT - 10 * dpr); ctx.lineTo(px, padT + plotH);
                ctx.stroke();

                /* time axis ticks */
                ctx.fillStyle = 'rgba(255,255,255,0.35)';
                var tickCount = 4;
                for (var t = 0; t <= tickCount; t++) {
                    var bi = Math.round(t / tickCount * (bars.length - 1));
                    var tx = xFor(bi, plotW, padL);
                    ctx.fillText(fmtTimeET(bars[bi][0]), tx - 18 * dpr, padT + plotH + 12 * dpr);
                }
            }

            function renderEvents() {
                var html = '';
                for (var k = 0; k < evPtr; k++) {
                    var ev = events[k];
                    var price = ev.price != null ? ' at ' + fmtMoney(ev.price) : '';
                    html += '<li><span class="ev-t">' + esc(fmtTimeET(ev.ts)) + '</span>'
                        + '<span class="ev-' + ev.kind + '">' + esc(eventLabel(ev.kind)) + price + '</span></li>';
                }
                eventsEl.innerHTML = html;
                eventsEl.scrollTop = eventsEl.scrollHeight;
            }

            function setIdx(i, fromScrub) {
                var ni = Math.max(0, Math.min(bars.length - 1, Math.floor(i)));
                if (ni === st.idx && fromScrub) { draw(); return; }
                if (ni < st.idx) {
                    /* scrubbed backwards: rebuild the feed */
                    evPtr = 0;
                    while (evPtr < events.length && events[evPtr].index <= ni) evPtr++;
                    renderEvents();
                } else {
                    while (evPtr < events.length && events[evPtr].index <= ni) {
                        evPtr++;
                    }
                    if (evPtr > 0) renderEvents();
                }
                st.idx = ni;
                scrub.value = String(ni);
                timeEl.textContent = fmtTimeET(bars[ni][0]);
                draw();
                if (ni >= bars.length - 1) setPlaying(false, true);
            }

            function setPlaying(on, ended) {
                st.playing = on;
                st.acc = 0;
                st.lastTick = performance.now();
                playBtn.querySelector('span').textContent = on ? 'Pause' : 'Play';
                playBtn.querySelector('i').className = on ? 'fas fa-pause' : 'fas fa-play';
                if (on && st.idx >= bars.length - 1) {
                    /* replay from the start when pressing play at the end */
                    evPtr = 0;
                    renderEvents();
                    st.idx = -1;
                    setIdx(0);
                }
                if (!on) return;
                requestAnimationFrame(tick);
            }

            function tick(now) {
                if (!st.playing) return;
                var dt = (now - st.lastTick) / 1000;
                st.lastTick = now;
                st.acc += dt * SPEEDS[st.speedIdx].bps;
                var step = Math.floor(st.acc);
                if (step > 0) {
                    st.acc -= step;
                    setIdx(st.idx + step);
                    if (!st.playing) return;
                }
                requestAnimationFrame(tick);
            }

            playBtn.addEventListener('click', function () {
                setPlaying(!st.playing);
            });
            restartBtn.addEventListener('click', function () {
                setPlaying(false);
                evPtr = 0;
                renderEvents();
                setIdx(0);
            });
            speedBtns.forEach(function (btn) {
                btn.addEventListener('click', function () {
                    st.speedIdx = parseInt(btn.getAttribute('data-rp-speed'), 10) || 0;
                    speedBtns.forEach(function (b) {
                        b.setAttribute('aria-pressed',
                            b === btn ? 'true' : 'false');
                    });
                });
            });
            scrub.addEventListener('input', function () {
                var wasPlaying = st.playing;
                if (wasPlaying) setPlaying(false);
                setIdx(parseInt(scrub.value, 10), true);
                st._resume = wasPlaying;
            });
            scrub.addEventListener('change', function () {
                if (st._resume && st.idx < bars.length - 1) setPlaying(true);
                st._resume = false;
            });

            var rsz = null;
            window.addEventListener('resize', function () {
                clearTimeout(rsz);
                rsz = setTimeout(sizeCanvas, 150);
            });

            canvas.style.height = (window.innerWidth < 720 ? 220 : 260) + 'px';
            scrub.max = String(bars.length - 1);
            setIdx(0);
            sizeCanvas();
            /* draw again after layout settles (fonts, expansion animation) */
            setTimeout(sizeCanvas, 300);
        }
    }

    window.BCSReplay = { mount: mount };
})();

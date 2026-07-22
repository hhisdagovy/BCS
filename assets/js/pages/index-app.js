// Closed signal data — fetch real Supabase rows
        import { getSupabase } from '/src/lib/supabase-browser.js';

        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        /* ---- Utilities ---- */
        function fmtMoney(v) {
            if (v == null || isNaN(v)) return '—';
            return '$' + Number(v).toFixed(2);
        }
        function pnlPct(entry, exit) {
            if (entry == null || exit == null || entry <= 0) return null;
            return ((exit - entry) / entry) * 100;
        }
        function fmtPnl(p) {
            if (p == null) return '—';
            const sign = p >= 0 ? '+' : '';
            return sign + p.toFixed(1) + '%';
        }
        function animateStatText(id, target, formatter) {
            const el = document.getElementById(id);
            const value = Number(target);
            if (!el || !Number.isFinite(value)) return;

            const format = typeof formatter === 'function'
                ? formatter
                : v => Math.round(v).toLocaleString();
            const finalText = format(value);

            if (el._numStatFrame) cancelAnimationFrame(el._numStatFrame);
            if (reduceMotion || value === 0) {
                el.textContent = finalText;
                return;
            }

            // On refresh: start from whatever is already displayed, not from 0
            const currentRaw = parseFloat((el.textContent || '').replace(/[^0-9.]/g, ''));
            const startValue = Number.isFinite(currentRaw) ? currentRaw : 0;

            // Nothing changed — skip
            if (Math.abs(startValue - value) < 0.5) {
                el.textContent = finalText;
                return;
            }

            // First render gets the full 2.4s count-up; refreshes get a fast 600ms nudge
            const duration = startValue === 0 ? 2400 : 600;
            const startTime = performance.now();

            function ease(t) {
                return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
            }

            function step(now) {
                const progress = Math.min((now - startTime) / duration, 1);
                const current = startValue + (value - startValue) * ease(progress);
                el.textContent = progress < 1 ? format(current) : finalText;
                if (progress < 1) {
                    el._numStatFrame = requestAnimationFrame(step);
                } else {
                    el._numStatFrame = null;
                }
            }

            el.textContent = format(startValue);
            el._numStatFrame = requestAnimationFrame(step);
        }
        function setStatText(id, text) {
            const el = document.getElementById(id);
            if (!el) return;
            if (el._numStatFrame) cancelAnimationFrame(el._numStatFrame);
            el._numStatFrame = null;
            el.textContent = text;
        }
        function relTime(iso) {
            if (!iso) return null;
            const then = new Date(iso).getTime();
            if (isNaN(then)) return null;
            const diff = Math.max(0, Date.now() - then);
            const s = Math.floor(diff / 1000);
            if (s < 60)    return s + 's ago';
            const m = Math.floor(s / 60);
            if (m < 60)    return m + 'm ago';
            const h = Math.floor(m / 60);
            if (h < 24)    return h + 'h ago';
            const d = Math.floor(h / 24);
            if (d < 7)     return d + 'd ago';
            return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        }
        function escapeHtml(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }
        function fmtVolume(v) {
            if (v == null || isNaN(v)) return '—';
            return Number(v).toLocaleString();
        }
        function fmtMetric(v, decimals = 2) {
            if (v == null || isNaN(v)) return '—';
            return Number(v).toFixed(decimals);
        }
        const ET_CLOCK_FORMATTER = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        });
        const ET_DISPLAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            timeZoneName: 'short'
        });
        function etMinutes(iso) {
            if (!iso) return null;
            const date = new Date(iso);
            if (isNaN(date.getTime())) return null;
            const parts = ET_CLOCK_FORMATTER.formatToParts(date);
            const hour = Number(parts.find(part => part.type === 'hour')?.value);
            const minute = Number(parts.find(part => part.type === 'minute')?.value);
            if (isNaN(hour) || isNaN(minute)) return null;
            return hour * 60 + minute;
        }
        function formatEtTime(iso) {
            if (!iso) return 'After 10:00 AM ET';
            const date = new Date(iso);
            if (isNaN(date.getTime())) return 'After 10:00 AM ET';
            return ET_DISPLAY_FORMATTER.format(date);
        }

        /* Pick the most reliable exit STOCK price for a row.
           These are underlying-asset prices, not option premiums. */
        function chooseExit(row) {
            if (row.exit_price != null) return Number(row.exit_price);
            if (row.tp2_price  != null) return Number(row.tp2_price);
            if (row.tp1_price  != null) return Number(row.tp1_price);
            return null;
        }
        /* Best available "closed at" timestamp. */
        function chooseClosedAt(row) {
            return row.closed_at || row.tp2_at || row.tp1_at || row.timestamp || null;
        }

        /* Stock-movement P/L. The entry is the underlying stock price at signal
           time (`price`), the exit is the underlying stock price at trade close
           (`exit_price`). Sign is flipped for puts so a downward stock move
           reads as a positive P/L for the position. */
        function stockPnl(row) {
            const entry = row.price != null ? Number(row.price) : null;
            const exit  = chooseExit(row);
            if (entry == null || exit == null || entry <= 0) return null;
            const isCall = (row.contract_type || 'Call').toLowerCase() === 'call';
            return isCall
                ? ((exit  - entry) / entry) * 100
                : ((entry - exit ) / entry) * 100;
        }

        /* ---- Fetch closed signals only (NEVER open).
               Proof surfaces show live rows or an unavailable state. ---- */
        async function fetchClosed() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb
                    .from('bcs_signals')
                    .select('id, stock, contract_type, signal_title, status, strike, expiration, premium, price, vwap, mfi, volume, tp1_price, tp2_price, tp1_at, tp2_at, exit_price, exit_reason, closed_at, timestamp')
                    .eq('status', 'Closed')
                    .order('closed_at', { ascending: false, nullsFirst: false })
                    .limit(120);
                if (error) throw error;
                return { rows: data || [], isLive: true };
            } catch (err) {
                console.warn('[BCS Home] closed signal fetch failed', err);
                return { rows: [], isLive: false };
            }
        }

        /* Marketing stats RPC — single source of truth for the scoreboard.
           Returns a jsonb with total_alerts, profit_factor, win_loss_ratio,
           per_signal_edge, best_win, best_streak, and the rate/count fields.
           Both this page and the track-record page call the same function so
           the numbers can't disagree. */
        async function fetchMarketingStats() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb.rpc('bcs_signals_marketing_stats');
                if (error) throw error;
                return data || null;
            } catch (err) {
                console.warn('[BCS Home] marketing stats fetch failed', err);
                return null;
            }
        }

        /* Build the trade-chart line for the clarity card.
           - Y-axis is centered on the midline; entry sits at center, exit lands
             at a vertical offset proportional to the P/L magnitude.
           - Even a tiny ±1% move registers visually because we clamp magnitude
             to a minimum (otherwise sparklines for small wins/losses look flat).
           - The line carries realistic price-action chop (multi-frequency
             sine + deterministic noise), damped near the endpoints so the
             entry and exit dots sit cleanly on the line. */

        /* ---- Render: bottom live tape strip.
               renderTapeStrip ONLY swaps DOM + re-measures. The scroll loop
               (startTapeLoopOnce) starts on first call and then runs forever —
               position is preserved across 90s refresh cycles so the tape
               doesn't visibly snap back to the start each time. ---- */
        function renderTapeStrip(rows) {
            const track = document.getElementById('closedTapeTrack');
            if (!track) return;
            if (!rows.length) {
                track.innerHTML = '<div class="ct-tape-empty">Recent closed signals are unavailable.</div>';
                _tapeHalfWidth = 0;
                return;
            }
            const html = rows.map(r => {
                const pnl = stockPnl(r);
                const dir = (r.contract_type || 'Call').toLowerCase();
                const rel = relTime(chooseClosedAt(r));
                const cls = pnl != null && pnl >= 0 ? 'win' : 'loss';
                return '<div class="ct-tape-item">'
                    + '<span class="cti-tkr">' + (r.stock || '—') + '</span>'
                    + '<span class="cti-dir ' + dir + '">' + dir.toUpperCase() + '</span>'
                    + '<span class="cti-pnl ' + cls + '">' + fmtPnl(pnl) + '</span>'
                    + (rel ? '<span class="cti-time">· ' + rel + '</span>' : '')
                    + '</div>';
            }).join('');
            /* duplicate for seamless wrap */
            track.innerHTML = html + html;
            measureTapeWidth(track);
            if (!_tapeLoopStarted) {
                _tapeLoopStarted = true;
                startTapeLoopOnce(track);
            }
        }

        /* JS-driven scroll loop for the closed-tape strip.
           - Measures the first set's exact pixel width into _tapeHalfWidth
           - Translates the track one frame at a time using _tapePos
           - When we cross -_tapeHalfWidth we add _tapeHalfWidth back, which
             jumps invisibly because the second set is pixel-identical
           - The rAF loop runs ONCE for the page lifetime; subsequent re-renders
             update DOM and re-measure but never restart the loop. */
        let _tapePos = 0;
        let _tapeHalfWidth = 0;
        let _tapePaused = false;
        let _tapeLoopStarted = false;

        function measureTapeWidth(track) {
            const items = track.querySelectorAll('.ct-tape-item');
            if (items.length < 2) { _tapeHalfWidth = 0; return; }
            const halfCount = items.length / 2;
            let totalPx = 0;
            for (let i = 0; i < halfCount; i++) {
                const item = items[i];
                const style = window.getComputedStyle(item);
                totalPx += item.offsetWidth
                         + parseFloat(style.marginLeft  || 0)
                         + parseFloat(style.marginRight || 0);
            }
            if (!totalPx) return;
            _tapeHalfWidth = totalPx;
            /* Normalize position in case the new width is smaller than the
               accumulated scroll (rare, but possible on resize/content change). */
            if (_tapePos <= -_tapeHalfWidth) {
                _tapePos = _tapePos % _tapeHalfWidth;
            }
        }

        function startTapeLoopOnce(track) {
            track.onmouseenter = () => { _tapePaused = true;  };
            track.onmouseleave = () => { _tapePaused = false; };

            const PX_PER_SEC = 55;
            let lastT = performance.now();

            function step(now) {
                const dt = Math.min(0.05, (now - lastT) / 1000); /* clamp tab-switch jumps */
                lastT = now;
                if (!_tapePaused && _tapeHalfWidth > 0) {
                    _tapePos -= PX_PER_SEC * dt;
                    if (_tapePos <= -_tapeHalfWidth) _tapePos += _tapeHalfWidth;
                    track.style.transform = 'translate3d(' + _tapePos.toFixed(2) + 'px, 0, 0)';
                }
                requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        }

        window.addEventListener('resize', () => {
            clearTimeout(window.__bcsTapeResize);
            window.__bcsTapeResize = setTimeout(() => {
                const track = document.getElementById('closedTapeTrack');
                if (track) measureTapeWidth(track);
            }, 200);
        });

        /* ---- Render: editorial "Numbers" scoreboard.
               The HTML starts at 0 while the RPC is pending. If the RPC failed
               (stats === null) or the database has no resolved signals yet,
               every supporting tile shows '—' so we never publish unbacked
               numbers. ---- */
        function renderStats(stats) {
            const statIds = ['numHero', 'numPF', 'numWlRatio', 'numEdge'];
            if (!stats) {
                statIds.forEach(id => setStatText(id, '—'));
                return;
            }

            const headline = stats && stats.total_alerts != null
                ? Number(stats.total_alerts)
                : null;
            if (headline != null && Number.isFinite(headline)) {
                animateStatText('numHero', headline, v => Math.round(v).toLocaleString());
            } else {
                setStatText('numHero', '—');
            }

            const get = key =>
                (stats && stats[key] != null && Number.isFinite(Number(stats[key])))
                    ? Number(stats[key])
                    : null;
            const render = (id, key, formatter) => {
                const value = get(key);
                if (value == null) {
                    setStatText(id, '—');
                    return;
                }
                animateStatText(id, value, formatter);
            };

            render('numPF',      'profit_factor',   v => v.toFixed(2));
            render('numWlRatio', 'win_loss_ratio',  v => v.toFixed(1) + '×');
            render('numEdge',    'per_signal_edge', v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%');

            /* The count-up changes the width of every number, and the ribbon
               is anchored to those widths. Redraw once the numbers settle. */
            scheduleRibbonLayout();
        }

        /* ==================================================================
           THE NUMBERS — cursive ribbon.
           One handwritten sentence threaded through the scoreboard: it enters
           top-left, meets the headline count, hops the gaps between the three
           stats and swoops into the Risk Simulator pill in the next section.
           The words are written on as the page scrolls, in reading order.

           Nothing is hardcoded. Each fragment rides its own invisible curve,
           and those curves are rebuilt from the measured position of the
           number the fragment introduces — so the sentence survives a resize,
           a font swap, the reveal transform, and a change in the numbers
           themselves. The connecting line is a routing guide, never drawn.
           ================================================================== */
        const RIBBON_MIN_WIDTH = 900;  /* below this the layout tightens and
                                          there is no room to run — CSS hides it */
        let _ribbonDate    = null;     /* 'November 2025', derived from the data */
        let _ribbonFrags   = [];
        let _ribbonSig     = '';       /* geometry fingerprint — rebuild when it moves */
        let _ribbonSigAt   = 0;
        let _ribbonLayoutFrame = 0;
        let _ribbonDrawFrame   = 0;
        let _ribbonSettleTimer = 0;

        /* Tight box around the glyphs themselves. The stat values are block
           elements spanning the whole column, so their element box says
           nothing about where the digits actually sit. */
        function ribbonGlyphBox(selector, origin) {
            const el = document.querySelector(selector);
            if (!el) return null;
            let r;
            try {
                const range = document.createRange();
                range.selectNodeContents(el);
                r = range.getBoundingClientRect();
            } catch (err) { r = null; }
            if (!r || !r.width || !r.height) r = el.getBoundingClientRect();
            if (!r.width || !r.height) return null;
            return {
                left: r.left - origin.left, top: r.top - origin.top,
                right: r.right - origin.left, bottom: r.bottom - origin.top,
                width: r.width, height: r.height
            };
        }

        function ribbonBox(selector, origin) {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) return null;
            return {
                left: r.left - origin.left, top: r.top - origin.top,
                right: r.right - origin.left, bottom: r.bottom - origin.top,
                width: r.width, height: r.height
            };
        }

        /* Width of a phrase in the script face, before it is on the page.
           Curves are sized to their words rather than the other way round, so
           a phrase fills its arc instead of trailing off along a flat run. */
        function ribbonTextWidth(text, size) {
            const ctx = ribbonTextWidth._ctx
                || (ribbonTextWidth._ctx = document.createElement('canvas').getContext('2d'));
            ctx.font = size + "px 'BCS Script', 'Snell Roundhand', cursive";
            return ctx.measureText(text).width;
        }

        /* Fragment list + the curve each one rides. Order is reading order,
           which is also the order the pen writes them in. */
        function ribbonGeometry(origin) {
            const hero  = ribbonGlyphBox('#numHero', origin);
            const pf    = ribbonGlyphBox('#numPF', origin);
            const wl    = ribbonGlyphBox('#numWlRatio', origin);
            const edge  = ribbonGlyphBox('#numEdge', origin);
            const trust = ribbonGlyphBox('.numbers-trust', origin);
            const pill  = ribbonBox('.idx-sim-eyebrow', origin);
            if (!hero || !pf || !wl || !edge || !trust || !pill) return null;

            const W  = origin.width;
            const fs = Math.max(27, Math.min(45, W * 0.027));
            const n  = v => Math.round(v * 10) / 10;
            const since = _ribbonDate ? 'Since ' + _ribbonDate : 'Since our first alert';

            /* A baseline sits under the glyphs, and a script face carries most
               of its weight above that baseline, so every curve is placed to
               centre the ink of the words on the ink of what they annotate —
               not to centre one line box on another. */
            const statMid = wl.top + wl.height * 0.41 + fs * 0.28;

            /* 1 — the entry. In from the top-left, dipping down and flattening
                  into the left flank of the headline count. The dip is scaled
                  to the run available: on a narrower viewport there is less
                  room to the left of the count, and a fixed drop would stand
                  the words up on end. */
            const leadText = since + ' we have delivered';
            const aX1 = hero.left - 16;
            const aY1 = hero.top + hero.height * 0.58;
            const aX0 = Math.max(10, aX1 - Math.max(360, ribbonTextWidth(leadText, fs) * 1.18));
            /* This is the tightest run on the page — the count is centred, so
               the phrase only has the left margin to work with, and it sets the
               size for the whole sentence. Dipping harder is the only way to
               lengthen the curve here, so take every pixel above the count. */
            const aDip = Math.max(60, Math.min(240, (aX1 - aX0) * 0.5));
            const aY0 = Math.max(fs * 1.25, aY1 - aDip);

            /* 2 — the shoulder. Leaves the right of the count level, then
                  turns hard down and lands beside the per-signal edge it
                  introduces. Both ends are pinned to the layout, so the shape
                  is set by the radius: about 105 degrees of turn takes the
                  words from horizontal at the count to just past vertical at
                  the stat, with the small curl back that a hand would make. */
            const shoulderText = 'signals while maintaining a';
            const bX0 = hero.right + 14;
            const bY0 = hero.top + hero.height * 0.55;
            const bX1 = Math.min(W - 18, edge.right + 26);
            const bY1 = statMid;

            /* 3 and 4 — the two gaps in the stat row. The gesture runs right
                  to left here, so the words are laid out to be read that way
                  and the pen writes them from the right. Each word still sits
                  upright: only the order is mirrored, never the glyphs. */
            const cX0 = wl.right + 18,   cX1 = edge.left - 18;
            const dX0 = pf.right + 18,   dX1 = wl.left  - 18;

            /* 5 — the tail. Leaves the underside of the profit factor heading
                  down and to the LEFT, bellies out, then comes back round and
                  levels into the Risk Simulator pill. The curve doubles back
                  on itself, which is why the reveal rides the path rather than
                  sweeping across x. */
            const tailText = 'check out the results here at the';
            const eX1 = pill.left - 16;
            const eY1 = pill.top + pill.height * 0.60;
            const eX0 = pf.left - 20;
            const eY0 = pf.bottom + 16;
            const tailDx = eX1 - eX0;
            const tailDy = eY1 - eY0;
            /* Belly: pulled left of the start by a share of the drop. Deeper
               belly = longer curve, so the phrase keeps its size on a short run. */
            const tailBelly = Math.max(70, Math.min(0.46 * tailDy, eX0 - 24));

            /* radius as a share of the chord: 0.71 turns 90 degrees, 0.63 turns
               about 105, smaller is tighter. Below 0.5 the arc is impossible. */
            const arc = (x0, y0, x1, y1, sweep, ratio) => {
                const r = Math.hypot(x1 - x0, y1 - y0) * ratio;
                return 'M ' + n(x0) + ' ' + n(y0)
                     + ' A ' + n(r) + ' ' + n(r) + ' 0 0 ' + sweep + ' ' + n(x1) + ' ' + n(y1);
            };

            return [
                {
                    text: leadText, anchor: 'end', offset: 1, size: fs,
                    d: 'M ' + n(aX0) + ' ' + n(aY0)
                     + ' C ' + n(aX0 + (aX1 - aX0) * 0.22) + ' ' + n(aY0 + (aY1 - aY0) * 0.74)
                     + ', '  + n(aX0 + (aX1 - aX0) * 0.62) + ' ' + n(aY1 - 6)
                     + ', '  + n(aX1) + ' ' + n(aY1)
                },
                {
                    text: shoulderText, anchor: 'start', offset: 0.02, size: fs,
                    d: arc(bX0, bY0, bX1, bY1, 1, 0.63)
                },
                {
                    text: 'a to leading', anchor: 'middle', offset: 0.5, size: fs, rtl: true,
                    d: 'M ' + n(cX0) + ' ' + n(statMid + 7)
                     + ' C ' + n(cX0 + (cX1 - cX0) * 0.3) + ' ' + n(statMid - 7)
                     + ', '  + n(cX0 + (cX1 - cX0) * 0.7) + ' ' + n(statMid - 7)
                     + ', '  + n(cX1) + ' ' + n(statMid + 7)
                },
                {
                    text: 'a in resulting', anchor: 'middle', offset: 0.5, size: fs, rtl: true,
                    d: 'M ' + n(dX0) + ' ' + n(statMid + 7)
                     + ' C ' + n(dX0 + (dX1 - dX0) * 0.3) + ' ' + n(statMid - 7)
                     + ', '  + n(dX0 + (dX1 - dX0) * 0.7) + ' ' + n(statMid - 7)
                     + ', '  + n(dX1) + ' ' + n(statMid + 7)
                },
                {
                    text: tailText, anchor: 'end', offset: 0.99, size: fs,
                    d: 'M ' + n(eX0) + ' ' + n(eY0)
                     + ' C ' + n(eX0 - tailBelly) + ' ' + n(eY0 + tailDy * 0.62)
                     + ', '  + n(eX1 - tailDx * 0.52) + ' ' + n(eY1)
                     + ', '  + n(eX1) + ' ' + n(eY1)
                }
            ];
        }

        /* Fingerprint of everything the geometry depends on. Cheap to compute,
           and it catches the reveal transform landing, the count-up settling
           and the script font swapping in — none of which fire a resize. */
        function ribbonSignature() {
            const parts = [window.innerWidth];
            ['#numHero', '#numPF', '#numWlRatio', '#numEdge', '.idx-sim-eyebrow'].forEach(sel => {
                const el = document.querySelector(sel);
                if (!el) { parts.push('x'); return; }
                const r = el.getBoundingClientRect();
                parts.push(Math.round(r.top) + ':' + Math.round(r.width));
            });
            const hero = document.getElementById('numHero');
            parts.push(hero ? hero.textContent : '');
            return parts.join('|');
        }

        function buildRibbon() {
            const wrap    = document.getElementById('numRibbon');
            const svg     = document.getElementById('numRibbonSvg');
            const section = document.querySelector('.numbers-section');
            const pillEl  = document.querySelector('.idx-sim-eyebrow');
            if (!wrap || !svg || !section || !pillEl) return;

            if (window.innerWidth < RIBBON_MIN_WIDTH) {
                _ribbonFrags = [];
                _ribbonSig = '';
                wrap.classList.remove('is-ready');
                return;
            }

            const sect = section.getBoundingClientRect();
            const pill = pillEl.getBoundingClientRect();
            const W = Math.round(sect.width);
            const H = Math.round(pill.bottom - sect.top + 10);
            if (W <= 0 || H <= 0) return;

            const geo = ribbonGeometry({ left: sect.left, top: sect.top, width: W });
            if (!geo) return;

            wrap.style.height = H + 'px';
            svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

            const NS = 'http://www.w3.org/2000/svg';
            const XLINK = 'http://www.w3.org/1999/xlink';
            svg.textContent = '';
            const defs = document.createElementNS(NS, 'defs');
            svg.appendChild(defs);
            _ribbonFrags = [];

            const built = geo.map((frag, i) => {
                const pathId = 'nrbPath' + i;
                const maskId = 'nrbMask' + i;

                const path = document.createElementNS(NS, 'path');
                path.setAttribute('id', pathId);
                path.setAttribute('d', frag.d);
                path.setAttribute('fill', 'none');
                defs.appendChild(path);

                /* The reveal is a fat stroke of the same curve, used as a mask
                   and grown with stroke-dasharray. It travels the path itself,
                   so it stays in pen order even where the curve doubles back
                   on itself — which a left-to-right rectangle wipe cannot do. */
                const mask = document.createElementNS(NS, 'mask');
                mask.setAttribute('id', maskId);
                mask.setAttribute('maskUnits', 'userSpaceOnUse');
                mask.setAttribute('x', '-300');
                mask.setAttribute('y', '-300');
                mask.setAttribute('width', (W + 600).toFixed(0));
                mask.setAttribute('height', (H + 600).toFixed(0));
                const brush = document.createElementNS(NS, 'path');
                brush.setAttribute('d', frag.d);
                brush.setAttribute('fill', 'none');
                brush.setAttribute('stroke', '#fff');
                brush.setAttribute('stroke-linecap', 'butt');
                mask.appendChild(brush);
                defs.appendChild(mask);

                const text = document.createElementNS(NS, 'text');
                text.setAttribute('class', 'nrb-text');
                text.setAttribute('font-size', frag.size.toFixed(1));
                text.setAttribute('text-anchor', frag.anchor);
                text.setAttribute('mask', 'url(#' + maskId + ')');
                const tp = document.createElementNS(NS, 'textPath');
                tp.setAttribute('href', '#' + pathId);
                tp.setAttributeNS(XLINK, 'xlink:href', '#' + pathId);
                tp.setAttribute('startOffset', (frag.offset * 100) + '%');
                tp.textContent = frag.text;
                text.appendChild(tp);
                svg.appendChild(text);

                return { frag, brush, text, tp, len: path.getTotalLength() };
            });

            /* One hand wrote this sentence, so it is one size the whole way.
               A phrase must never run off the end of its own curve, and the
               tightest curve on the page is always the opening one — the count
               is centred, so that phrase only has the left margin to run in.
               Rather than let the fit shrink that fragment alone and leave it
               visibly smaller than its neighbours, find the worst fit and let
               it set the size for all five. */
            let scale = 1;
            built.forEach(b => {
                const textLen = b.tp.getComputedTextLength();
                if (textLen > 0 && b.len > 0) scale = Math.min(scale, (b.len * 0.96) / textLen);
            });
            const size = Math.max(13, geo[0].size * Math.min(1, scale));

            built.forEach(b => {
                b.text.setAttribute('font-size', size.toFixed(1));
                /* The brush has to clear ascenders and descenders on both
                   sides of the baseline it rides. */
                b.brush.setAttribute('stroke-width', (size * 3.2).toFixed(1));
                _ribbonFrags.push({
                    brush: b.brush,
                    len: b.len,
                    rtl: !!b.frag.rtl,
                    weight: Math.max(1, b.tp.getComputedTextLength())
                });
            });

            _ribbonSig = ribbonSignature();
            drawRibbon();
            wrap.classList.add('is-ready');
        }

        /* Scroll position → 0..1. The sentence finishes writing exactly as the
           Risk Simulator pill it runs into reaches the lower third of the view. */
        function ribbonProgress() {
            if (reduceMotion) return 1;
            const wrap = document.getElementById('numRibbon');
            if (!wrap) return 0;
            const r = wrap.getBoundingClientRect();
            const vh = window.innerHeight || 1;
            const start = vh * 0.86;
            const end   = vh * 0.72 - r.height;
            if (start <= end) return 1;
            return Math.max(0, Math.min(1, (start - r.top) / (start - end)));
        }

        function drawRibbon() {
            if (!_ribbonFrags.length) return;
            const p = ribbonProgress();
            let total = 0;
            _ribbonFrags.forEach(f => { total += f.weight; });
            let acc = 0;
            _ribbonFrags.forEach(f => {
                const from = acc / total;
                const to   = (acc + f.weight) / total;
                acc += f.weight;
                const local = Math.max(0, Math.min(1, (p - from) / (to - from)));
                const drawn = f.len * local;
                /* Forward: draw the first `drawn` units. Reverse (the stat row,
                   which reads right to left): hold back the first gap, then
                   draw to the end, so the pen moves the way the eye does. */
                f.brush.setAttribute('stroke-dasharray', f.rtl
                    ? '0 ' + (f.len - drawn).toFixed(1) + ' ' + f.len.toFixed(1)
                    : drawn.toFixed(1) + ' ' + f.len.toFixed(1));
            });
        }

        function scheduleRibbonLayout() {
            cancelAnimationFrame(_ribbonLayoutFrame);
            _ribbonLayoutFrame = requestAnimationFrame(buildRibbon);
            /* The count-up runs for about a second; catch the final width. */
            clearTimeout(_ribbonSettleTimer);
            _ribbonSettleTimer = setTimeout(buildRibbon, 1400);
        }

        function ribbonTick() {
            _ribbonDrawFrame = 0;
            const wrap = document.getElementById('numRibbon');
            if (!wrap) return;
            const r = wrap.getBoundingClientRect();
            const vh = window.innerHeight || 1;
            if (r.bottom < -vh || r.top > vh * 1.6) return;   /* far away — nothing to do */

            /* Rebuild if anything the geometry sits on has moved. Throttled,
               because it reads layout. */
            const now = performance.now();
            if (now - _ribbonSigAt > 220) {
                _ribbonSigAt = now;
                if (ribbonSignature() !== _ribbonSig) { buildRibbon(); return; }
            }
            drawRibbon();
        }

        function onRibbonScroll() {
            if (_ribbonDrawFrame) return;
            _ribbonDrawFrame = requestAnimationFrame(ribbonTick);
        }

        /* The headline count includes open signals, which anon callers cannot
           read directly, so the first-signal date comes from the same kind of
           security-definer RPC. Never write the date into the markup — it is a
           label computed from the data. */
        async function fetchFirstSignalAt() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb.rpc('bcs_signals_first_at');
                if (error) throw error;
                return data || null;
            } catch (err) {
                console.warn('[BCS Home] first signal date unavailable', err);
                return null;
            }
        }

        function initRibbon() {
            if (!document.getElementById('numRibbon')) return;

            window.addEventListener('scroll', onRibbonScroll, { passive: true });
            window.addEventListener('resize', () => {
                clearTimeout(window.__bcsRibbonResize);
                /* scheduleRibbonLayout, not buildRibbon: a resize event can
                   arrive before the new layout has settled, and the settle
                   pass is what catches that. Without it a resize that is never
                   followed by a scroll leaves the ribbon on stale geometry. */
                window.__bcsRibbonResize = setTimeout(scheduleRibbonLayout, 160);
            });

            buildRibbon();
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(scheduleRibbonLayout).catch(() => {});
            }

            fetchFirstSignalAt().then(iso => {
                if (!iso) return;
                const d = new Date(iso);
                if (isNaN(d.getTime())) return;
                _ribbonDate = d.toLocaleDateString('en-US', {
                    month: 'long', year: 'numeric', timeZone: 'UTC'
                });
                scheduleRibbonLayout();
            });
        }
        initRibbon();

        /* ---- Render: "What Would You Do?" closed-signal audit.
               Uses only live closed rows with signal timestamps at/after
               10:00 AM ET. Fallback rows are intentionally not shown here. ---- */
        const auditState = {
            cases: [],
            index: 0,
            revealed: false,
            selected: null,
            hasInteracted: false
        };
        const AUDIT_SESSION_KEY = 'bcs_home_audit_cases_v1';
        const AUDIT_COPY = {
            take: "You chose to act. Here's how the logged trade resolved.",
            wait: "Waiting changes your fill. Here's the logged result.",
            skip: "Skipping is valid. Here's what the setup did."
        };
        function auditEl(id) {
            return document.getElementById(id);
        }
        function setAuditText(id, value) {
            const el = auditEl(id);
            if (el) el.textContent = value;
        }
        function isAuditEligible(row) {
            const minutes = etMinutes(row.timestamp);
            return minutes != null && minutes >= 10 * 60;
        }
        function auditStorage() {
            try {
                return window.sessionStorage || null;
            } catch (err) {
                return null;
            }
        }
        function auditRowKey(row) {
            if (!row) return '';
            if (row.id != null) return 'id:' + String(row.id);
            return [
                'row',
                row.stock,
                row.contract_type,
                row.strike,
                row.expiration,
                row.timestamp,
                row.closed_at
            ].map(value => String(value == null ? '' : value)).join('|');
        }
        function readAuditSessionKeys() {
            const storage = auditStorage();
            if (!storage) return [];
            try {
                const parsed = JSON.parse(storage.getItem(AUDIT_SESSION_KEY) || '[]');
                return Array.isArray(parsed)
                    ? parsed.map(key => String(key)).filter(Boolean)
                    : [];
            } catch (err) {
                storage.removeItem(AUDIT_SESSION_KEY);
                return [];
            }
        }
        function writeAuditSessionKeys(keys) {
            const storage = auditStorage();
            if (!storage) return;
            if (!keys.length) {
                storage.removeItem(AUDIT_SESSION_KEY);
                return;
            }
            storage.setItem(AUDIT_SESSION_KEY, JSON.stringify(keys));
        }
        function shuffledRows(rows) {
            const copy = rows.slice();
            for (let i = copy.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
        }
        function pickSessionAuditCases(rows, excludeRows = [], count = 5) {
            const eligible = rows.filter(isAuditEligible);
            if (!eligible.length) {
                return [];
            }

            const byKey = new Map();
            eligible.forEach(row => {
                const key = auditRowKey(row);
                if (key && !byKey.has(key)) byKey.set(key, row);
            });

            const storedRows = readAuditSessionKeys()
                .map(key => byKey.get(key))
                .filter(Boolean);
            const targetCount = Math.min(count, eligible.length);
            if (storedRows.length >= targetCount) {
                return storedRows.slice(0, targetCount);
            }

            const selected = storedRows.slice();
            const selectedKeys = new Set(selected.map(auditRowKey));
            const excludedKeys = new Set(excludeRows.map(auditRowKey).filter(Boolean));
            const candidates = eligible.filter(row => {
                const key = auditRowKey(row);
                return key && !selectedKeys.has(key) && !excludedKeys.has(key);
            });
            const fallbackCandidates = eligible.filter(row => {
                const key = auditRowKey(row);
                return key && !selectedKeys.has(key) && excludedKeys.has(key);
            });

            [...shuffledRows(candidates), ...shuffledRows(fallbackCandidates)].some(row => {
                selected.push(row);
                selectedKeys.add(auditRowKey(row));
                return selected.length >= targetCount;
            });

            writeAuditSessionKeys(selected.map(auditRowKey));
            return selected;
        }
        function buildSetupText(row) {
            if (row.signal_title) return row.signal_title;
            const dir = (row.contract_type || 'Call').toUpperCase();
            return `${row.stock || 'This ticker'} ${dir} setup logged after 10:00 AM ET. Review the contract, entry, and context before seeing the result.`;
        }
        function renderAuditVisibility(hasCases) {
            const empty = auditEl('auditEmpty');
            const experience = auditEl('auditExperience');
            if (empty) empty.hidden = hasCases;
            if (experience) experience.hidden = !hasCases;
        }
        function renderAuditCase() {
            const row = auditState.cases[auditState.index];
            renderAuditVisibility(Boolean(row));
            if (!row) return;

            const dir = row.contract_type || 'Call';
            const isCall = dir.toLowerCase() === 'call';
            const exit = chooseExit(row);
            const pnl = stockPnl(row);
            const closedAt = chooseClosedAt(row);
            const outcome = auditEl('auditOutcome');
            const resultEl = auditEl('auditResult');
            const nextBtn = auditEl('auditNextCase');

            setAuditText('auditCaseCount', `Case ${auditState.index + 1} of ${auditState.cases.length}`);
            setAuditText('auditSignalTime', `Signal sent ${formatEtTime(row.timestamp)}`);
            setAuditText('auditTicker', row.stock || '—');
            setAuditText('auditSetupText', buildSetupText(row));
            setAuditText('auditEntry', fmtMoney(row.price));
            setAuditText('auditStrike', row.strike != null ? '$' + Number(row.strike).toFixed(2) : '—');
            setAuditText('auditExpiry', row.expiration || '—');
            setAuditText('auditPremium', fmtMoney(row.premium));
            setAuditText('auditVwap', fmtMoney(row.vwap));
            setAuditText('auditMfi', fmtMetric(row.mfi, 1));
            setAuditText('auditVolume', fmtVolume(row.volume));
            setAuditText('auditExit', fmtMoney(exit));
            setAuditText('auditClosed', closedAt ? formatEtTime(closedAt) : 'Recently closed');
            setAuditText('auditReason', row.exit_reason || 'Trade closed.');
            setAuditText('auditChoiceCopy', auditState.revealed && auditState.selected
                ? AUDIT_COPY[auditState.selected]
                : 'Make your decision first.');

            const dirEl = auditEl('auditDir');
            if (dirEl) {
                dirEl.textContent = isCall ? 'CALL' : 'PUT';
                dirEl.classList.toggle('call', isCall);
                dirEl.classList.toggle('put', !isCall);
            }

            if (resultEl) {
                resultEl.innerHTML = `${escapeHtml(fmtPnl(pnl))} <span>stock movement</span>`;
                resultEl.classList.toggle('win', auditState.revealed && pnl != null && pnl >= 0);
                resultEl.classList.toggle('loss', auditState.revealed && pnl != null && pnl < 0);
                if (!auditState.revealed) {
                    resultEl.innerHTML = '— <span>stock movement</span>';
                    resultEl.classList.remove('win', 'loss');
                }
            }
            if (outcome) outcome.classList.toggle('is-locked', !auditState.revealed);

            document.querySelectorAll('[data-audit-choice]').forEach((button) => {
                const isActive = auditState.revealed && button.dataset.auditChoice === auditState.selected;
                button.classList.toggle('active', isActive);
                button.disabled = auditState.revealed;
            });

            if (nextBtn) {
                nextBtn.disabled = !auditState.revealed;
                nextBtn.textContent = !auditState.revealed
                    ? 'Choose first'
                    : (auditState.index === auditState.cases.length - 1 ? 'See Full Track Record' : 'Next Case');
            }
        }
        function renderAuditCases(rows, options = {}) {
            if (options.preserveActive && auditState.hasInteracted) return;
            const excludeRows = Array.isArray(options.excludeRows) ? options.excludeRows : [];
            auditState.cases = pickSessionAuditCases(rows, excludeRows, 5);
            auditState.index = 0;
            auditState.revealed = false;
            auditState.selected = null;
            renderAuditCase();
        }
        function setupAuditEvents() {
            const choices = auditEl('auditChoices');
            const nextBtn = auditEl('auditNextCase');
            if (choices) {
                choices.addEventListener('click', (event) => {
                    const button = event.target.closest('[data-audit-choice]');
                    if (!button || auditState.revealed) return;
                    auditState.selected = button.dataset.auditChoice;
                    auditState.revealed = true;
                    auditState.hasInteracted = true;
                    renderAuditCase();
                });
            }
            if (nextBtn) {
                nextBtn.addEventListener('click', () => {
                    if (!auditState.revealed) return;
                    auditState.hasInteracted = true;
                    if (auditState.index >= auditState.cases.length - 1) {
                        window.location.href = 'track-record';
                        return;
                    }
                    auditState.index += 1;
                    auditState.revealed = false;
                    auditState.selected = null;
                    renderAuditCase();
                });
            }
        }
        setupAuditEvents();

        /* ---- Boot.
               Renders once on load, then re-fetches every 90s so the page stays
               dynamic — as new signals close, the stats / tape / rotator update
               without a hard reload. ---- */
        async function loadAndRender(firstRun) {
            const [result, stats] = await Promise.all([
                fetchClosed(),
                fetchMarketingStats()
            ]);
            const { rows } = result;
            renderTapeStrip(rows.slice(0, 24));
            renderStats(stats);
            renderAuditCases(result.isLive ? rows : [], {
                preserveActive: !firstRun,
            });
        }
        loadAndRender(true);
        setInterval(() => loadAndRender(false), 90 * 1000);

// Risk Simulator — receipt + equity-chart modeled replay of resolved signals
// (getSupabase import shared with the section above)
        import { runReplay, normalizeSignals, filterReplayTradesByTicker } from '/assets/js/bcs-replay.mjs';

        const RMIN = 1, RMAX = 100000, RSTEPS = 1000, CUSTOM_CAP = 10000000;
        let _simTrades = [];
        let _simReady  = false;
        let _exitMode  = 'actual';
        let _timeframe = 'ALL';
        let _ticker    = 'ALL';
        let _lastAccount = 10000;

        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const isTouchSim = matchMedia('(hover: none) and (pointer: coarse)').matches;
        const simEl  = id => document.getElementById(id);
        const money  = n => '$' + Math.round(n).toLocaleString();
        const setText = (sel, t) => simReceipt.querySelectorAll(sel).forEach(e => e.textContent = t);

        /* ---------------- receipt ---------------- */
        const simReceipt = simEl('simReceipt');
        const BARN = 18;
        const asciiBar = r => { const f = Math.max(0, Math.min(BARN, Math.round(r * BARN))); return '█'.repeat(f) + '░'.repeat(BARN - f); };
        let _recRaf = null;
        function tween(dur, f) {
            if (_recRaf) { cancelAnimationFrame(_recRaf); _recRaf = null; }
            if (reduce) { f(1); return; }
            const t0 = performance.now();
            (function s(n) {
                let p = Math.min(1, (n - t0) / dur); p = 1 - Math.pow(1 - p, 5);
                f(p);
                if (p < 1) { _recRaf = requestAnimationFrame(s); } else { _recRaf = null; }
            })(t0);
        }
        let _recCur = { end: 0, ret: 0, gain: 0 };

        function replayReceiptFx() {
            if (reduce) return;
            simReceipt.style.animation = 'none';
            void simReceipt.offsetHeight;
            simReceipt.style.animation = '';
            simReceipt.style.willChange = 'transform';
            const stamp = simReceipt.querySelector('.r-stamp');
            if (stamp) {
                stamp.style.animation = 'none';
                void stamp.offsetHeight;
                stamp.style.animation = '';
            }
            clearTimeout(simReceipt._wcT);
            simReceipt._wcT = setTimeout(() => { simReceipt.style.willChange = ''; }, 1200);
        }

        function renderReceipt(account, summary) {
            const total   = summary.accepted + summary.blocked;
            const ratio   = total ? summary.accepted / total : 0;
            const target  = {
                end:  summary.endingEquity,
                ret:  summary.totalReturn * 100,
                gain: summary.endingEquity - summary.startingEquity,
            };
            const from = { ..._recCur };
            setText('[data-acct]', money(account));
            setText('[data-acc]', summary.accepted + ' / ' + total);
            setText('[data-bar]', asciiBar(ratio));
            setText('[data-pct]', Math.round(ratio * 100) + '%');
            /* Color by sign — losses must not stay green from the static pos class */
            const retEl = simReceipt.querySelector('[data-ret]');
            const gainEl = simReceipt.querySelector('[data-gain]');
            const paintSign = (el, value) => {
                if (!el) return;
                el.classList.toggle('pos', value > 0);
                el.classList.toggle('neg', value < 0);
                if (value === 0) {
                    el.classList.remove('pos', 'neg');
                }
            };
            paintSign(retEl, target.ret);
            paintSign(gainEl, target.gain);
            tween(560, p => {
                const L = (a, b) => a + (b - a) * p;
                const gain = L(from.gain, target.gain);
                const ret  = L(from.ret,  target.ret);
                setText('[data-hero]', money(L(from.end, target.end)));
                setText('[data-ret]',  (ret >= 0 ? '+' : '') + ret.toFixed(1) + '%');
                setText('[data-gain]', (gain >= 0 ? '+' : '-') + '$' + Math.abs(Math.round(gain)).toLocaleString());
            });
            _recCur = target;
        }

        /* ---------------- chart ---------------- */
        // W/H track the chart box in CSS pixels and the SVG viewBox is kept in
        // sync, so preserveAspectRatio="none" maps 1:1 — circles stay round and
        // text stays crisp at every screen size (no mobile distortion).
        let W = 640, H = 300, _measW = 0, _measH = 0, _chartLocked = false;
        const padT = 34, padB = 28, padL = 42, padR = 14;
        const plotW = () => Math.max(1, W - padL - padR);
        const plotH = () => Math.max(1, H - padT - padB);
        const chartWrap = simEl('simChartWrap');
        const svgEl = simEl('simChart');
        const lineEl = simEl('simLine'), areaEl = simEl('simArea'), gridEl = simEl('simGrid'),
              baseEl = simEl('simBaseline'), baseTag = simEl('simBaseTag'), uwEl = simEl('simUwBand');
        const head = simEl('simHead'), endDot = simEl('simEndDot'), endPulse = simEl('simEndPulse');
        const trGroup = simEl('simTrGroup'), trDot = simEl('simTrDot'), trPill = simEl('simTrPill'), trText = simEl('simTrText');
        const crossEl = simEl('simCross'), hoverDot = simEl('simHoverDot'), tip = simEl('simTip'),
              tipEq = simEl('simTipEq'), tipI = simEl('simTipI');

        let EQ = [], PTS = [], N = 0, yAt = v => v, DUR = 2100, raf = null;

        // Match the SVG coordinate space to the rendered box so scaling is 1:1.
        // clientWidth/Height are integer layout pixels; a 2px hysteresis stops
        // iOS Safari from flip-flopping the viewBox on subpixel drift.
        function measure({ force = false } = {}) {
            if (isTouchSim && _chartLocked && !force) return false;
            const w = Math.max(220, chartWrap.clientWidth);
            const h = Math.max(150, chartWrap.clientHeight);
            if (!force && Math.abs(w - _measW) < 2 && Math.abs(h - _measH) < 2) return false;
            W = w; H = h; _measW = w; _measH = h;
            if (isTouchSim) _chartLocked = true;
            svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
            crossEl.setAttribute('y1', padT); crossEl.setAttribute('y2', H - padB);
            return true;
        }

        function syncChartPaint(account, { remeasure = true } = {}) {
            if (remeasure) measure();
            if (EQ.length) geometry(account);
        }

        /* ---------------- timeframe + date labels ---------------- */
        const toEpochLocal = v => { const p = Date.parse(String(v || '').trim().replace(' ', 'T')); return Number.isNaN(p) ? 0 : p; };
        const TF_DAYS = { '1W': 7, '1M': 30, '3M': 90, '6M': 180 };
        const MS_DAY = 86400000;

        // Window the resolved trades relative to the latest closed trade (the data
        // anchor), never wall-clock "now" — the record runs Mar–Jun 2026.
        function filterTrades() {
            const tickerTrades = filterReplayTradesByTicker(_simTrades, _ticker);
            if (_timeframe === 'ALL' || !tickerTrades.length) return tickerTrades;
            const days = TF_DAYS[_timeframe];
            if (!days) return tickerTrades;
            let anchor = 0;
            for (const t of tickerTrades) { const e = toEpochLocal(t.closed_at) || toEpochLocal(t.entry_at); if (e > anchor) anchor = e; }
            const cutoff = anchor - days * MS_DAY;
            return tickerTrades.filter(t => (toEpochLocal(t.entry_at) || toEpochLocal(t.closed_at)) >= cutoff);
        }

        const fmtMY = ms => new Date(ms).toLocaleString('en-US', { month: 'short', year: 'numeric' });
        const fmtMYShort = ms => { const d = new Date(ms); return d.toLocaleString('en-US', { month: 'short' }).toUpperCase() + " '" + String(d.getFullYear()).slice(-2); };

        // First entry / last close actually present in the windowed set. Labels are
        // derived from real data, never hardcoded — closing data starts Mar 2026.
        function dataSpan(trades) {
            let minE = Infinity, maxC = -Infinity;
            for (const t of trades) {
                const e = toEpochLocal(t.entry_at), c = toEpochLocal(t.closed_at) || e;
                if (e && e < minE) minE = e;
                if (c && c > maxC) maxC = c;
            }
            return { minE: Number.isFinite(minE) ? minE : null, maxC: Number.isFinite(maxC) ? maxC : null };
        }

        const EXIT_SCENARIO = {
            actual: 'resolved signals',
            tp1: 'winners exited at TP1',
            tp2: 'trades held for TP2',
            scaled: 'scaled 50 / 25 / 25',
        };
        const EXIT_FINE = {
            actual: 'BALANCED RISK, ACTUAL EXITS.',
            tp1: 'BALANCED RISK, MODELED TP1 EXITS.',
            tp2: 'BALANCED RISK, MODELED TP2 EXITS.',
            scaled: 'BALANCED RISK, MODELED SCALED EXITS.',
        };
        let _rangeStartLabel = '';

        function buildEquity(account, result) {
            // REAL per-signal equity from the replay. Prepend the starting account
            // so the curve begins on the baseline if the series omits index 0.
            const pts = result.equitySeries.map(p => p.equity);
            if (!pts.length || Math.abs(pts[0] - account) > 0.5) pts.unshift(account);
            return pts;
        }

        function xAt(i) { return padL + (N > 1 ? (i / (N - 1)) * plotW() : 0); }

        function geometry(account) {
            N = EQ.length;
            let mn = Math.min(...EQ), mx = Math.max(...EQ);
            const span = mx - mn || account * 0.02 || 1;
            const pad = span * 0.1;
            mn -= pad;
            mx += pad;
            const ph = plotH();
            yAt = v => padT + (1 - (v - mn) / (mx - mn)) * ph;
            PTS = EQ.map((v, i) => ({ x: xAt(i), y: yAt(v) }));
            const d = smooth(PTS);
            const floorY = H - padB;
            const rightX = W - padR;
            lineEl.setAttribute('d', d);
            areaEl.setAttribute('d', d + ' L ' + rightX + ' ' + floorY + ' L ' + padL + ' ' + floorY + ' Z');
            // running-peak underwater band + worst drawdown
            let peak = EQ[0], top = 'M ' + padL + ' ' + yAt(EQ[0]).toFixed(1), worstI = 0, worstDD = 0;
            for (let i = 0; i < N; i++) {
                if (EQ[i] > peak) peak = EQ[i];
                top += ' L ' + xAt(i).toFixed(1) + ' ' + yAt(peak).toFixed(1);
                const dd = EQ[i] / peak - 1; if (dd < worstDD) { worstDD = dd; worstI = i; }
            }
            let bot = ''; for (let i = N - 1; i >= 0; i--) { bot += ' L ' + xAt(i).toFixed(1) + ' ' + yAt(EQ[i]).toFixed(1); }
            uwEl.setAttribute('d', top + bot + ' Z');
            // trough marker (dot + pill label)
            const tx = xAt(worstI), ty = yAt(EQ[worstI]);
            trDot.setAttribute('cx', tx); trDot.setAttribute('cy', ty);
            const px = Math.min(Math.max(tx - 25, padL + 2), rightX - 52), py = Math.min(ty + 10, H - padB - 6);
            trPill.setAttribute('x', px); trPill.setAttribute('y', py);
            trText.setAttribute('x', px + 25); trText.setAttribute('y', py + 11.5);
            trText.textContent = (worstDD * 100).toFixed(1) + '%';
            // baseline + grid + y labels
            const by = yAt(account); baseEl.setAttribute('y1', by); baseEl.setAttribute('y2', by);
            baseEl.setAttribute('x1', padL); baseEl.setAttribute('x2', rightX);
            baseTag.setAttribute('x', padL + 3); baseTag.setAttribute('y', by - 4);
            gridEl.innerHTML = '';
            for (let g = 1; g <= 3; g++) {
                const gy = padT + (g / 4) * ph;
                const val = mn + (1 - (gy - padT) / ph) * (mx - mn);
                gridEl.innerHTML += '<line class="grid-line" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + rightX + '" y2="' + gy.toFixed(1) + '"/>'
                    + '<text class="y-label" x="' + (rightX - 2) + '" y="' + (gy - 3).toFixed(1) + '" text-anchor="end">' + money(val) + '</text>';
            }
            simEl('simAcctTitle').textContent = money(account);
            simEl('simAxStart').textContent = 'Start ' + money(account) + (_rangeStartLabel ? ' · ' + _rangeStartLabel : '');
            simEl('simAxCount').textContent = Math.max(0, N - 1) + ' signals';
            const last = PTS[N - 1]; [endDot, endPulse].forEach(c => { c.setAttribute('cx', last.x); c.setAttribute('cy', last.y); });
        }

        function smooth(pts) {
            let d = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
            for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, t = 0.11;
                d += ' C ' + (p1.x + (p2.x - p0.x) * t).toFixed(1) + ' ' + (p1.y + (p2.y - p0.y) * t).toFixed(1) + ' '
                    + (p2.x - (p3.x - p1.x) * t).toFixed(1) + ' ' + (p2.y - (p3.y - p1.y) * t).toFixed(1) + ' '
                    + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
            }
            return d;
        }

        function finalState() {
            if (raf) { cancelAnimationFrame(raf); raf = null; }
            lineEl.style.transition = 'none'; lineEl.style.strokeDasharray = 'none'; lineEl.style.strokeDashoffset = '0';
            areaEl.style.opacity = 1; head.style.opacity = 0; endDot.style.opacity = 1;
            uwEl.style.opacity = 1; trGroup.style.opacity = 1;
            simEl('simEndEq').textContent = money(EQ[N - 1]); simEl('simEndLabel').textContent = 'Ending Equity'; simEl('simEndLabel').classList.remove('live');
        }

        function replay() {
            if (raf) { cancelAnimationFrame(raf); raf = null; }
            if (reduce) { finalState(); return; }
            let len = 0; try { len = lineEl.getTotalLength(); } catch (e) {}
            if (!len) { finalState(); return; }
            lineEl.style.transition = 'none';
            lineEl.style.strokeDasharray = len; lineEl.style.strokeDashoffset = len;
            areaEl.style.opacity = 0; uwEl.style.opacity = 0; trGroup.style.opacity = 0; endDot.style.opacity = 0; head.style.opacity = 1;
            simEl('simEndLabel').textContent = 'Replaying'; simEl('simEndLabel').classList.add('live');
            const t0 = performance.now();
            (function step(now) {
                try {
                    let p = Math.min(1, (now - t0) / DUR); const e = 1 - Math.pow(1 - p, 3);
                    lineEl.style.strokeDashoffset = len * (1 - e);
                    areaEl.style.opacity = Math.min(1, e * 1.4);
                    const tip2 = lineEl.getPointAtLength(len * e);
                    head.setAttribute('transform', 'translate(' + tip2.x.toFixed(1) + ',' + tip2.y.toFixed(1) + ')'); head.style.opacity = 1;
                    const k = e * (N - 1), i0 = Math.floor(k), fr = k - i0, eqP = EQ[i0] + ((EQ[Math.min(i0 + 1, N - 1)] - EQ[i0]) * fr);
                    simEl('simEndEq').textContent = money(eqP);
                    if (p < 1) { raf = requestAnimationFrame(step); } else { finalState(); }
                } catch (err) { finalState(); }
            })(t0);
        }

        chartWrap.addEventListener('pointermove', e => {
            // Touch scroll on mobile fires pointermove; skip it — hover is mouse-only.
            if (!PTS.length || e.pointerType === 'touch') return;
            const r = chartWrap.getBoundingClientRect();
            const plotLeft = padL / W * r.width;
            const plotWidth = plotW() / W * r.width;
            let i = Math.round((e.clientX - r.left - plotLeft) / plotWidth * (N - 1));
            i = Math.max(0, Math.min(N - 1, i));
            const p = PTS[i];
            crossEl.setAttribute('x1', p.x); crossEl.setAttribute('x2', p.x); crossEl.style.opacity = 1;
            hoverDot.setAttribute('cx', p.x); hoverDot.setAttribute('cy', p.y); hoverDot.style.opacity = 1;
            tip.style.opacity = 1;
            const tipX = Math.max(plotLeft + 4, Math.min(p.x / W * r.width, r.width - 4));
            tip.style.left = tipX + 'px';
            tip.style.top = Math.max((padT / H) * r.height + 2, (p.y / H) * r.height) + 'px';
            tip.style.transform = tipX < plotLeft + 70 ? 'translate(0,-135%)'
                : tipX > r.width - 70 ? 'translate(-100%,-135%)' : 'translate(-50%,-135%)';
            tipEq.textContent = money(EQ[i]);
            tipI.textContent = i === 0 ? 'Starting balance' : 'After signal ' + i + ' of ' + (N - 1);
        });
        chartWrap.addEventListener('pointerleave', () => { crossEl.style.opacity = 0; hoverDot.style.opacity = 0; tip.style.opacity = 0; });
        simEl('simReplayBtn').addEventListener('click', replay);

        /* ---------------- slider ---------------- */
        const range = simEl('simRange'), sfill = simEl('simSliderFill'), shandle = simEl('simSliderHandle'), sval = simEl('simSliderVal');
        const sliderEl = range.closest('.sim-slider');
        const cChip = simEl('simCustomChip'), cInput = simEl('simCustomInput'),
              cGo = simEl('simCustomGo'), cCancel = simEl('simCustomCancel'),
              cPill = simEl('simCustomPill'), cPillVal = simEl('simCustomPillVal'), cReset = simEl('simCustomReset');
        let _customAccount = null;

        // Linear $1..$100k across RSTEPS handle positions, snapped to a clean
        // increment so the readout always reads like money (never $43,217).
        // Account size is a pure multiplier on the modeled replay — the engine
        // math is untouched, so any value (slider or custom) stays modeled.
        function niceRound(d) { const s = d < 500 ? 10 : d < 5000 ? 100 : d < 25000 ? 250 : 1000; return Math.max(RMIN, Math.round(d / s) * s); }
        function posToDollars(pos) { return niceRound(RMIN + (pos / RSTEPS) * (RMAX - RMIN)); }

        function paintSlider() {
            const pos = +range.value, pct = pos / RSTEPS * 100;
            sfill.style.width = pct + '%'; shandle.style.left = pct + '%'; sval.style.left = pct + '%';
            // nudge the readout inward at the extremes so a long value never clips the card edge
            sval.style.transform = pct > 88 ? 'translateX(-90%)' : pct < 12 ? 'translateX(-10%)' : 'translateX(-50%)';
            sliderEl.classList.toggle('is-max', pos >= RSTEPS && _customAccount == null);
            const acct = _customAccount != null ? _customAccount : posToDollars(pos);
            sval.textContent = money(acct);
            range.setAttribute('aria-valuetext', money(acct));
        }

        /* custom escape hatch: type any amount above the $100k ceiling */
        function openCustom() {
            sliderEl.classList.add('is-editing');
            cInput.value = _customAccount != null ? _customAccount.toLocaleString() : '';
            requestAnimationFrame(() => cInput.focus());
        }
        function closeCustom() { sliderEl.classList.remove('is-editing'); }
        function commitCustom() {
            const n = parseInt(String(cInput.value).replace(/[^0-9]/g, ''), 10);
            if (!n || n < RMIN) { closeCustom(); return; }
            _customAccount = Math.min(CUSTOM_CAP, n);
            range.value = RSTEPS;
            cPillVal.textContent = money(_customAccount);
            sliderEl.classList.remove('is-editing', 'is-max');
            sliderEl.classList.add('is-custom');
            paintSlider(); recomputeSim(true);
        }
        function resetCustom() {
            _customAccount = null;
            sliderEl.classList.remove('is-custom', 'is-editing');
            paintSlider(); recomputeSim(true);
        }

        /* ---------------- recompute ---------------- */
        function selectedAccount() { return _customAccount != null ? _customAccount : posToDollars(+range.value); }

        function recomputeSim(animate) {
            if (!_simReady) return;
            const account = selectedAccount();
            _lastAccount = account;
            const trades = filterTrades();

            // Date labels + scenario copy are derived from the windowed data set.
            const span = dataSpan(trades);
            _rangeStartLabel = span.minE ? fmtMY(span.minE) : '';
            const rangeEl = simReceipt.querySelector('[data-range]');
            if (rangeEl) rangeEl.textContent = (span.minE && span.maxC) ? (fmtMYShort(span.minE) + ' – ' + fmtMYShort(span.maxC)) : '—';
            const exitLine = simReceipt.querySelector('[data-exitline]');
            if (exitLine) exitLine.textContent = EXIT_FINE[_exitMode] || EXIT_FINE.actual;
            setText('[data-ticker]', _ticker === 'ALL' ? 'ALL 6' : _ticker + ' ONLY');
            const tickerScope = _ticker === 'ALL' ? 'all tickers' : _ticker + ' only';
            simEl('simScenario').textContent = ' · ' + tickerScope + ' · ' + (EXIT_SCENARIO[_exitMode] || EXIT_SCENARIO.actual);

            if (!trades.length) {
                // Window with no resolved trades: flat line at the account, honest counts.
                renderReceipt(account, runReplay([], { startingAccount: account, exitMode: _exitMode, contractPricing: true, timeDecay: true }).summary);
                EQ = [account, account];
                syncChartPaint(account);
                finalState();
                simEl('simAxCount').textContent = '0 signals';
                simEl('simEndEq').textContent = money(account);
                return;
            }
            // exitMode='actual' = the locked workbook behavior; the other models
            // are the hypothetical exit strategies the toggles select.
            const result = runReplay(trades, {
                startingAccount: account,
                exitMode: _exitMode,
                contractPricing: true,
                timeDecay: true,
            });
            renderReceipt(account, result.summary);
            EQ = buildEquity(account, result);
            syncChartPaint(account);
            if (animate && !reduce) {
                replayReceiptFx();
                requestAnimationFrame(() => requestAnimationFrame(replay));
            } else {
                finalState();
            }
        }

        let _simDebounce = null;
        function recomputeSimDebounced() {
            clearTimeout(_simDebounce);
            _simDebounce = setTimeout(() => recomputeSim(true), 140);
        }

        function bindSeg(segId, apply) {
            const seg = simEl(segId);
            if (!seg) return;
            apply(seg.value);
            seg.addEventListener('change', () => {
                apply(seg.value);
                recomputeSim(true);
            });
        }

        function setupSimulator() {
            _simReady = true;
            paintSlider();
            range.addEventListener('input', () => {
                if (_customAccount != null) { _customAccount = null; sliderEl.classList.remove('is-custom'); }
                paintSlider(); recomputeSimDebounced();
            });
            range.addEventListener('pointerdown', () => sliderEl.classList.add('is-dragging'));
            range.addEventListener('keydown', () => sliderEl.classList.add('is-dragging'));
            window.addEventListener('pointerup', () => sliderEl.classList.remove('is-dragging'));
            range.addEventListener('blur', () => sliderEl.classList.remove('is-dragging'));
            cChip.addEventListener('click', openCustom);
            cPill.addEventListener('click', openCustom);
            cReset.addEventListener('click', e => { e.stopPropagation(); resetCustom(); });
            cGo.addEventListener('click', commitCustom);
            cCancel.addEventListener('click', closeCustom);
            cInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitCustom(); } else if (e.key === 'Escape') { closeCustom(); } });
            cInput.addEventListener('input', () => { const d = cInput.value.replace(/[^0-9]/g, ''); cInput.value = d ? (+d).toLocaleString() : ''; });
            bindSeg('simTfSeg', v => { _timeframe = v; });
            bindSeg('simExitSeg', v => { _exitMode = v; });
            bindSeg('simTickerSeg', v => { _ticker = v; });

            // Desktop: re-measure on window resize. Touch: lock chart dims after first
            // paint and only unlock on orientationchange — visualViewport resize on iOS
            // fired continuously and geometry() + viewBox writes restarted the loop.
            let _rsz = null;
            const onResize = () => {
                clearTimeout(_rsz);
                _rsz = setTimeout(() => {
                    if (!N) return;
                    if (measure()) { geometry(_lastAccount); finalState(); }
                }, 200);
            };
            if (isTouchSim) {
                window.addEventListener('orientationchange', () => { _chartLocked = false; onResize(); }, { passive: true });
            } else {
                window.addEventListener('resize', onResize, { passive: true });
            }
        }

        /* Fetch ONLY resolved signals: status=Closed AND exit_reason is not null/empty.
           No limit — the replay needs the full history in chronological order. */
        async function fetchSimData() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb
                    .from('bcs_signals')
                    .select('stock, contract_type, strike, expiration, premium, price, tp1_price, tp2_price, exit_price, exit_reason, closed_at, timestamp, tp1_at, tp2_at')
                    .eq('status', 'Closed')
                    .not('exit_reason', 'is', null)
                    .neq('exit_reason', '')
                    .order('timestamp', { ascending: true });
                if (error) throw error;
                return data || [];
            } catch (err) {
                console.error('[BCS Sim] resolved signal fetch failed', err);
                return [];
            }
        }

        /* Load the resolved-signal dataset and recompute. Re-runs on an
           interval so a newly closed trade joins the model without a reload. */
        async function loadSimData(firstRun) {
            const rows = await fetchSimData();
            if (!rows.length && _simTrades.length) return; // keep prior data on a transient empty fetch
            _simTrades = normalizeSignals(rows);
            recomputeSim(firstRun);
        }

        setupSimulator();
        loadSimData(true);
        setInterval(() => loadSimData(false), 90 * 1000);

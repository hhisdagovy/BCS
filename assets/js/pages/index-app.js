// Closed signal data — fetch real Supabase rows
        import { snapshot } from '../public-snapshot.mjs';
        async function getSupabase() { return (await import('/src/lib/supabase-browser.js')).getSupabase(); }
        import { createHeroPlay, preparePlay } from './index-play.mjs?v=20261212-archive';
        import { aggregateModeledContractEdge, filterUsableModeledTrades, normalizeSignals } from '../bcs-replay.mjs';
        import { loadClosedSignals, resolvedSignals, formatReplayGain, replayPortfolio, replayWindow } from '../public-replay.mjs';

        function setStatText(id, text) {
            const el = document.getElementById(id);
            if (!el) return;
            el.textContent = text;
        }
        function chooseClosedAt(row) {
            return row.closed_at || row.tp2_at || row.tp1_at || row.timestamp || null;
        }
        function ordinalDate(iso) {
            const date = new Date(iso);
            if (isNaN(date.getTime())) return null;
            const parts = new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric'
            }).formatToParts(date);
            const get = type => parts.find(part => part.type === type)?.value;
            const day = Number(get('day'));
            const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th'
                : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th';
            return get('month') + ' ' + day + suffix + ', ' + get('year');
        }

        async function fetchMarketingStats(sb) {
            try {
                const { data, error } = await sb.rpc('bcs_signals_marketing_stats');
                if (error) throw error;
                return data || null;
            } catch (err) {
                console.warn('[BCS Home] marketing stats fetch failed', err);
                return null;
            }
        }

        function renderStats(stats, resolvedRows, trades, prepared) {
            const latestClosed = prepared ? Date.parse(prepared.latest) : resolvedRows.reduce((latest, row) =>
                Math.max(latest, Date.parse(chooseClosedAt(row)) || 0), 0);
            const through = latestClosed ? ' through ' + ordinalDate(latestClosed) : '';
            const headline = stats && stats.total_alerts != null
                ? Number(stats.total_alerts)
                : null;
            setStatText('numHero', headline != null && Number.isFinite(headline)
                ? Math.round(headline).toLocaleString() : '—');
            setStatText('numHeroScope', 'Every recorded signal, open and closed' + through + '.');

            const get = key =>
                (stats && stats[key] != null && Number.isFinite(Number(stats[key])))
                    ? Number(stats[key])
                    : null;
            const resolvedCount = get('resolved');
            const resolvedLabel = resolvedCount != null
                ? Math.round(resolvedCount).toLocaleString() + ' closed signals with a computable stock move' + through + '.'
                : 'closed signals with a computable stock move' + through + '.';
            const pf = get('profit_factor');
            const wl = get('win_loss_ratio');
            setStatText('numPF', pf == null ? '—' : pf.toFixed(2));
            setStatText('numPFScope', 'Includes ' + resolvedLabel);
            setStatText('numWlRatio', wl == null ? '—' : wl.toFixed(1) + '×');

            const edgeSummary = prepared?.edge ?? aggregateModeledContractEdge(trades);
            if (edgeSummary.edge == null) {
                setStatText('numEdge', '—');
                setStatText('numEdgeScope', 'Average modeled contract return. No priced closed signals' + through + '.');
            } else {
                setStatText('numEdge', (edgeSummary.edge >= 0 ? '+' : '')
                    + (edgeSummary.edge * 100).toFixed(2) + '%');
                setStatText('numEdgeScope', 'Average modeled contract return per priced closed signal. '
                    + edgeSummary.modeledCount.toLocaleString() + ' of '
                    + (prepared?.count ?? resolvedRows.length).toLocaleString() + ' resolved signals could be priced' + through + '.');
            }
        }

        const RMIN = 1, RMAX = 100000, RSTEPS = 1000, CUSTOM_CAP = 10000000;
        let _simTrades = null;
        let _exitMode  = 'actual';
        let _timeframe = '1M';
        let _ticker    = 'ALL';
        const simEl  = id => document.getElementById(id);
        const money  = n => '$' + Math.round(n).toLocaleString('en-US');
        const setText = (sel, t) => simReceipt.querySelectorAll(sel).forEach(e => e.textContent = t);

        /* ---------------- receipt ---------------- */
        const simReceipt = simEl('simReceipt');
        const BARN = 18;
        const asciiBar = r => { const f = Math.max(0, Math.min(BARN, Math.round(r * BARN))); return '█'.repeat(f) + '░'.repeat(BARN - f); };
        function renderReceipt(account, summary) {
            const total   = summary.accepted + summary.blocked;
            const ratio   = total ? summary.accepted / total : 0;
            const target  = {
                end:  summary.endingEquity,
                ret:  summary.totalReturn * 100,
                gain: summary.endingEquity - summary.startingEquity,
            };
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
            };
            paintSign(retEl, target.ret);
            paintSign(gainEl, target.gain);
            setText('[data-hero]', money(target.end));
            setText('[data-ret]', (target.ret > 0 ? '+' : '') + target.ret.toFixed(1) + '%');
            setText('[data-gain]', formatReplayGain(target.gain));
            setText('[data-drawdown]', pctLabel(summary.maxDrawdown));
            paintSign(simReceipt.querySelector('[data-drawdown]'), summary.maxDrawdown);
        }

        /* ---------------- timeframe + date labels ---------------- */
        const toEpochLocal = v => { const p = Date.parse(String(v || '').trim().replace(' ', 'T')); return Number.isNaN(p) ? 0 : p; };
        const MS_DAY = 86400000;

        const fmtMY = ms => new Date(ms).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'America/New_York' });
        const fmtMYShort = ms => fmtMY(ms).slice(0, 3).toUpperCase() + " '" + fmtMY(ms).slice(-2);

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
            actual: 'priced resolved signals',
            tp1: 'winners exited at TP1',
            tp2: 'trades held for TP2',
            scaled: 'scaled 50 / 25 / 25',
        };
        const EXIT_FINE = {
            actual: 'BALANCED RISK, RECORDED EXITS.',
            tp1: 'BALANCED RISK, MODELED TP1 EXITS.',
            tp2: 'BALANCED RISK, MODELED TP2 EXITS.',
            scaled: 'BALANCED RISK, MODELED SCALED EXITS.',
        };
        // One point per accepted signal. The x-axis follows entry order, not elapsed time.
        const chartWrap = simEl('simChartWrap'), svgEl = simEl('simChart');
        const grid = simEl('simGrid'), notes = simEl('simNotes'), dot = simEl('simEndDot');
        const levels = simEl('simLevels');
        const halo = simEl('simHalo'), beam = simEl('simBeam'), ring = simEl('simRing'), sweep = simEl('simSweep');
        const clip = simEl('simReveal'), inspect = simEl('simInspect'), tip = simEl('simTip');
        // Round two: three finishes of Levels, labelled A, B, C so the
        // pick is by letter. Same points, same scale, same numbers in
        // every variant. Only the light and the type change.
        const VARIANT_NOTES = {
            A: 'Levels exactly as you picked it, now with the full draw-in.',
            B: 'The line is the light source. Gold melts into the black, then one sweep of light crosses it.',
            C: 'Banknote hairlines cut into the gold, labelled levels strongest, ending number in Playfair.',
        };
        let plot = { left: 7, right: 0, top: 34, bottom: 0 };
        let variant = ['A', 'B', 'C'].includes(new URLSearchParams(location.search).get('chart'))
            ? new URLSearchParams(location.search).get('chart') : 'A';
        const motion = matchMedia('(prefers-reduced-motion: reduce)');
        const stage = simReceipt.parentElement;
        const fmtEntry = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
        const fmtMonth = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short' });
        const fmtYearMonth = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', year: '2-digit' });
        const pctLabel = n => (n * 100).toFixed(1) + '%';
        let accepted = [], points = [], frame = 0, series = [], replaySummary, width, height;

        function mark(parent, tag, attrs, label) {
            const el = document.createElementNS(svgEl.namespaceURI, tag);
            for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
            if (label) el.textContent = label;
            parent.append(el);
            return el;
        }

        function setPoint(el, p) {
            el.setAttribute('cx', p.x);
            el.setAttribute('cy', p.y);
        }

        function drawChart() {
            if (!series.length) return;
            width = chartWrap.clientWidth;
            height = chartWrap.clientHeight;
            svgEl.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
            const small = width < 560;
            const { startingEquity, peakEquity, lowestEquity, maxDrawdown, endingEquity } = replaySummary;
            const last = series.length - 1;
            grid.replaceChildren();
            notes.replaceChildren();
            levels.replaceChildren();
            const endText = money(endingEquity);
            const endLabel = mark(notes, 'text', {
                class: 'end-value' + (variant === 'B' ? ' big' : variant === 'C' ? ' serif' : ''),
                'text-anchor': 'end'
            }, endText);
            const rail = Math.max(small ? 58 : 78, variant === 'B' ? (small ? 76 : 104) : 0,
                Math.ceil(endLabel.getComputedTextLength()) + 14);
            const left = 7, right = width - rail - 9;
            const top = 34, bottom = height - 56;
            // Reserve at least 10% of initial capital so a small move cannot fill the plot.
            const span = peakEquity - lowestEquity;
            const extent = Math.max(span, startingEquity * .1, 1);
            const ceiling = peakEquity + (extent - span) / 2;
            const x = i => left + (right - left) * i / (last || 1);
            const y = v => top + (bottom - top) * (ceiling - v) / extent;
            points = series.map((p, i) => ({ x: x(i), y: y(p.equity) }));
            const baseline = simEl('simBaseline');
            baseline.setAttribute('x1', left);
            baseline.setAttribute('x2', right);
            baseline.setAttribute('y1', y(startingEquity));
            baseline.setAttribute('y2', y(startingEquity));
            const endY = y(endingEquity);
            endLabel.setAttribute('x', width - 5);
            endLabel.setAttribute('y', endY + (variant === 'A' ? 4 : 7));
            plot = { left, right, top, bottom };
            sweep.setAttribute('y', top);
            sweep.setAttribute('height', bottom - top);
            beam.setAttribute('width', variant === 'B' ? 28 : 18);
            if (variant === 'B' && last) {
                const ret = endingEquity / startingEquity - 1;
                mark(notes, 'text', {
                    class: 'end-return', x: width - 5, y: endY + 28, 'text-anchor': 'end'
                }, (ret > 0 ? '+' : '') + pctLabel(ret) + ' total');
            }
            beam.setAttribute('y', top);
            beam.setAttribute('height', bottom - top);
            if (last) {
                const interval = extent / Math.max(4, Math.floor((bottom - top) / 38));
                const unit = 10 ** Math.floor(Math.log10(interval));
                const step = [1, 2, 2.5, 4, 5, 10].find(k => k * unit >= interval) * unit;
                const axis = n => n >= 1e6 && step >= 10000 ? '$' + +(n / 1e6).toFixed(2) + 'M' :
                    n >= 1000 && step >= 100 ? '$' + +(n / 1000).toFixed(1) + 'k' : money(n);
                // Five labelled levels, the dashboard rule: a strong
                // line inside the gold is a value on the axis. The
                // level lines themselves are drawn with the fill below.
                for (let i = 0; i < 5; i++) {
                    const gy = top + (bottom - top) * i / 4;
                    if (Math.abs(gy - endY) < (variant === 'A' ? 16 : 22)) continue;
                    mark(grid, 'text', {
                        class: 'axis-value', x: width - 5, y: gy + 4, 'text-anchor': 'end'
                    }, axis(ceiling - extent * i / 4));
                }
            }
            // Tick positions use the first included signal each month (or day on short windows).
            const dates = series.slice(1).map(p => new Date(toEpochLocal(p.entry_at)));
            const duration = dates.length ? dates.at(-1) - dates[0] : 0;
            const fmt = duration < 80 * MS_DAY ? fmtEntry : duration >= 334 * MS_DAY ? fmtYearMonth : fmtMonth;
            const ticks = new Map();
            dates.forEach((date, i) => {
                const label = fmt.format(date);
                if (!ticks.has(label)) ticks.set(label, x(i + 1));
            });
            const gap = fmt === fmtMonth ? 72 : 96;
            let nextX = left;
            const lastTick = [...ticks.values()].at(-1);
            for (const [label, tx] of ticks) {
                if (tx < nextX || (tx !== lastTick && tx > lastTick - gap)) continue;
                const center = Math.max(gap / 2, tx);
                if (variant !== 'B') mark(grid, 'line', {
                    class: 'vline', x1: tx, x2: tx, y1: top, y2: bottom
                });
                mark(grid, 'text', { x: center, y: height - 6, 'text-anchor': 'middle' }, label);
                nextX = center + gap;
            }
            if (!last) {
                const reason = replaySummary.blocked ? 'No signals fit this account and period.' : 'No priced signals in this period.';
                mark(grid, 'text', { x: width / 2, y: endY - 24, 'text-anchor': 'middle' }, reason);
            }
            // One point per accepted signal in every finish. The
            // reveal only ever uncovers points that exist.
            const line = points.map((p, i) =>
                (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('');
            simEl('simLine').setAttribute('d', line);
            simEl('simGlow').setAttribute('d', line);
            const fillShape = last
                ? line + 'L' + right.toFixed(2) + ' ' + bottom + 'L' + left + ' ' + bottom + 'Z' : '';
            simEl('simFill').setAttribute('d', fillShape);
            simEl('simFillClipPath').setAttribute('d', fillShape);
            if (last) {
                if (variant === 'C') {
                    // Engraved hairlines every 11px, bottom up so the
                    // cascade rises, skipping the labelled levels.
                    const labelled = [0, 1, 2, 3, 4].map(i => top + (bottom - top) * i / 4);
                    for (let gy = bottom - 6; gy > top + 2; gy -= 11) {
                        if (labelled.some(ly => Math.abs(ly - gy) < 4)) continue;
                        mark(levels, 'line', { class: 'engraved', x1: left, x2: right, y1: gy, y2: gy });
                    }
                }
                for (let i = 0; i < 5; i++) {
                    const gy = top + (bottom - top) * i / 4;
                    mark(levels, 'line', { class: 'level', x1: left, x2: right, y1: gy, y2: gy });
                }
            }
            // Peak and drawdown live in the numbers below. The chart just shows the line.
            inspect.max = last;
            inspect.disabled = !last;
            finalState();
            inspectPoint(last, document.activeElement === inspect);
        }

        function finalState() {
            cancelAnimationFrame(frame);
            frame = 0;
            clip.setAttribute('width', '100%');
            notes.style.opacity = 1;
            if (points.length) { setPoint(dot, points.at(-1)); setPoint(halo, points.at(-1)); }
            dot.style.opacity = points.length > 1 ? 1 : 0;
            halo.style.opacity = points.length > 1 ? 1 : 0;
            ring.style.opacity = 0;
            sweep.style.opacity = 0;
            stage.style.clipPath = '';
        }

        // The draw-in. The axis settles first, then the line draws
        // itself point by point with the gold following under it and
        // the levels cascading in, and the ending number lands with
        // one ring from the last point. B gets a single sweep of
        // light across the fill after it lands. Existing points
        // only, never an interpolated balance, and the easing is in
        // the clock, not in the data.
        function replay() {
            if (points.length < 2 || motion.matches) return;
            finalState();
            hideInspection();
            const started = performance.now();
            const duration = Math.min(1900, 950 + points.length * 4);
            const receiptHeight = simReceipt.offsetHeight;
            const cut = receiptHeight ? simReceipt.querySelector('.r-total').offsetTop / receiptHeight : 0;
            const header = receiptHeight ? (simReceipt.querySelector('.r-meta').offsetTop - 8) / receiptHeight : 0;
            notes.style.opacity = 0;
            grid.animate([{ opacity: 0 }, { opacity: 1 }],
                { duration: 650, easing: 'ease-out', fill: 'backwards' });
            simEl('simBaseline').animate([{ opacity: 0 }, { opacity: 1 }],
                { duration: 650, delay: 120, easing: 'ease-out', fill: 'backwards' });
            [...levels.children].forEach((el, i) => el.animate(
                [{ opacity: 0 }, { opacity: 1 }],
                { duration: 800, delay: 250 + i * (variant === 'C' ? 22 : 130), easing: 'ease-out', fill: 'backwards' }));
            let landed = false;
            function land() {
                landed = true;
                notes.style.opacity = 1;
                notes.animate(
                    [{ opacity: 0, transform: 'translateX(8px)' }, { opacity: 1, transform: 'translateX(0)' }],
                    { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' });
                const end = points.at(-1);
                setPoint(ring, end);
                ring.style.transformOrigin = end.x + 'px ' + end.y + 'px';
                ring.animate(
                    [{ transform: 'scale(.4)', opacity: .9 }, { transform: 'scale(2.6)', opacity: 0 }],
                    { duration: 850, easing: 'cubic-bezier(.22,1,.36,1)' });
                if (variant === 'B') {
                    sweep.animate([
                        { transform: 'translateX(' + (plot.left - 190) + 'px)', opacity: 0 },
                        { opacity: 1, offset: .15 },
                        { opacity: 1, offset: .8 },
                        { transform: 'translateX(' + plot.right + 'px)', opacity: 0 },
                    ], { duration: 1250, delay: 150, easing: 'cubic-bezier(.4,0,.2,1)' });
                }
            }
            function step(now) {
                const t = Math.max(0, (now - started) / duration);
                const c = Math.min(t, 1);
                const e = c < .5 ? 4 * c * c * c : 1 - ((-2 * c + 2) ** 3) / 2;
                const i = Math.floor(e * (points.length - 1));
                const p = points[i];
                clip.setAttribute('width', p.x + 2);
                setPoint(dot, p);
                setPoint(halo, p);
                let printing = false;
                if (receiptHeight) {
                    const printed = t < 1 ? header + (cut - header) * e : cut + (1 - cut) * (t - 1) * duration / 380;
                    stage.style.clipPath = 'inset(0 0 ' + Math.max(0, (1 - printed) * 100) + '% 0)';
                    printing = printed < 1;
                }
                if (t >= 1 && !landed) land();
                if (t < 1 || printing) frame = requestAnimationFrame(step);
                else {
                    // Keep the ring and sweep running: finalState would
                    // cut them off in the frame they start.
                    frame = 0;
                    clip.setAttribute('width', '100%');
                    setPoint(dot, points.at(-1));
                    setPoint(halo, points.at(-1));
                    stage.style.clipPath = '';
                }
            }
            step(started);
        }
        motion.addEventListener('change', () => { if (motion.matches && frame) finalState(); });

        function hideInspection() {
            tip.style.opacity = simEl('simCross').style.opacity = simEl('simHoverDot').style.opacity = 0;
            beam.style.opacity = 0;
        }
        function inspectPoint(i, show = true) {
            const point = points[i], sample = series[i];
            if (!point) return;
            const trade = accepted[i - 1];
            const label = trade ? fmtEntry.format(toEpochLocal(sample.entry_at)) + ' ET · '
                + trade.ticker + ' ' + trade.contract_type + ' · ' + i + ' / ' + accepted.length : 'Starting balance';
            const ret = series[0]?.equity ? sample.equity / series[0].equity - 1 : 0;
            const value = money(sample.equity) + (i ? ' · ' + (ret > 0 ? '+' : '') + pctLabel(ret) + ' total return' : '');
            inspect.value = i;
            inspect.setAttribute('aria-valuetext', label + ', ' + value);
            if (!show) return hideInspection();
            if (frame) finalState();
            const cross = simEl('simCross');
            cross.setAttribute('x1', point.x);
            cross.setAttribute('x2', point.x);
            cross.setAttribute('y1', 32);
            cross.setAttribute('y2', height - 45);
            beam.setAttribute('transform', 'translate(' + (point.x - (variant === 'B' ? 14 : 9)).toFixed(2) + ' 0)');
            beam.style.opacity = 1;
            setPoint(simEl('simHoverDot'), point);
            const eqEl = simEl('simTipEq');
            eqEl.textContent = value;
            eqEl.style.color = !i ? '' : ret > 0 ? '#74dca0' : ret < 0 ? '#f48b8b' : '';
            simEl('simTipI').textContent = label;
            tip.style.left = Math.max(0, Math.min(point.x - tip.offsetWidth / 2, width - tip.offsetWidth)) + 'px';
            tip.style.top = (point.y < 86 ? point.y + 14 : point.y - tip.offsetHeight - 14) + 'px';
            tip.style.opacity = cross.style.opacity = simEl('simHoverDot').style.opacity = 1;
        }
        // The transparent native range supports arrow keys, touch and assistive technology.
        function inspectPointer(e) {
            if (points.length < 2 || (frame && e.type === 'pointermove') || (e.pointerType === 'touch' && e.type === 'pointermove' && !e.buttons)) return;
            const fraction = (e.clientX - chartWrap.getBoundingClientRect().left - points[0].x) / (points.at(-1).x - points[0].x);
            inspectPoint(Math.round(Math.min(1, Math.max(0, fraction)) * +inspect.max));
        }
        inspect.addEventListener('input', () => inspectPoint(+inspect.value));
        inspect.addEventListener('focus', () => inspectPoint(+inspect.value));
        inspect.addEventListener('blur', hideInspection);
        chartWrap.addEventListener('pointerdown', e => {
            if (e.pointerType === 'touch') chartWrap.setPointerCapture(e.pointerId);
            inspectPointer(e);
        });
        chartWrap.addEventListener('pointermove', inspectPointer);
        document.addEventListener('pointerdown', e => { if (!chartWrap.contains(e.target)) hideInspection(); });
        chartWrap.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hideInspection(); });
        chartWrap.addEventListener('pointercancel', hideInspection);
        new ResizeObserver(() => {
            if (width !== chartWrap.clientWidth || height !== chartWrap.clientHeight) drawChart();
        }).observe(chartWrap);

        function setVariant(next, animate = true) {
            variant = next;
            chartWrap.dataset.variant = next;
            document.querySelectorAll('[data-sim-variant]').forEach(button =>
                button.setAttribute('aria-pressed', String(button.dataset.simVariant === next)));
            simEl('simVariantNote').textContent = VARIANT_NOTES[next];
            try {
                const url = new URL(location.href);
                url.searchParams.set('chart', next);
                history.replaceState(null, '', url);
            } catch { /* the pick still works without the address */ }
            hideInspection();
            if (series.length) drawChart();
            if (animate) replay();
        }
        document.querySelectorAll('[data-sim-variant]').forEach(button =>
            button.addEventListener('click', () => setVariant(button.dataset.simVariant)));
        simEl('simReplay').addEventListener('click', replay);
        setVariant(variant, false);

        /* ---------------- account size ---------------- */
        const range = simEl('simRange'), sfill = simEl('simSliderFill'), shandle = simEl('simSliderHandle');
        const sliderEl = range.closest('.sim-slider');
        const cInput = simEl('simCustomInput'), error = simEl('simCustomError');
        let _customAccount = null;

        // Linear $1..$100k across RSTEPS handle positions, snapped to a clean
        // increment so the readout always reads like money (never $43,217).
        function niceRound(d) { const s = d < 500 ? 10 : d < 5000 ? 100 : d < 25000 ? 250 : 1000; return Math.max(RMIN, Math.round(d / s) * s); }
        function posToDollars(pos) { return niceRound(RMIN + (pos / RSTEPS) * (RMAX - RMIN)); }


        /* Split-flap account size. A flap falls under gravity, so the top
           half accelerates down and the bottom half lands with one small
           settle. Changed digits cascade left to right. During a drag the
           board samples the real selected value a few times a second
           instead of clattering through every intermediate step, and it
           always finishes on the value the slider settled on. */
        const flapBoard = cInput.closest('#simSliderVal').querySelector('.flap-board');
        let flapCells = [], flapPattern = '', flapTimer = null, flapNext = 0;
        const halfEl = (cls, ch) => {
            const h = document.createElement('span');
            h.className = 'half ' + cls;
            h.innerHTML = '<span></span>';
            h.firstChild.textContent = ch;
            return h;
        };
        function flipCell(cell, next, delay) {
            const prev = cell.char;
            cell.char = next;
            cell.leaves?.forEach(el => el.remove());
            cell.top.firstChild.textContent = next;
            cell.bottom.firstChild.textContent = prev;
            if (motion.matches) { cell.bottom.firstChild.textContent = next; return; }
            const leafTop = halfEl('top leaf leaf-top', prev);
            const leafBottom = halfEl('bottom leaf leaf-bottom', next);
            cell.leaves = [leafTop, leafBottom];
            cell.el.append(leafTop, leafBottom);
            leafTop.animate([
                { transform: 'rotateX(0deg)', filter: 'brightness(1)' },
                { transform: 'rotateX(-90deg)', filter: 'brightness(.5)' }
            ], { duration: 130, delay, easing: 'cubic-bezier(.55,.06,.68,.19)', fill: 'both' });
            const land = leafBottom.animate([
                { transform: 'rotateX(90deg)', filter: 'brightness(1.35)', offset: 0 },
                { transform: 'rotateX(0deg)', filter: 'brightness(1)', offset: .72 },
                { transform: 'rotateX(7deg)', offset: .88 },
                { transform: 'rotateX(0deg)', offset: 1 }
            ], { duration: 180, delay: delay + 126, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'both' });
            const done = () => {
                if (cell.char !== next) return;
                cell.bottom.firstChild.textContent = next;
                cell.leaves?.forEach(el => el.remove());
                cell.leaves = null;
            };
            land.finished.catch(() => {}).then(done);
            setTimeout(done, delay + 380);
        }
        function setBoard(text) {
            const pattern = text.replace(/\d/g, '#');
            const digits = [...text].filter(ch => /\d/.test(ch));
            if (pattern !== flapPattern) {
                const old = flapCells.map(c => c.char);
                flapPattern = pattern;
                flapCells = [];
                flapBoard.replaceChildren(...[...text].map(ch => {
                    if (!/\d/.test(ch)) {
                        const sym = document.createElement('span');
                        sym.className = ch === '$' ? 'flap-sym' : 'flap-comma';
                        sym.textContent = ch;
                        return sym;
                    }
                    const el = document.createElement('span');
                    el.className = 'flap';
                    const cell = { el, char: ' ', top: halfEl('top', ' '), bottom: halfEl('bottom', ' ') };
                    el.append(cell.top, cell.bottom);
                    flapCells.push(cell);
                    return el;
                }));
                // Keep the digits that were showing, aligned to the right,
                // so gaining a place flips one new tile in from blank.
                old.slice(-flapCells.length).forEach((ch, i) => {
                    const cell = flapCells[flapCells.length - Math.min(old.length, flapCells.length) + i];
                    cell.char = ch;
                    cell.top.firstChild.textContent = ch;
                    cell.bottom.firstChild.textContent = ch;
                });
            }
            let step = 0;
            flapCells.forEach((cell, i) => {
                if (cell.char !== digits[i]) flipCell(cell, digits[i], step++ * 34);
            });
        }
        function paintBoard(text, immediate) {
            clearTimeout(flapTimer);
            const wait = immediate ? 0 : flapNext - performance.now();
            if (wait <= 0) { flapNext = performance.now() + 150; setBoard(text); }
            else flapTimer = setTimeout(() => { flapNext = performance.now() + 150; setBoard(text); }, wait);
        }

        function paintSlider(immediate = false) {
            const pos = +range.value, pct = pos / RSTEPS * 100;
            sfill.style.width = pct + '%'; shandle.style.left = pct + '%';
            const acct = money(selectedAccount());
            cInput.value = acct;
            paintBoard(acct, immediate);
            error.textContent = '';
            range.setAttribute('aria-valuetext', acct);
        }

        function commitCustom() {
            const raw = cInput.value.trim().replace(/^\$/, '');
            const n = Number(raw.replaceAll(',', ''));
            if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw) || n < RMIN || n > CUSTOM_CAP) {
                error.textContent = 'Enter whole dollars from $1 to $10,000,000.';
                return false;
            }
            if (n === selectedAccount()) {
                paintSlider();
                return true;
            }
            _customAccount = n;
            range.value = Math.round(Math.min(n, RMAX) / RMAX * RSTEPS);
            paintSlider(true);
            recomputeSim();
            return true;
        }

        /* ---------------- recompute ---------------- */
        function selectedAccount() { return _customAccount != null ? _customAccount : posToDollars(+range.value); }

        let initialReplay = null;
        function recomputeSim(animate = false, changed = true) {
            if (!_simTrades) return;
            initialReplay?.abort();
            const account = selectedAccount();
            const trades = replayWindow(_simTrades, _ticker, _timeframe);
            const span = dataSpan(trades);
            const period = span.minE && span.maxC ? [fmtMY(span.minE), fmtMY(span.maxC)] : [];
            setText('[data-range]', period.length ? [...new Set([fmtMYShort(span.minE), fmtMYShort(span.maxC)])].join(' – ') : '—');
            setText('[data-exitline]', EXIT_FINE[_exitMode]);
            setText('[data-ticker]', _ticker === 'ALL' ? 'ALL ' + (simEl('simTickerSeg').options.length - 1) : _ticker + ' ONLY');
            const result = replayPortfolio(trades, account, _exitMode);
            accepted = result.rows.filter(row => row.accepted);
            series = result.equitySeries;
            replaySummary = result.summary;
            const count = replaySummary.accepted;
            const pricedCount = trades.length;
            const { blockedExposureCaps, blockedAffordCash } = replaySummary;
            const skips = [];
            if (blockedAffordCash) skips.push(blockedAffordCash + ' over budget');
            if (blockedExposureCaps) skips.push(blockedExposureCaps + ' over exposure limits');
            const coverage = pricedCount
                ? count + ' of ' + pricedCount + ' signals fit.' + (skips.length ? ' Skipped ' + skips.join(' and ') + '.' : '')
                : 'No priced signals match these filters.';
            simEl('simModeNote').textContent = _exitMode === 'actual' ? ''
                : 'Hypothetical exits reprice contracts, including losses. Timing and sizing use the recorded holding periods.';
            const explain = simEl('simExplain');
            if (explain) {
                let troughIndex = 0;
                series.forEach((point, index) => {
                    if (point.drawdown < series[troughIndex].drawdown) troughIndex = index;
                });
                let peakIndex = 0;
                for (let index = 0; index <= troughIndex; index += 1) {
                    if (series[index].equity >= series[peakIndex].equity) peakIndex = index;
                }
                const segment = accepted.slice(peakIndex, troughIndex);
                const losses = segment.filter(row => row.pnl < 0).length;
                const gains = segment.filter(row => row.pnl > 0).length;
                const periodText = period.length ? [...new Set(period)].join(' to ') : 'the priced signal period';
                const drawdownText = replaySummary.maxDrawdown < 0 && segment.length
                    ? ' The deepest fall ran across ' + segment.length.toLocaleString()
                        + ' sized signals (' + losses.toLocaleString() + ' modeled losses and '
                        + gains.toLocaleString() + ' modeled gains).'
                    : '';
                explain.innerHTML = '<strong>Modeled replay, not a real account.</strong> '
                    + 'Period: ' + periodText + '. '
                    + coverage + ' Each accepted signal risks up to 10% of modeled equity, subject to 50% total and 40% directional exposure caps. '
                    + 'Whole contracts are sized using realized results from positions already closed at entry. Each position is limited to 50 contracts. The simplified curve adds each result in entry order, with equal spacing per accepted signal. Dates use Eastern time. '
                    + 'Windows count back from the latest priced close for the selected ticker. Target exits use the recorded premium where one exists and a modeled contract price before that. '
                    + 'Total return is modeled ending equity versus the starting balance. '
                    + 'Max drawdown is the largest peak-to-trough fall in that modeled equity.'
                    + drawdownText;
            }
            chartWrap.setAttribute('aria-label', 'Modeled equity · ' + EXIT_SCENARIO[_exitMode]);
            renderReceipt(account, replaySummary);
            drawChart();
            if (changed && !animate && !sliderEl.classList.contains('is-dragging')) {
                // A new timeframe, ticker, or exit model draws itself
                // in again. Dragging the account slider stays instant.
                replay();
            }
            if (animate && count && !motion.matches) {
                // Start the moment the chart itself is on screen. Waiting for
                // the deck to call the panel active meant the curve sat still
                // until the section had fully pinned, and on a short phone
                // viewport that window can be missed entirely.
                initialReplay = new AbortController();
                const seen = new IntersectionObserver(entries => {
                    if (!entries.some(e => e.isIntersecting)) return;
                    seen.disconnect();
                    replay();
                }, { threshold: 0.15 });
                initialReplay.signal.addEventListener('abort', () => seen.disconnect());
                seen.observe(chartWrap);
            }
        }

        let _simDebounce = null;
        function recomputeSimDebounced() {
            clearTimeout(_simDebounce);
            _simDebounce = setTimeout(() => recomputeSim(), 140);
        }

        function bindSeg(segId, apply) {
            const seg = simEl(segId);
            apply(seg.value);
            seg.addEventListener('change', () => {
                apply(seg.value);
                recomputeSim();
            });
        }

        function setupSimulator() {
            paintSlider(true);
            let lastVal = Number(range.value), leanTimer;
            range.addEventListener('input', () => {
                _customAccount = null;
                // The bead tracks the finger exactly. Only its light leans
                // with direction, and it drifts back to center at rest.
                const v = Number(range.value);
                shandle.style.setProperty('--lean', Math.max(-1, Math.min(1, (v - lastVal) / 18)));
                lastVal = v;
                clearTimeout(leanTimer);
                leanTimer = setTimeout(() => shandle.style.setProperty('--lean', 0), 140);
                paintSlider(); recomputeSimDebounced();
            });
            // A click on the track should glide the handle there with the
            // ease already in the CSS. Dragging starts on real movement,
            // and only then does position stop being eased.
            let downAt = null;
            range.addEventListener('pointerdown', e => { downAt = e.clientX; });
            range.addEventListener('pointermove', e => {
                if (downAt !== null && Math.abs(e.clientX - downAt) > 4) sliderEl.classList.add('is-dragging');
            });
            window.addEventListener('pointerup', () => { downAt = null; });
            range.addEventListener('keydown', () => sliderEl.classList.add('is-dragging'));
            window.addEventListener('pointerup', () => sliderEl.classList.remove('is-dragging'));
            range.addEventListener('blur', () => sliderEl.classList.remove('is-dragging'));
            range.addEventListener('keyup', () => sliderEl.classList.remove('is-dragging'));
            range.addEventListener('pointercancel', () => sliderEl.classList.remove('is-dragging'));
            // Keep the first click from collapsing WebKit's selection to a caret.
            cInput.addEventListener('mousedown', event => {
                if (event.button !== 0 || document.activeElement === cInput) return;
                event.preventDefault();
                cInput.focus();
            });
            cInput.addEventListener('focus', () => { cInput.closest('#simSliderVal').classList.add('editing'); cInput.select(); });
            cInput.addEventListener('input', () => { error.textContent = ''; });
            cInput.addEventListener('blur', () => {
                cInput.closest('#simSliderVal').classList.remove('editing');
                if (!commitCustom()) { cInput.value = money(selectedAccount()); paintBoard(cInput.value, true); }
            });
            cInput.addEventListener('keydown', event => {
                if (event.isComposing) return;
                if (event.key === 'Escape') {
                    paintSlider(true);
                    cInput.blur();
                } else if (event.key === 'Enter') {
                    event.preventDefault();
                    if (commitCustom()) cInput.blur();
                }
            });
            bindSeg('simTfSeg', v => { _timeframe = v; });
            bindSeg('simExitSeg', v => { _exitMode = v; });
            bindSeg('simTickerSeg', v => { _ticker = v; });
        }

        // Reuse the same snapshot for Edge and the simulator. A failed refresh
        // leaves the last complete replay usable and explicitly marked stale.
        async function refreshHistory() {
            try {
                if (_simTrades && document.hidden) return;
                const sb = await getSupabase();
                const [rows, stats] = await Promise.all([loadClosedSignals(sb), fetchMarketingStats(sb)]);
                const first = !_simTrades;
                const resolved = resolvedSignals(rows);
                const trades = normalizeSignals(resolved);
                renderStats(stats, resolved, trades);
                _simTrades = filterUsableModeledTrades(trades);
                simEl('simStatus').textContent = '';
                updateTickers();
                recomputeSim(first, false);
            } catch (error) {
                console.error('[BCS] History unavailable', error);
                simEl('simStatus').textContent = _simTrades ? 'Refresh failed. Showing the last complete replay.' : 'Replay unavailable. Retrying shortly.';
            } finally {
                setTimeout(refreshHistory, 90000);
            }
        }

        function updateTickers() {
            const tickers = [...new Set(_simTrades.map(t => String(t.ticker || '').trim().toUpperCase()).filter(Boolean))].sort();
            const select = simEl('simTickerSeg');
            if (tickers.join(',') !== Array.from(select.options).slice(1).map(o => o.value).join(',')) {
                select.replaceChildren(new Option('All tickers', 'ALL'), ...tickers.map(t => new Option(t, t)));
                if (!tickers.includes(_ticker)) _ticker = 'ALL';
                select.value = _ticker;
            }
        }

        setupSimulator();
        snapshot('stats').then(data => {
            if (data && !_simTrades) renderStats(data.stats, null, null, data);
        });
        refreshHistory();

        /* ============================================================
           HERO: THE LATEST TP3 CLOSE
           The clarity hero tells the life of one real signal. Keep it on
           the most recent complete TP3 close instead of a trade frozen at
           build time, so a new TP3 takes the slot on its own.

           Requires ordered recorded times and positive prices for all four
           stages. Featured TP3 closes keep the existing homepage use case;
           the linked full track record includes losses.

           The static markup ships a real signal as the fallback, so the
           card is never empty, never shifts, and never lies if this fetch
           fails: it is labelled with its own date either way.
           ============================================================ */
        (function () {
            const card = document.getElementById('anatomyAlertCard');
            if (!card) return;
            const play = createHeroPlay(card, advanceSignal);
            /* The shipped real signal has its exact logged timestamps. It can
               still show its event timeline if the live roster is unavailable. */
            play.start(JSON.parse(card.querySelector('.ac-play').dataset.recordedPlay));

            /* Signal times are Eastern. Formatting in the viewer's zone would
               show a London reader 3:30 PM for a 10:30 AM alert. */
            const ET = 'America/New_York';
            const fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' });
            const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: ET, day: 'numeric', month: 'short' });
            const fmtFull = new Intl.DateTimeFormat('en-GB', { timeZone: ET, day: 'numeric', month: 'short', year: 'numeric' });

            function money(n) {
                const v = Number(n);
                if (!isFinite(v)) return '';
                return '$' + v.toLocaleString('en-US', {
                    minimumFractionDigits: v % 1 === 0 ? 0 : 2,
                    maximumFractionDigits: 2
                });
            }

            /* expiration is a date-only string. new Date('2026-07-24') parses
               as UTC midnight, which renders as 23 Jul in Eastern — so read
               the parts directly rather than round-tripping through a Date. */
            const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            function fmtExpiry(s) {
                const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
                if (!m) return String(s || '');
                return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1];
            }

            /* A stage on a later day than the entry needs its date, or a
               multi-day trade reads as though it closed within the hour. */
            function stamp(iso, entryIso) {
                const d = new Date(iso);
                if (isNaN(d)) return '';
                const e = new Date(entryIso);
                const sameDay = !isNaN(e) && fmtDay.format(d) === fmtDay.format(e);
                return sameDay ? fmtClock.format(d) : fmtDay.format(d) + ', ' + fmtClock.format(d);
            }

            /* textContent throughout: these values come from the database and
               are never interpolated as markup. */
            function setLine(stage, when, prefix, price) {
                const line = card.querySelector('.ac-line[data-stage="' + stage + '"]');
                if (!line) return;
                line.querySelector('.acl-time').textContent = when;
                const text = line.querySelector('.acl-text');
                text.textContent = prefix;
                if (price != null && price !== '') {
                    const b = document.createElement('b');
                    b.textContent = money(price);
                    text.appendChild(b);
                }
            }
            function setCell(index, value) {
                const cell = card.querySelectorAll('.ac-cell')[index];
                if (cell) cell.querySelector('.v').textContent = value;
            }
            function cellV(index) {
                const cell = card.querySelectorAll('.ac-cell')[index];
                return cell ? cell.querySelector('.v') : null;
            }

            /* Direction colour and the four log lines with Eastern times. */
            function applyMeta(row, isPut) {
                const entry = row.timestamp;
                const dir = card.querySelector('.ac-dir');
                dir.classList.toggle('put', isPut);
                dir.classList.toggle('call', !isPut);

                setLine(1, stamp(entry, entry), 'Signal sent to the channel');
                setLine(2, stamp(row.tp1_at, entry), 'TP1 reached at ', row.tp1_price);
                setLine(3, stamp(row.tp2_at, entry), 'TP2 reached at ', row.tp2_price);
                setLine(4, stamp(row.closed_at, entry), 'Closed on TP3 Final Target at ', row.exit_price);
            }

            /* Keep the current trade's fields together when the chart resets. */
            function faceTargets(row, isPut) {
                const bits = [];
                if (row.vwap != null) bits.push('VWAP ' + money(row.vwap));
                if (row.mfi != null) bits.push('MFI ' + Number(row.mfi).toFixed(2));
                if (row.volume != null) bits.push('Volume ' + Number(row.volume).toLocaleString('en-US'));
                return [
                    [card.querySelector('.ac-ticker'), row.stock],
                    [card.querySelector('.ac-dir'), isPut ? 'PUT' : 'CALL'],
                    [cellV(0), money(row.price)],
                    [cellV(1), money(row.strike) + (isPut ? ' P' : ' C')],
                    [cellV(2), money(row.premium)],
                    [cellV(3), fmtExpiry(row.expiration)],
                    [card.querySelector('.ac-context'), bits.join(' · ')],
                    [card.querySelector('.alert-verified'), 'Real signal · ' + fmtFull.format(new Date(row.timestamp))]
                ];
            }

            function render(row) {
                const isPut = String(row.contract_type || '').toLowerCase() === 'put';
                applyMeta(row, isPut);
                faceTargets(row, isPut).forEach(function (job) {
                    if (job[0]) job[0].textContent = job[1];
                });
                play.start(row);
            }

            /* ---- roster: the five most recent complete TP3 closes ---- */
            let heroRows = [];
            let heroIdx = 0;
            let heroHydrated = false;

            async function loadTp3Roster() {
                try {
                    const sb = await getSupabase();
                    const { data, error } = await sb
                        .from('bcs_signals')
                        .select('id, stock, contract_type, price, premium, strike, expiration, timestamp, vwap, mfi, volume, tp1_at, tp1_price, tp2_at, tp2_price, closed_at, exit_price')
                        .eq('status', 'Closed')
                        .eq('exit_reason', 'TP3 Final Target')
                        .not('tp1_at', 'is', null)
                        .not('tp2_at', 'is', null)
                        .not('closed_at', 'is', null)
                        .order('closed_at', { ascending: false })
                        .limit(5);
                    if (error) throw error;
                    if (!data || !data.length) return;
                    const completeRows = data.filter(row => {
                        try { preparePlay(row, []); return true; } catch { return false; }
                    });
                    if (!completeRows.length) return;
                    /* Keep whatever is on screen in place across a refresh; a
                       brand-new TP3 enters the roster and appears on the next
                       transition rather than replacing the current card mid-read. */
                    const shownId = heroRows.length ? heroRows[heroIdx].id : null;
                    const shownRow = heroRows[heroIdx];
                    heroRows = completeRows;
                    /* Finish an evicted row before advancing. Never replace the
                       roster underneath a chart that is still playing it. */
                    if (shownRow && !heroRows.some(r => r.id === shownId)) heroRows.push(shownRow);
                    const keep = shownId ? heroRows.findIndex(function (r) { return r.id === shownId; }) : -1;
                    heroIdx = keep !== -1 ? keep : 0;
                    if (!heroHydrated) {
                        heroHydrated = true;
                        /* First paint goes straight to the latest close with no
                           animation: the fallback markup is already correct. */
                        render(heroRows[0]);
                    }
                } catch (err) {
                    /* Leave the shipped fallback in place. It is a real signal
                       carrying its own date, so a failed fetch shows an older
                       trade, never a wrong or empty one. */
                    console.error('[BCS Hero] TP3 roster fetch failed', err);
                }
            }

            /* One clock owns the chart, milestones and next-trade transition. */
            function advanceSignal() {
                if (!heroRows.length) return;
                heroIdx = (heroIdx + 1) % heroRows.length;
                render(heroRows[heroIdx]);
            }

            loadTp3Roster();
            /* Same cadence as the simulator: a TP3 that closes while the page
               is open joins the roster without a reload. */
            setInterval(loadTp3Roster, 90 * 1000);
        })();

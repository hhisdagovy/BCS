// Homepage comparison. Only recorded, closed trades with an original plan qualify.
import { fetchDay, tradingDates } from './index-play.mjs?v=20261212-archive';

import { snapshot } from '../public-snapshot.mjs';

const minute = 60000;
const zone = 'America/New_York';
const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
const money = price => '$' + price.toFixed(2);
const categories = [
    { key: 'tp3', label: 'TP3', reasons: ['TP3 Final Target'] },
    { key: 'trailing', label: 'Trailing stop', reasons: ['Trailing Stop Hit'] },
    { key: 'initial', label: 'Initial stop', reasons: ['Initial Stop Hit'] },
    { key: 'session', label: 'Session exit', reasons: ['SPY End Of Day Close', 'SPY end of day close',
        'Thursday Force Close', 'Friday Force Close', '15:50 ET management cutoff'] }
];
const positive = v => Number.isFinite(Number(v)) && Number(v) > 0;
// The same provenance gate bcs-replay.mjs uses for real premium returns:
// entered after November 30, 2026 11:05 AM ET, entry quoted live as a
// midpoint or last price, and the leg recorded the same way. A modeled
// leg (bs_model) or a premium with no provenance is not a recorded
// premium, so the hero never steps to it.
const realPremiumStart = Date.parse('2026-11-30T16:05:00Z');
const realPremiumSources = new Set(['midpoint', 'lastPrice']);
const realPremiumOrigins = new Set(['moomoo_live', 'moomoo_store']);

// play_* are the plan, tp*_price and exit_price are later observations.
// Some legacy records have the original entry in price alone.
export function openingRecord(row) {
    const category = categories.find(c => c.reasons.includes(row.exit_reason));
    const { stock, contract_type: side, expiration } = row;
    if (!category || row.status !== 'Closed' || typeof stock !== 'string' || !/^[A-Z0-9]{1,6}$/.test(stock) ||
        !['Call', 'Put'].includes(side) || ![row.price, row.strike, row.premium, row.exit_price].every(positive) ||
        !/^\d{4}-\d\d-\d\d$/.test(expiration) || !Number.isFinite(Date.parse(expiration))) return null;
    const plan = [row.play_stop, row.play_entry ?? row.price, row.play_tp1, row.play_tp2, row.play_tp3].map(Number);
    const sign = side === 'Call' ? 1 : -1;
    if (!plan.every(positive) || plan.slice(1).some((p, i) => sign * (p - plan[i]) <= 0) ||
        money(plan[1]) !== money(Number(row.price))) return null;
    const start = Date.parse(row.timestamp), close = Date.parse(row.closed_at);
    if (!Number.isFinite(start) || !Number.isFinite(close) || start >= close ||
        close >= Date.parse(expiration + 'T23:59:59Z')) return null;
    const realEntry = start >= realPremiumStart && positive(row.entry_premium_real) &&
        realPremiumSources.has(row.entry_premium_source) &&
        realPremiumOrigins.has(row.entry_premium_origin);
    // Each event carries the contract premium recorded at that moment, or
    // null when the ledger didn't record one with real provenance. The
    // figure on the page holds the last recorded value rather than
    // interpolating through values nobody measured.
    const leg = (value, source, label) => realEntry && positive(value) &&
        realPremiumSources.has(source) ? { value: Number(value), label } : null;
    const events = [{ label: 'Entry alert', ms: start, price: plan[1],
        premium: { value: Number(row.premium), label: 'Alert premium' } }];
    for (const i of [1, 2]) {
        const at = row['tp' + i + '_at'], price = row['tp' + i + '_price'];
        if (at == null && price == null) continue;
        const ms = Date.parse(at);
        if (!positive(price) || !Number.isFinite(ms) || i !== events.length || ms < events.at(-1).ms || ms > close) return null;
        events.push({ label: 'TP' + i, ms, price: Number(price), target: i,
            premium: leg(row['tp' + i + '_premium'], row['tp' + i + '_premium_source'],
                'TP' + i + ' premium') });
    }
    if ((category.key === 'tp3' && events.length !== 3) ||
        (category.key === 'initial' && events.length !== 1)) return null;
    events.push({ label: category.label, ms: close, price: Number(row.exit_price),
        target: category.key === 'tp3' ? 3 : null,
        premium: (category.key === 'tp3' &&
            leg(row.tp3_premium, row.tp3_premium_source, 'TP3 premium')) ||
            leg(row.exit_premium, row.exit_premium_source, 'Exit premium') });
    const risk = Math.abs(plan[0] - plan[1]);
    for (const event of events) {
        event.time = clock.format(event.ms).replace(/\s/, ' ');
        event.day = day.format(event.ms);
        if (event.target) event.multiple = '+' + (Math.abs(plan[event.target + 1] - plan[1]) / risk).toFixed(2) + 'R';
    }
    return { row, category, start, close, events, plan };
}

// Bucket by wall clock within each session. Missing minutes never turn into
// synthetic OHLC, and the candle containing a partial closing minute excludes it.
export function withCandles(record, sessions) {
    const { start, close, events } = record;
    const days = sessions.map(bars => {
        const unique = new Map();
        for (const bar of bars) {
            if (!Array.isArray(bar) || bar.length < 5 || !bar.slice(0, 5).every(Number.isFinite)) continue;
            const [ms, open, high, low, last] = bar;
            if (ms + minute > close || ms < start - 60 * minute || low <= 0 ||
                low > Math.min(open, last) || high < Math.max(open, last)) continue;
            unique.set(ms, bar);
        }
        return [...unique.values()].sort((a, b) => a[0] - b[0]);
    });
    const bars = days.flat();
    if (days.some(d => !d.length) || !bars.length || bars[0][0] > start + minute ||
        bars.at(-1)[0] + 2 * minute < close || !bars.some(b => b[0] >= start)) return null;
    const count = bars.length;
    const interval = count <= 55 ? 1 : count <= 180 ? 5 : count <= 520 ? 10 : count <= 960 ? 15 : 30;
    const groups = [];
    days.forEach((session, d) => {
        let group;
        for (const bar of session) {
            const bucket = Math.floor(bar[0] / (interval * minute));
            if (bucket !== group?.bucket) {
                group = { bucket, d, bars: [], first: bar[0] };
                groups.push(group);
            }
            group.bars.push(bar);
        }
    });
    // Only completed minutes count at a recorded milestone. Preserve gaps
    // between sessions without spending replay time on them.
    const milestones = events.map(event => ({
        ...event, count: bars.filter(bar => bar[0] + minute <= event.ms).length
    }));
    const stops = [0];
    for (let i = 1; i < milestones.length; i++) {
        const fraction = (milestones[i].count - milestones[i - 1].count) / (bars.length - milestones[0].count);
        stops.push(stops.at(-1) + (i === 1 ? 3000 : 1800) + 1300 + Math.round(7300 * fraction));
    }
    return { ...record, events: milestones, groups, interval, stops };
}

async function archivedCRM() {
    const response = await fetch('assets/animations/signal-journey/crm-tp3.json');
    const { row, sessions } = await response.json();
    if (row.id !== 'c3dc89b8-5104-4346-b6aa-bfca545d41cc') return null;
    // The dated fallback includes the levels printed on its December 9 entry card.
    const record = openingRecord({ ...row, play_entry: 178.72, play_stop: 180.32,
        play_tp1: 176.72, play_tp2: 175.12, play_tp3: 172.72 });
    return record && withCandles(record, sessions.map(s => s.bars));
}

export const fields = 'id,stock,status,contract_type,strike,expiration,premium,price,timestamp,play_entry,play_stop,play_tp1,play_tp2,play_tp3,tp1_at,tp1_price,tp2_at,tp2_price,exit_price,exit_reason,closed_at,tp1_premium,tp2_premium,tp3_premium,exit_premium,entry_premium_real,entry_premium_source,entry_premium_origin,tp1_premium_source,tp2_premium_source,tp3_premium_source,exit_premium_source';
async function fetchCandidates() {
    const { getSupabase } = await import('/src/lib/supabase-browser.js');
    const client = await getSupabase();
    const buckets = new Map(categories.map(c => [c.key, []]));
    // The public minute-bar route retains up to 75 days. Page only if a rare
    // exit falls outside the newest batch. Reject incomplete snapshots.
    const since = new Date(Date.now() - 75 * 86400000).toISOString();
    for (let offset = 0; ; offset += 48) {
        const { data, error } = await client.from('bcs_signals').select(fields)
            .eq('status', 'Closed').not('play_stop', 'is', null)
            .gte('timestamp', since).in('exit_reason', categories.flatMap(c => c.reasons))
            .order('closed_at', { ascending: false, nullsFirst: false }).order('id')
            .range(offset, offset + 47);
        if (error) throw error;
        for (const row of data) {
            const record = openingRecord(row);
            if (record) buckets.get(record.category.key).push(record);
        }
        if (data.length < 48 || [...buckets.values()].every(list => list.length)) break;
    }
    return buckets;
}

async function latestPlayable(candidates, previous) {
    // Bound provider work when several days of minute history are unavailable.
    for (const candidate of candidates.slice(0, 3)) {
        if (previous && previous.close > candidate.close) return previous;
        if (previous && fields.split(',').every(field => previous.row[field] === candidate.row[field])) return previous;
        try {
            const dates = tradingDates(candidate.start, candidate.close);
            const sessions = await Promise.all(dates.map(date => fetchDay(candidate.row.stock, date)));
            const model = withCandles(candidate, sessions);
            if (model) return model;
        } catch { /* Keep a verified earlier example during archive outages. */ }
    }
    return previous;
}


function mountOpening(hero) {
    const $ = selector => hero.querySelector(selector);
    const modes = [...hero.querySelectorAll('.opening-switch button')];
    // One underline that travels between labels. It was an ::after on
    // whichever button was pressed, so switching blinked it across.
    const switchBox = hero.querySelector('.opening-switch');
    const switchLine = document.createElement('span');
    switchLine.className = 'switch-line';
    switchLine.setAttribute('aria-hidden', 'true');
    switchBox?.append(switchLine);
    function placeLine(instant = false) {
        const active = modes.find(b => b.getAttribute('aria-pressed') === 'true') || modes[0];
        if (!active || !switchBox) return;
        const x = active.offsetLeft - 2;
        if (instant) switchLine.style.transition = 'none';
        // Liquid stretches toward where it's going, then the damped ease
        // lets it settle a touch past and come back.
        if (!instant && !reduced.matches && switchLine.dataset.x !== undefined) {
            const from = Number(switchLine.dataset.x);
            const dir = Math.sign(x - from) || 1;
            switchLine.animate([
                { scale: '1 1' },
                { scale: (1 + Math.min(.22, Math.abs(x - from) / 700)) + ' .92', offset: .38 },
                { scale: '1 1' }
            ], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        }
        switchLine.dataset.x = x;
        switchLine.style.width = active.offsetWidth + 4 + 'px';
        switchLine.style.transform = 'translateX(' + x + 'px)';
        if (instant) requestAnimationFrame(() => { switchLine.style.transition = ''; });
    }
    placeLine(true);
    window.addEventListener('resize', () => placeLine(true));
    document.fonts?.ready.then(() => placeLine(true));
    const chooser = $('.opening-exit select');
    const premiumBox = $('.opening-contract > div:last-child');
    const steps = [...hero.querySelectorAll('.opening-steps button')];
    const progressLine = $('.opening-progress');
    const bead = $('.opening-bead');
    const stepsBox = $('.opening-steps');
    const levels = [...hero.querySelectorAll('.opening-levels div')];
    const messages = [...hero.querySelectorAll('.opening-chat li')];
    const svg = $('.opening-chart svg');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const chatStops = messages.map((_, i) => i * 2750);
    const roster = new Map();
    let record, columns, markers, caption, pin;
    let chat = false, visible = false, paused = reduced.matches;
    let elapsed = 0, previous = 0, frame = 0, lastMinute = -1, lastStep = -1, lastTickAt = 0;
    let liquidX = 0, liquidAt = 0, stretch = 0, liquidJump = true;
    const rotating = () => !!record && !chat && !reduced.matches && (roster.size > 1 || roster.get(record.category.key) !== record);
    function duration() {
        if (chat) return chatStops.at(-1) + 4200;
        return record ? record.stops.at(-1) + (rotating() ? 3600 : 0) : 0;
    }
    const inView = () => visible && !hero.closest('[data-covered]') && !document.hidden;
    // The chat clock reads the pane's own rect, never the observer or deck
    // state. On his phone the feed froze after four messages while fully
    // on screen: sticky deck layers make both signals lie in Safari, and
    // a stopped clock had no path back. A pane on screen plays, period.
    const chatPane = $('.opening-chat');
    const chatInView = () => {
        const r = chatPane.getBoundingClientRect();
        return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    };
    const playing = () => chat
        ? !reduced.matches && !document.hidden && chatInView()
        : inView() && !paused && elapsed < duration() && !!record;

    function draw(tag, attributes, parent = svg) {
        const el = document.createElementNS(svg.namespaceURI, tag);
        Object.entries(attributes).forEach(([k, v]) => el.setAttribute(k, v));
        parent.append(el);
        return el;
    }

    function layout() {
        const width = svg.clientWidth, height = svg.clientHeight;
        if (!record || !width || !height) return;
        const { groups, events, plan } = record;
        const mobile = width < 410;
        const floor = height - 25;
        const top = 36, base = floor - 9;
        const prices = plan.concat(events.map(e => e.price), groups.flatMap(g => g.bars.flatMap(b => [b[2], b[3]])));
        const high = Math.max(...prices), low = Math.min(...prices);
        const y = p => top + (high - p) / (high - low) * (base - top);
        svg.replaceChildren();
        const days = groups.at(-1).d;
        const gap = Math.min(mobile ? 7 : 13, width * .15 / Math.max(1, days));
        const pitch = (width - days * gap - 8) / groups.length;
        const x = i => 4 + i * pitch + groups[i].d * gap;
        let seen = 0;
        for (const group of groups) {
            group.offset = seen;
            seen += group.bars.length;
        }
        const atCount = n => {
            const i = groups.findIndex(g => n < g.offset + g.bars.length);
            if (i < 0) return width - 4;
            return x(i) + pitch * (n - groups[i].offset) / groups[i].bars.length;
        };
        const start = atCount(events[0].count);
        const line = (d, stroke, dash = '') => draw('path', { d, stroke, fill: 'none', 'stroke-dasharray': dash || 'none' });
        const label = (px, py, content, anchor = 'start') => {
            const el = draw('text', { x: px, y: py, 'text-anchor': anchor, fill: '#adb7c6', 'font-size': mobile ? 10 : 12 });
            el.textContent = content;
            return el;
        };
        const tickCount = mobile ? 4 : 6;
        const stride = Math.max(1, Math.round(groups.length / tickCount));
        line('M0 ' + floor + 'H' + width, '#303845');
        label(0, height - 5, events[0].day);
        label(width, height - 5, days ? events.at(-1).day : events.at(-1).time, 'end');
        groups.forEach((g, i) => {
            const px = x(i);
            if (i % Math.max(1, Math.round(stride / 3)) === 0) line('M' + px + ' ' + floor + 'v4', '#47505d');
            if (i && groups[i - 1].d !== g.d) line('M' + (px - gap / 2) + ' 28V' + floor, '#64616a', '2 4');
            if (i % stride || px < 61 || px > width - (days ? 62 : 78)) return;
            if (days && g.d === days && groups[i - stride].d !== g.d) return;
            line('M' + px + ' 28V' + floor, '#212733', '2 5');
            const text = groups[i - stride].d !== g.d ? day.format(g.first) : clock.format(g.first).split(/\s/)[0];
            label(px, height - 5, text, 'middle');
        });
        line('M' + start + ' 28V' + floor, '#96815c', '2 4');

        // Keep levels at their actual price coordinates. Fan out only the
        // labels in the margin when a wide range would make them collide.
        let lastLabel = 0;
        const separation = mobile ? 20 : 24;
        plan.map((price, i) => ({ i, py: y(price) })).sort((a,b) => a.py - b.py).forEach(({ i, py }, order) => {
            const ty = Math.min(floor - 6 - (4 - order) * separation, Math.max(py, lastLabel + separation));
            lastLabel = ty;
            levels[i].style.top = ty + 'px';
            const color = ['#ba6a68', '#d3ba90'][i] || '#498e78';
            const d = 'M' + start + ' ' + py + 'H' + (width - 5) + 'L' + width + ' ' + ty;
            if (i > 1) line(d, '#102e29').setAttribute('stroke-width', mobile ? 6 : 9);
            line(d, color, i === 1 ? '' : '5 4');
        });
        columns = groups.map((g, i) => {
            const cx = x(i) + pitch / 2;
            const group = draw('g', { opacity: g.first < record.start ? .72 : 1 });
            const wick = draw('path', { stroke: 'currentColor' }, group);
            const body = draw('rect', { x: cx - pitch * .32, width: pitch * .64, fill: 'currentColor' }, group);
            let count = -1;
            return shown => {
                const n = Math.min(g.bars.length, Math.max(0, shown - g.offset));
                if (count === n) return;
                count = n;
                group.style.display = n ? '' : 'none';
                if (!n) return;
                const slice = g.bars.slice(0, n);
                const open = slice[0][1], close = slice.at(-1)[4];
                const hi = Math.max(...slice.map(b => b[2]));
                const lo = Math.min(...slice.map(b => b[3]));
                group.style.color = close >= open ? '#76cdb0' : '#e1877a';
                wick.setAttribute('d', 'M' + cx + ' ' + y(hi) + 'V' + y(lo));
                body.setAttribute('y', y(Math.max(open, close)));
                body.setAttribute('height', Math.max(1, Math.abs(y(open) - y(close))));
            };
        });
        markers = events.map(event => draw('circle', {
            cx: atCount(event.count), cy: y(event.price), r: mobile ? 3 : 4,
            stroke: '#060a11', 'stroke-width': 1.4, fill: '#efd2a1'
        }));
        pin = draw('circle', { r: mobile ? 5.5 : 7, stroke: '#efd2a1', fill: 'none' });
        caption = label(width, 18, '', 'end');
        caption.classList.add('opening-caption');
        caption.setAttribute('fill', '#e4cfab');
        lastStep = lastMinute = -1;
        if (!chat) renderChart();
    }

    // The premium rolls digit by digit, straight from the old recorded
    // figure to the new one. Changed digits rise when the premium went
    // up and fall when it gave money back, unchanged digits don't move,
    // and no in-between value ever appears, because a counter ticking
    // through numbers nobody measured is decoration pretending to be
    // data. The first paint of a trade and reduced motion land instantly.
    let premiumShown = null, premiumAnims = [];
    function paintPremium(text) {
        premiumBox.querySelector('strong').replaceChildren(...[...text].map(ch => {
            const span = document.createElement('span');
            span.className = 'premium-ch';
            span.textContent = ch;
            return span;
        }));
    }
    function setPremium(shown) {
        const text = money(shown.value);
        if (premiumShown?.text === text && premiumShown.label === shown.label) return;
        const prior = premiumShown;
        premiumShown = { text, label: shown.label, value: shown.value };
        premiumAnims.forEach(anim => anim.cancel());
        premiumAnims = [];
        const label = premiumBox.querySelector('small');
        const labelChanged = label.textContent !== shown.label;
        label.textContent = shown.label;
        if (!prior || reduced.matches) { paintPremium(text); return; }
        if (labelChanged) premiumAnims.push(label.animate(
            [{ opacity: 0, transform: 'translateY(2px)' }, { opacity: 1, transform: 'none' }],
            { duration: 320, easing: 'ease-out' }));
        if (prior.text === text) { paintPremium(text); return; }
        const up = shown.value > prior.value;
        const rise = up ? .55 : -.55;
        paintPremium(text);
        const spans = [...premiumBox.querySelectorAll('.premium-ch')];
        spans.forEach((span, i) => {
            // Align from the right so the decimal point keeps its place
            // when the figure gains or loses a digit.
            const oldCh = prior.text[prior.text.length - text.length + i];
            if (oldCh === span.textContent) return;
            const delay = i * 28;
            const timing = { duration: 500, delay, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' };
            // The wrapper holds the layout while the new digit and the
            // leaving one travel inside it, so neither drags the other.
            const fresh = document.createElement('span');
            fresh.className = 'premium-new';
            fresh.textContent = span.textContent;
            span.textContent = '';
            span.append(fresh);
            premiumAnims.push(fresh.animate([
                { transform: 'translateY(' + rise + 'em)', opacity: 0, filter: 'blur(2px)' },
                { transform: 'none', opacity: 1, filter: 'blur(0)' }], timing));
            if (oldCh && oldCh !== '$' && fresh.textContent !== '$') {
                const old = document.createElement('span');
                old.className = 'premium-old';
                old.setAttribute('aria-hidden', 'true');
                old.textContent = oldCh;
                span.append(old);
                const leaving = old.animate([
                    { transform: 'none', opacity: 1, filter: 'blur(0)' },
                    { transform: 'translateY(' + -rise + 'em)', opacity: 0, filter: 'blur(2px)' }],
                    { ...timing, duration: 380 });
                leaving.finished.then(() => old.remove()).catch(() => old.remove());
                premiumAnims.push(leaving);
            }
        });
    }

    function renderChart() {
        if (!columns) return;
        const { stops, events, row } = record;
        const index = stops.findLastIndex(t => t <= elapsed);
        const current = events[index];
        let count = current.count;
        let progress = 0;
        if (index < events.length - 1) {
            const from = stops[index] + (index ? 1800 : 3000);
            progress = Math.max(0, (elapsed - from) / (stops[index + 1] - from));
            count += Math.floor(progress * (events[index + 1].count - count));
        }
        // The liquid reads the reveal itself, never a second clock.
        // progress already holds at zero through each milestone's rest
        // (three seconds at entry, 1.8 at the rest) and then tracks the
        // same fraction that decides how many minutes of candle show,
        // so the bead can't drift from the chart or run past what the
        // trade has actually done. No CSS transition: a pane switch, an
        // exit-model change, or a milestone click jumps, never sweeps.
        const x = Math.min(1, (index + progress) / (events.length - 1));
        progressLine.style.transform = 'scaleX(' + x + ')';
        const now = performance.now();
        if (liquidJump || reduced.matches || x < liquidX || x - liquidX > .05 || now - liquidAt > 250) stretch = 0;
        else if (liquidAt) {
            const speed = (x - liquidX) / Math.max(1, now - liquidAt) * 1000;
            stretch += (Math.min(.38, speed * 1.6) - stretch) * .12;
        }
        liquidJump = false;
        liquidX = x; liquidAt = now;
        if (x >= 1) stretch *= .85;
        stepsBox.classList.toggle('is-full', x >= 1);
        bead.style.left = (x * 100) + '%';
        bead.style.transform = 'translate(-50%, -50%) scale(' + (1 + stretch) + ', ' + (1 - stretch * .45) + ')';
        if (count !== lastMinute) {
            columns.forEach(column => column(count));
            lastMinute = count;
        }
        if (index === lastStep) return;
        lastStep = index;
        const active = markers[index];
        for (const axis of ['cx', 'cy']) pin.setAttribute(axis, active.getAttribute(axis));
        // The premium steps here, in the same frame the marker, caption,
        // and step buttons move, because index only changes when the
        // candle reveal reaches a recorded milestone. It shows the last
        // premium the ledger actually recorded up to this point, so a
        // level with no real leg holds the previous figure and its label,
        // scrubbing back restores the earlier figure, and reduced motion,
        // which lands on the final stop, reads the exit.
        setPremium(events.slice(0, index + 1).findLast(event => event.premium).premium);
        caption.textContent = current.label + (current.target ? ' update' : '') + ' · ' + current.day + ', ' + current.time + ' ET';
        const wide = svg.clientWidth >= 410;
        events.forEach((event, i) => {
            const step = steps[i], known = i <= index;
            markers[i].style.display = known ? '' : 'none';
            step.setAttribute('aria-pressed', i === index);
            step.classList.toggle('known', known);
            step.classList.toggle('passed', i < index);
            step.classList.toggle('reached', !!event.target && known);
            step.classList.toggle('stopped', record.category.key === 'initial' && i > 0 && known);
            step.firstChild.textContent = event.label + (known && event.target && wide ? ' update' : '');
            step.querySelector('strong').textContent = known ? money(event.price) : event.multiple || '—';
            step.querySelector('small').textContent = known ? event.time : event.target ? 'Planned' : 'Pending';
            step.setAttribute('aria-label', known
                ? event.label + ', ' + event.day + ' at ' + event.time + ' ET, ' + row.stock + ' stock ' + money(event.price)
                : 'Show ' + event.label + (event.multiple ? ', planned ' + event.multiple : ''));
        });
    }


    function renderChat() {
        const index = chatStops.findLastIndex(t => t <= elapsed);
        if (lastStep !== index) {
            messages.forEach((message, i) => {
                message.hidden = !reduced.matches && i > index;
                if (i < index || reduced.matches) message.style.opacity = message.style.transform = '';
            });
            lastStep = index;
        }
        if (reduced.matches) return;
        const age = elapsed - chatStops[index];
        const message = messages[index];
        // Rest clean between pops. Rewriting the same transform every frame
        // for 2.75 seconds is pure repaint under the deck glass.
        if (age >= 300) {
            if (message.style.transform) message.style.opacity = message.style.transform = '';
            return;
        }
        const amount = 1 - (1 - age / 300) ** 3;
        message.style.transformOrigin = 'bottom left';
        message.style.transform = 'translateY(' + (1 - amount) * 18 + 'px) scale(' + (.96 + .04 * amount) + ')';
        message.style.opacity = amount;
    }

    const logos = new Set(['AAPL', 'AMD', 'CRM', 'GOOGL', 'META', 'MSFT', 'TSLA', 'TSM']);
    const raster = new Set(['AMZN', 'AVGO', 'BABA', 'COIN', 'JPM', 'NFLX', 'NVDA', 'ORCL', 'PLTR', 'QQQ', 'SPCX', 'SPY']);
    function show(next, transition = false) {
        const { row, events, plan, category } = next;
        record = next;
        const range = fullDate.formatRange(next.start, next.close).replace(/\s*–\s*/g, '–');
        const logo = $('.opening-logo img');
        const symbol = row.stock;
        logo.hidden = !logos.has(symbol) && !raster.has(symbol);
        logo.classList.toggle('native-mark', symbol === 'SPY');
        logo.classList.toggle('dark-mark', symbol === 'AAPL');
        logo.onerror = () => { logo.hidden = true; };
        if (!logo.hidden) logo.src = 'assets/logos/' + symbol + (logos.has(symbol) ? '.svg' : '.png');
        const strike = Number(row.strike);
        $('.opening-contract strong').textContent = symbol + ' $' + (Number.isInteger(strike) ? strike : strike.toFixed(2)) + ' ' + row.contract_type;
        $('.opening-contract small').textContent = 'Expires ' + fullDate.format(new Date(row.expiration + 'T12:00:00Z'));
        // A new trade starts clean: the first render paints its figure
        // instantly instead of rolling in from the last trade's number.
        premiumShown = null;
        premiumAnims.forEach(anim => anim.cancel());
        premiumAnims = [];
        paintPremium(money(Number(row.premium)));
        premiumBox.querySelector('small').textContent = 'Alert premium';
        $('.opening-key span').textContent = symbol + ' stock · ' + next.interval + ' min';
        chooser.value = category.key;
        svg.setAttribute('aria-label', symbol + ' stock candles, ' + range + '. ' + row.exit_reason + '. Times are Eastern.');
        levels.forEach((el, i) => { el.querySelector('dd').textContent = money(plan[i]); });
        steps.forEach((step, i) => { step.hidden = i >= events.length; });
        $('.opening-steps').style.setProperty('--steps', events.length);
        hero.classList.add('has-record');
        if (!chat) {
            rewind();
            if (paused || reduced.matches) elapsed = next.stops.at(-1);
        }
        layout();
        if (transition && !chat && !reduced.matches) {
            $('.opening-record').animate([{ opacity: .45 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
        }
        sync();
    }

    function advance() {
        const index = categories.indexOf(record.category);
        for (let i = 1; i <= categories.length; i++) {
            const next = roster.get(categories[(index + i) % categories.length].key);
            if (next && next !== record) {
                show(next, true);
                return;
            }
        }
    }

    function tick(now) {
        lastTickAt = performance.now();
        if (previous) elapsed = Math.min(duration(), elapsed + now - previous);
        previous = now;
        if (chat) {
            if (elapsed >= duration()) { elapsed = 0; lastStep = -1; }
            renderChat();
        } else if (elapsed >= duration() && rotating()) return advance();
        else renderChart();
        if (playing()) frame = requestAnimationFrame(tick);
        else sync();
    }

    function sync() {
        cancelAnimationFrame(frame);
        previous = 0;
        if (playing()) frame = requestAnimationFrame(tick);
    }

    function rewind() {
        elapsed = 0;
        lastStep = lastMinute = -1;
        liquidJump = true;
        messages.forEach(el => { el.style.opacity = el.style.transform = ''; });
    }

    function reset() {
        paused = reduced.matches;
        rewind();
        if (paused) elapsed = duration();
        if (chat) renderChat();
        else renderChart();
        sync();
    }

    // One path for click, drag, and flick. A drag restarts the reveal only
    // on its first crossing, so wiggling across the midpoint swaps panes
    // without replaying the candles over and over.
    function selectMode(button, restart = true) {
        if (button.getAttribute('aria-pressed') === 'true') return false;
        chat = button === modes[0];
        modes.forEach(mode => {
            mode.setAttribute('aria-pressed', mode === button);
            document.getElementById(mode.getAttribute('aria-controls')).hidden = mode !== button;
        });
        if (restart) reset();
        else {
            elapsed = Math.min(elapsed, duration());
            lastStep = -1;
            if (chat) renderChat();
            else renderChart();
            sync();
        }
        if (!chat) refresh();
        return true;
    }
    modes.forEach(button => button.addEventListener('click', () => {
        if (selectMode(button)) placeLine();
    }));

    // Grab the capsule and slide it. It tracks the pointer exactly, clamped
    // to its travel, because this is a switch and not a toy. The pane swaps
    // as it crosses the midpoint, so the control says where you are while
    // you're still holding it. Release settles to the nearer side, or the
    // side a flick was heading, on the same damped ease a click uses.
    let drag = null, suppressClick = false;
    const geometry = () => modes.map(b => ({ x: b.offsetLeft - 2, w: b.offsetWidth + 4 }));
    const capsuleX = () => {
        try { return new DOMMatrixReadOnly(getComputedStyle(switchLine).transform).m41; }
        catch { return Number(switchLine.dataset.x || 0); }
    };
    function paintCapsule(x, geom) {
        const progress = (x - geom[0].x) / (geom[1].x - geom[0].x || 1);
        switchLine.dataset.x = x;
        switchLine.style.width = geom[0].w + (geom[1].w - geom[0].w) * progress + 'px';
        switchLine.style.transform = 'translateX(' + x + 'px)';
        return progress;
    }
    switchBox?.addEventListener('click', event => {
        if (suppressClick && event.detail > 0) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    switchBox?.addEventListener('pointerdown', event => {
        if (drag || event.button > 0) return;
        drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
            geom: geometry(), dragging: false, restarted: false, x: capsuleX(),
            samples: [{ x: event.clientX, t: performance.now() }] };
    });
    switchBox?.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;
        if (!drag.dragging) {
            const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
            if (Math.abs(dx) < 5 || Math.abs(dx) <= Math.abs(dy)) return;
            drag.dragging = true;
            drag.baseX = event.clientX;
            drag.fromX = capsuleX();
            switchLine.style.transition = 'none';
            switchBox.classList.add('is-dragging');
            try { switchBox.setPointerCapture(event.pointerId); } catch { /* Synthetic pointers. */ }
        }
        event.preventDefault();
        const now = performance.now();
        drag.samples.push({ x: event.clientX, t: now });
        drag.samples = drag.samples.filter(s => now - s.t <= 100);
        drag.x = Math.max(drag.geom[0].x,
            Math.min(drag.geom[1].x, drag.fromX + event.clientX - drag.baseX));
        const progress = paintCapsule(drag.x, drag.geom);
        // A little hysteresis, so a finger resting on the midpoint doesn't
        // flip the pane on jitter.
        const side = progress > .53 ? 1 : progress < .47 ? 0 : null;
        if (side !== null && selectMode(modes[side], !drag.restarted)) drag.restarted = true;
    });
    function endDrag(event, cancelled = false) {
        if (!drag || event.pointerId !== drag.id) return;
        const done = drag;
        drag = null;
        if (!done.dragging) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 300);
        switchBox.classList.remove('is-dragging');
        const now = performance.now();
        const recent = done.samples.filter(s => now - s.t <= 100);
        const velocity = !cancelled && recent.length > 1
            ? (recent.at(-1).x - recent[0].x) / Math.max(1, recent.at(-1).t - recent[0].t) : 0;
        const progress = (done.x - done.geom[0].x) / (done.geom[1].x - done.geom[0].x || 1);
        const side = Math.abs(velocity) > .3 ? (velocity > 0 ? 1 : 0) : (progress >= .5 ? 1 : 0);
        if (!cancelled) selectMode(modes[side], !done.restarted);
        switchLine.style.transition = '';
        void switchLine.offsetWidth;
        placeLine();
    }
    switchBox?.addEventListener('pointerup', event => endDrag(event));
    switchBox?.addEventListener('pointercancel', event => endDrag(event, true));
    steps.forEach((button, index) => {
        button.addEventListener('click', () => {
            elapsed = record.stops[index];
            paused = true;
            liquidJump = true;
            renderChart();
            sync();
        });
    });
    chooser.addEventListener('change', () => {
        const next = roster.get(chooser.value);
        if (next) show(next, true);
    });

    // Stage refreshed data for the next pass. A paused trade, its chart and its
    // labels always share the same snapshot, including while a newer close loads.
    function register(next) {
        if (!next) return;
        const key = next.category.key;
        const prior = roster.get(key);
        if (prior && prior.close > next.close) return;
        roster.set(key, next);
        chooser.querySelector('[value="' + key + '"]').disabled = false;
        chooser.disabled = roster.size < 2;
        if (!record) show(next);
        else sync();
    }

    let busy = true, lastCheck = 0;
    const refreshMs = 30000;
    async function refresh() {
        if (busy || document.hidden || (record && (!inView() || chat)) || Date.now() - lastCheck < refreshMs - 100) return;
        busy = true;
        lastCheck = Date.now();
        try {
            const candidates = await fetchCandidates();
            const load = async ({ key }) => {
                const prior = roster.get(key);
                const next = await latestPlayable(candidates.get(key), prior);
                if (next && next !== prior) register(next);
            };
            await load(categories[0]);
            if (!record) register(await archivedCRM().catch(() => null));
            await Promise.all(categories.slice(1).map(load));
        } catch {
            if (!record) register(await archivedCRM().catch(() => null));
        } finally {
            busy = false;
            if (!record) $('.opening-chart > span').textContent = 'Stock chart unavailable';
        }
    }

    new ResizeObserver(layout).observe(svg);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= .25;
        sync();
        if (visible) refresh();
    }, { threshold: .25 }).observe(hero);
    reduced.addEventListener('change', reset);
    document.addEventListener('visibilitychange', () => { sync(); refresh(); });
    hero.closest('.opening').addEventListener('deckvisibility', sync);
    setInterval(refresh, refreshMs);
    // Watchdog: any path that stops the chat clock while the pane is on
    // screen (observer miss, deck event, a thrown frame) heals within a
    // second instead of freezing the feed for good.
    setInterval(() => { if (chat && playing() && performance.now() - lastTickAt > 1000) sync(); }, 750);
    async function start() {
        const data = await snapshot('chart');
        try {
            if (data && !record) {
                const replay = openingRecord(data.row);
                if (replay?.category.key === 'tp3') {
                    const dates = tradingDates(replay.start, replay.close);
                    if (dates.length === data.sessions.length && dates.every((date, i) =>
                        data.sessions[i].symbol === data.row.stock && data.sessions[i].date === date)) {
                        register(withCandles(replay, data.sessions.map(session => session.bars)));
                    }
                }
            }
        } catch { /* Discard incomplete sessions and request the original data. */ }
        busy = false;
        refresh();
    }
    start();
    // A slow or unavailable provider cannot leave an empty opening indefinitely.
    setTimeout(async () => {
        if (record) return;
        const backup = await archivedCRM().catch(() => null);
        if (!record) register(backup);
    }, 3600);
}

if (typeof document !== 'undefined') {
    const hero = document.querySelector('.opening-example');
    if (hero) mountOpening(hero);
}

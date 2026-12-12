/* Homepage historical play. Recorded milestones own target state; minute OHLC
   never supplies an invented intraminute path or an options fill. */
const MINUTE = 60000;
const PLAY_MS = 16000;
const HOLD_MS = 3000;
const ET = 'America/New_York';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' });
const clockFormat = new Intl.DateTimeFormat('en-US', { timeZone: ET, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dayCache = new Map();
const holidayCache = new Map();

function nyseHolidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);
    const day = (month, date) => new Date(Date.UTC(year, month - 1, date, 12));
    const key = d => d.toISOString().slice(0, 10);
    const observed = d => { d.setUTCDate(d.getUTCDate() + (d.getUTCDay() === 6 ? -1 : d.getUTCDay() === 0 ? 1 : 0)); return d; };
    const weekday = (month, target, occurrence) => { const d = day(month, 1); d.setUTCDate(1 + (target - d.getUTCDay() + 7) % 7 + (occurrence - 1) * 7); return d; };
    // Gregorian computus, matching the NYSE session calendar in engine_weather.py.
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = h + l - 7 * m + 114;
    const goodFriday = day(Math.floor(easter / 31), easter % 31 + 1);
    goodFriday.setUTCDate(goodFriday.getUTCDate() - 2);
    const newYear = day(1, 1);
    if (newYear.getUTCDay() === 0) newYear.setUTCDate(2); // No Friday observance for Saturday New Year's.
    const memorial = day(5, 31); memorial.setUTCDate(31 - (memorial.getUTCDay() + 6) % 7);
    const holidays = new Set([newYear, weekday(1, 1, 3), weekday(2, 1, 3), goodFriday,
        memorial, observed(day(6, 19)), observed(day(7, 4)), weekday(9, 1, 1),
        weekday(11, 4, 4), observed(day(12, 25))].map(key));
    if (year === 2025) holidays.add('2025-01-09'); // Carter memorial closure.
    holidayCache.set(year, holidays);
    return holidays;
}

function dayKey(ms) {
    const parts = Object.fromEntries(dayFormat.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

export function tradingDates(entry, close) {
    const start = Date.parse(dayKey(entry) + 'T12:00:00Z');
    const end = Date.parse(dayKey(close) + 'T12:00:00Z');
    if (end < start || end - start > 14 * 86400000) throw new Error('Historical window unavailable');
    const dates = [];
    for (let ms = start; ms <= end; ms += 86400000) {
        const weekday = new Date(ms).getUTCDay();
        const date = new Date(ms), key = date.toISOString().slice(0, 10);
        if (weekday !== 0 && weekday !== 6 && !nyseHolidays(date.getUTCFullYear()).has(key)) dates.push(key);
    }
    return dates;
}

export function preparePlay(row, rawBars) {
    const prices = [row.price, row.tp1_price, row.tp2_price, row.exit_price];
    if (prices.some(price => price == null || String(price).trim() === '' || !Number.isFinite(Number(price)) || Number(price) <= 0)) {
        throw new Error('Recorded prices unavailable');
    }
    const entry = Date.parse(row.timestamp), close = Date.parse(row.closed_at);
    const events = [
        { time: Date.parse(row.tp1_at), price: Number(row.tp1_price), stage: 2, label: 'TP1' },
        { time: Date.parse(row.tp2_at), price: Number(row.tp2_price), stage: 3, label: 'TP2' },
        { time: close, price: Number(row.exit_price), stage: 4, label: 'TP3' }
    ];
    if (!Number.isFinite(entry) || !Number.isFinite(close) || close <= entry ||
        events.some((e, i) => !Number.isFinite(e.time) || e.time < entry || e.time > close ||
            (i > 0 && e.time < events[i - 1].time))) throw new Error('Recorded timeline unavailable');
    const unique = new Map();
    for (const bar of rawBars) {
        if (!Array.isArray(bar) || bar.length < 5 || !bar.slice(0, 5).every(Number.isFinite)) continue;
        const [time, open, high, low, last] = bar;
        if (time < entry || time + MINUTE > close || low <= 0 || high < Math.max(open, last) || low > Math.min(open, last)) continue;
        unique.set(time, { time, open, high, low, close: last });
    }
    const bars = [...unique.values()].sort((a, b) => a.time - b.time);
    // Compress closed-market gaps, preserving real timestamps in the readout.
    const slots = [...new Set([entry, ...bars.flatMap(b => [b.time, b.time + MINUTE]), close])].sort((a, b) => a - b);
    function position(time) {
        let lo = 0, hi = slots.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (slots[mid] <= time) lo = mid; else hi = mid; }
        return (lo + Math.max(0, Math.min(1, (time - slots[lo]) / (slots[hi] - slots[lo])))) / (slots.length - 1);
    }
    function timeAt(progress) {
        progress = Math.max(0, Math.min(1, progress));
        const index = Math.min(slots.length - 2, Math.floor(progress * (slots.length - 1)));
        const fraction = progress * (slots.length - 1) - index;
        return slots[index] + fraction * (slots[index + 1] - slots[index]);
    }
    events.forEach(e => { e.position = position(e.time); });
    return { entry, close, entryPrice: Number(row.price), bars, events, position, timeAt };
}

export async function fetchDay(symbol, date) {
    const key = `${symbol}:${date}`;
    if (dayCache.has(key)) return dayCache.get(key);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const request = (async () => {
        try {
            const query = new URLSearchParams({ symbol, date });
            const response = await fetch(`https://api.bluechipsignals.online/api/replay/bars?${query}`, { signal: controller.signal });
            if (!response.ok) throw new Error('Historical candles unavailable');
            const data = await response.json();
            if (!Array.isArray(data.bars) || data.symbol !== symbol || data.date !== date) throw new Error('Historical candles unavailable');
            return data.bars;
        } finally { clearTimeout(timeout); }
    })();
    dayCache.set(key, request);
    // A later close can need more of today's session than this response contains.
    if (date === dayKey(Date.now())) {
        setTimeout(() => { if (dayCache.get(key) === request) dayCache.delete(key); }, 60000);
    }
    if (dayCache.size > 16) dayCache.delete(dayCache.keys().next().value);
    request.catch(() => { dayCache.delete(key); });
    return request;
}

export function createHeroPlay(card, onComplete) {
    const host = card.querySelector('.ac-play-chart');
    const caption = card.querySelector('.ac-play-caption');
    const pauseButton = card.querySelector('.ac-play-pause');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let generation = 0, frame = 0, elapsed = 0, previous = null, ready = false;
    let visible = false, paused = false, model = null, drawing = null, lastStage = null;
    let fallbackTimer = 0;
    const svgNS = 'http://www.w3.org/2000/svg';
    function node(tag, attributes, parent) {
        const el = document.createElementNS(svgNS, tag);
        Object.entries(attributes).forEach(([k, v]) => el.setAttribute(k, v));
        parent.appendChild(el); return el;
    }
    function draw() {
        host.replaceChildren();
        const svg = node('svg', { viewBox: '0 0 360 154', role: 'img', 'aria-label': 'Historical one-minute underlying stock candles and recorded target hits' }, host);
        const values = model.bars.flatMap(b => [b.high, b.low]).concat([model.entryPrice], model.events.map(e => e.price)).filter(v => Number.isFinite(v) && v > 0);
        const min = Math.min(...values), max = Math.max(...values), pad = Math.max((max - min) * 0.12, max * 0.001);
        const y = price => 10 + (max + pad - price) / (max - min + 2 * pad) * 120;
        const x = progress => 8 + progress * 242;
        for (let i = 0; i < 3; i++) node('line', { x1: 8, x2: 250, y1: 10 + i * 60, y2: 10 + i * 60, class: 'ac-play-grid' }, svg);
        const levels = [];
        const labels = [{ price: model.entryPrice, label: 'E', position: 0 }, ...model.events];
        const occupied = [];
        labels.forEach((event, i) => {
            if (!Number.isFinite(event.price) || event.price <= 0) return;
            const py = y(event.price);
            const line = node('line', { x1: 8, x2: 250, y1: py, y2: py, class: 'ac-play-level' }, svg);
            let labelY = py;
            while (occupied.some(v => Math.abs(v - labelY) < 14)) labelY += 14;
            labelY = Math.min(139, labelY); occupied.push(labelY);
            const text = node('text', { x: 258, y: labelY + 3, class: 'ac-play-label' }, svg);
            text.textContent = `${event.label} ${event.price.toFixed(2)}`;
            const marker = node('circle', { cx: x(event.position), cy: py, r: 2.8, class: 'ac-play-hit', visibility: i === 0 ? 'visible' : 'hidden' }, svg);
            levels.push({ line, marker, event, entry: i === 0 });
        });
        const width = Math.max(0.7, Math.min(5, 260 / model.bars.length));
        const candles = model.bars.map(bar => {
            const group = node('g', { class: bar.close >= bar.open ? 'ac-play-up' : 'ac-play-down', visibility: 'hidden' }, svg);
            const px = x(model.position(bar.time + MINUTE / 2));
            node('line', { x1: px, x2: px, y1: y(bar.high), y2: y(bar.low) }, group);
            node('rect', { x: px - width / 2, y: y(Math.max(bar.open, bar.close)), width, height: Math.max(1, Math.abs(y(bar.open) - y(bar.close))) }, group);
            return { group, end: bar.time + MINUTE };
        });
        const cursor = node('line', { x1: 8, x2: 8, y1: 6, y2: 133, class: 'ac-play-cursor' }, svg);
        const readout = node('text', { x: 8, y: 151, class: 'ac-play-label' }, svg);
        return { candles, levels, cursor, readout, x, shown: 0, minute: null };
    }
    function update(progress) {
        const time = model.timeAt(progress);
        const reached = model.events.filter(e => e.time <= time);
        const stage = reached.length ? reached[reached.length - 1].stage : 1;
        if (lastStage !== stage) {
            lastStage = stage;
            card.dataset.stage = String(stage);
            card.dataset.event = ['signal', 'tp1', 'tp2', 'tp3'][stage - 1];
            card.querySelectorAll('.ac-tp[data-tp]').forEach(chip => {
                const hit = Number(chip.dataset.tp) < stage;
                chip.classList.toggle('is-reached', hit);
                chip.setAttribute('aria-label', `${chip.textContent}, ${hit ? 'recorded hit reached' : 'not yet reached in playback'}`);
            });
        }
        if (!drawing) return;
        if (drawing.time !== undefined && time < drawing.time) {
            drawing.candles.forEach(c => c.group.setAttribute('visibility', 'hidden'));
            drawing.shown = 0;
        }
        drawing.time = time;
        while (drawing.shown < drawing.candles.length && drawing.candles[drawing.shown].end <= time) {
            drawing.candles[drawing.shown++].group.setAttribute('visibility', 'visible');
        }
        drawing.levels.forEach(l => {
            const hit = l.entry || l.event.time <= time;
            l.marker.setAttribute('visibility', hit ? 'visible' : 'hidden');
            l.line.classList.toggle('is-hit', hit && !l.entry);
        });
        const px = drawing.x(progress);
        drawing.cursor.setAttribute('x1', px); drawing.cursor.setAttribute('x2', px);
        const minute = Math.floor(time / MINUTE);
        if (drawing.minute !== minute) {
            drawing.minute = minute;
            drawing.readout.textContent = clockFormat.format(new Date(time)) + ' ET';
        }
    }
    function tick(now) {
        frame = 0;
        if (!ready || !visible || paused || document.hidden) { previous = null; return; }
        if (previous !== null) elapsed += Math.max(0, Math.min(now - previous, 100));
        previous = now;
        const duration = reduceMotion.matches ? 7000 : PLAY_MS + HOLD_MS;
        update(reduceMotion.matches ? 1 : Math.min(1, elapsed / PLAY_MS));
        if (elapsed >= duration) { ready = false; previous = null; onComplete(); return; }
        frame = requestAnimationFrame(tick);
    }
    function resume() {
        previous = null;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        if (ready && visible && !paused && !document.hidden) frame = requestAnimationFrame(tick);
    }
    pauseButton.addEventListener('click', () => {
        paused = !paused;
        pauseButton.textContent = paused ? 'Resume' : 'Pause';
        pauseButton.setAttribute('aria-pressed', String(paused));
        resume();
    });
    document.addEventListener('visibilitychange', resume);
    reduceMotion.addEventListener('change', () => { if (ready) { elapsed = 0; update(reduceMotion.matches ? 1 : 0); resume(); } });
    const observer = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; resume(); });
    observer.observe(card);

    async function start(row) {
        const token = ++generation;
        ready = false; elapsed = 0; previous = null; lastStage = null; drawing = null;
        if (frame) cancelAnimationFrame(frame);
        clearTimeout(fallbackTimer);
        host.replaceChildren();
        caption.textContent = 'Loading historical stock candles…';
        try { model = preparePlay(row, []); } catch {
            caption.textContent = 'Recorded timeline unavailable';
            card.dataset.stage = '4';
            card.querySelectorAll('.ac-tp').forEach(chip => chip.classList.remove('is-reached'));
            return;
        }
        update(0);
        // Milestones can still play if historical candles cannot be retrieved.
        // Don't let a provider outage stall the real-trade carousel.
        function begin(bars) {
            if (token !== generation || ready) return;
            model = preparePlay(row, bars);
            if (model.bars.length) {
                drawing = draw();
                caption.textContent = '1-min stock candles · accelerated · recorded target hits';
            } else {
                caption.textContent = 'Candles unavailable · showing recorded trade events';
                const note = document.createElement('span');
                note.className = 'ac-play-empty';
                note.textContent = 'The signal’s recorded timeline is shown below.';
                host.appendChild(note);
            }
            ready = true; update(reduceMotion.matches ? 1 : 0); resume();
        }
        fallbackTimer = setTimeout(() => begin([]), 11000);
        try {
            const dates = tradingDates(model.entry, model.close);
            const daily = [];
            // Sequential requests respect the replay API's upstream burst limit.
            for (const date of dates) {
                if (token !== generation) return;
                const bars = await fetchDay(String(row.stock || '').toUpperCase(), date);
                if (!bars.length) throw new Error('Incomplete historical coverage');
                daily.push(...bars);
            }
            if (token !== generation) return;
            clearTimeout(fallbackTimer); begin(daily);
        } catch {
            if (token !== generation) return;
            clearTimeout(fallbackTimer); begin([]);
        }
    }
    return { start };
}

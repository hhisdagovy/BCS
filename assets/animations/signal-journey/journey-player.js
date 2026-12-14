// All views are inert illustrations. Seeking uses the same clock as playback.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const key = document.body.dataset.story;
const tl = gsap.timeline({ paused: true });
window.__timelines = { journey: tl };
let inView = false;
const el = id => document.getElementById(id);
const events = [...el('thread').children];
const ticker = document.body.dataset.record.split(' ')[0];
const points = JSON.parse(el('history').dataset.points);
const money = cents => '$' + (cents / 100).toFixed(2);
const entry = Math.round(Number(el('limit-open').dataset.price.slice(1)) * 100);
// Each Telegram attachment contains only candles closed by that alert.
for (const plot of document.querySelectorAll('[data-bars]')) {
    const bars = JSON.parse(plot.dataset.bars);
    const levels = plot.dataset.levels.split(',').map(pair => pair.split(':'));
    const prices = levels.map(([, price]) => Number(price));
    const lo = Math.min(...bars.map(b => b[4]), ...prices);
    const hi = Math.max(...bars.map(b => b[3]), ...prices);
    const y = value => 192 - 153 * (value - lo) / Math.max(.01, hi - lo);
    const pitch = 190 / bars.length;
    const w = Math.min(3.4, pitch * .32);
    bars.forEach(([first, last, open, high, low, close], i) => {
        const candle = document.createElementNS(plot.namespaceURI, 'path');
        const x = 47 + (i + .5) * pitch;
        const top = y(Math.max(open, close)), bottom = y(Math.min(open, close));
        candle.setAttribute('d', 'M'+x+' '+y(high)+'V'+y(low)+' M'+(x-w)+' '+top+'h'+2*w+'V'+bottom+'h'+(-2*w)+'Z');
        candle.setAttribute('class', close >= open ? 'up' : 'down');
        candle.dataset.first = first;
        candle.dataset.last = last;
        plot.appendChild(candle);
    });
    levels.forEach(([name, price], i) => {
        const color = i === 0 ? '#e5e7eb' : name === 'STOP' ? '#ff5757' : '#22c55e';
        const label = document.createElementNS(plot.namespaceURI, 'text');
        const line = document.createElementNS(plot.namespaceURI, 'path');
        line.setAttribute('d', 'M48 ' + y(price) + 'H240');
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-dasharray', '3 3');
        line.setAttribute('stroke-width', '.8');
        label.textContent = name;
        label.setAttribute('x', 20);
        label.setAttribute('y', y(price) + 2);
        label.setAttribute('fill', color);
        label.setAttribute('font-size', 7);
        plot.append(line, label);
    });
}

const entryTime = 21.35;
const stages = [[.48, 'Alert received'], [7.98, 'Order entry'],
    [entryTime + 6.5, 'Order placed'], [entryTime + 9.6, 'Track position', entryTime + 12.9]];
const market = { index: 0 };
const ease = 'power3.out';
const show = (id, time) => tl.set('#' + id, { opacity: 1 }, time);
const hide = (id, time) => tl.set('#' + id, { opacity: 0 }, time);
const slide = (id, time, y) => tl.fromTo('#' + id, { y, opacity: 1 },
    { y: 0, opacity: 1, duration: .46, ease, immediateRender: false }, time);
function press(id, time, x, y) {
    if (!['investing', 'chain', 'pick', 'banner-exit', 'banner-tp1', 'banner-tp2'].includes(id)) {
        tl.to('#' + id, { opacity: .72, duration: .09 }, time);
        tl.to('#' + id, { opacity: 1, duration: .16 }, time + .1);
    }
    tl.fromTo('#touch', { attr: { cx: x, cy: y, r: 10 }, opacity: .95 },
        { attr: { r: 19 }, opacity: 0, duration: .32, ease: 'power1.out', immediateRender: false }, time);
}
function type(keyboard, target, value, time) {
    [...value].forEach((char, i) => {
        const at = time + [0, .21, .39, .65, .82][i];
        const cap = '#' + keyboard + '-' + (char === '.' ? 'point' : char);
        tl.set(cap, { fill: keyboard === 'digits' ? '#dbf6de' : '#bbc3cc' }, at);
        tl.to(cap, { fill: '#fff', duration: .15 }, at + .07);
        tl.set('#' + target, { textContent: (keyboard === 'digits' ? '$' : '') + value.slice(0, i + 1) }, at);
        if (keyboard === 'letters') {
            const probe = el('query');
            probe.textContent = value.slice(0, i + 1);
            tl.set('#caret', { x: probe.getComputedTextLength() + 1 }, at);
            probe.textContent = '';
        }
    });
}
function switchApp(from, to, time, dir) {
    const a = '#' + from, b = '#' + to;
    tl.set(b, { x: 304 * dir, scale: .84, y: 0, opacity: 1 }, time);
    tl.to(a, { x: -55 * dir, scale: .84, duration: .24, ease: 'power1.inOut' }, time);
    tl.to(b, { x: 230 * dir, duration: .24, ease: 'power1.inOut' }, time);
    tl.to(a, { x: -304 * dir, duration: .37, ease: 'power2.out' }, time + .24);
    tl.to(b, { x: 0, duration: .37, ease: 'power2.out' }, time + .24);
    tl.to(b, { scale: 1, duration: .28, ease }, time + .49);
    hide(from, time + .62);
    systemInk(to === 'channel' ? 'white' : 'black', time + .57);
}
const systemInk = (color, at) => tl.set('#system-icons', { color }, at);
function push(id, time) {
    tl.fromTo('#' + id, { x: 302, opacity: 1 },
        { x: 0, opacity: 1, duration: .44, ease, immediateRender: false }, time);
}
function order(side, time) {
    const buy = side === 'open';
    press(buy ? 'choose-contract' : 'start-close', time, buy ? 245 : 154, buy ? 407 : 557);
    slide('ticket-' + side, time + .13, 578);
    slide('digits', time + .42, 240);
    tl.set('#review-' + side, { opacity: .35 }, time);
    tl.set('#digits-1', { fill: '#dbf6de' }, time + .76);
    tl.to('#digits-1', { fill: '#fff', duration: .17 }, time + .85);
    show('quantity-' + side, time + .76);
    tl.set('#cursor-' + side, { y: 58 }, time + 1.02);
    const limit = 'limit-' + side;
    type('digits', limit, el(limit).dataset.price.slice(1), time + 1.25);
    show('amount-' + side, time + 2.03);
    show('review-' + side, time + 2.03);
    hide('cursor-' + side, time + 2.03);
    press('review-' + side, time + 3.15, 148, 390);
    tl.to('#digits', { y: 240, duration: .28, ease: 'power1.in' }, time + 3.23);
    hide('digits', time + 3.52);
    show('summary-' + side, time + 3.52);
    tl.fromTo('#sheet-' + side, { y: 50 }, { y: 0, duration: .32, ease, immediateRender: false }, time + 3.52);
    // The order follows the upward drag, then clears the screen after release.
    const swipe = time + 5.69;
    tl.fromTo('#touch', { attr: { cx: 155, cy: 523, r: 14 }, opacity: 1 },
        { attr: { cx: 155, cy: 261, r: 17 }, opacity: .95, duration: .49,
          immediateRender: false, ease: 'power1.in' }, swipe);
    tl.to('#sheet-' + side, { y: -262, duration: .49, ease: 'power1.in' }, swipe);
    tl.to('#touch', { opacity: 0, duration: .12 }, swipe + .49);
    tl.to('#sheet-' + side, { y: -565, duration: .27, ease: 'power1.out' }, swipe + .49);
    show('swipe-mask-' + side, swipe);
    hide('swipe-mask-' + side, swipe + .61);
    systemInk('white', swipe + .61);
    tl.set('#time-' + side, {fill: 'white'}, swipe + .61);
    show('status-' + side, time + 6.5);
    show('pending-' + side, time + 6.5);
    tl.to('#spin-' + side, { rotation: 540, svgOrigin: '155 230', duration: 1.12, ease: 'none' }, time + 6.5);
    hide('pending-' + side, time + 7.62);
    slide('filled-' + side, time + 7.62, 450);
}

gsap.set('#channel,#order-open,#order-close,#monitor', { svgOrigin: '155 333', clipPath: 'url(#screen-clip)' });
tl.fromTo('#notification-entry', { y: 25, opacity: 0, scale: .94, svgOrigin: '155 271' },
    { y: 0, opacity: 1, scale: 1, duration: .56, ease: 'back.out(1.15)' }, .48);
press('notification-entry', 2.57, 180, 284);
tl.fromTo('#channel', { scale: .74, y: 38, opacity: 0 },
    { scale: 1, y: 0, opacity: 1, duration: .46, ease }, 2.72);
hide('lock', 3.2);
const scrollToPost = event => 628 - Number(event.dataset.bottom);
tl.fromTo('#thread', { y: 12 }, { y: scrollToPost(events[0]), duration: .75, ease }, 3.63);
switchApp('channel', 'order-open', 7.25, 1);
press('investing', 9.25, 241, 66);
push('search', 9.43);
slide('letters', 9.67, 240);
type('letters', 'query', ticker, 10.16);
show('result', 11.14);
hide('caret', 11.14);
press('result', 12, 90, 248);
tl.to('#letters', { y: 240, duration: .23 }, 12.1);
hide('letters', 12.34);
push('stock', 12.19);
press('trade', 14.65, 224, 553);
tl.fromTo('#trade-menu', { y: 18, opacity: 0 },
    { y: 0, opacity: 1, duration: .24, ease, immediateRender: false }, 14.78);
systemInk('white', 14.9);
tl.set('#time-open', { fill: 'white' }, 14.9);
press('trade-options', 16.14, 213, 397);
slide('chain', 16.31, 624);
hide('trade-menu', 16.78);
systemInk('black', 16.78);
tl.set('#time-open', { fill: 'black' }, 16.78);
press('chain', 18, 110, 112);
push('pick', 18.16);
press('pick', 19.08, el('pick').dataset.side === 'Call' ? 189 : 252, 165);
show('right-selected', 19.19);
slide('strikes', 19.22, 52);
order('open', entryTime);
press('done-open', entryTime + 9.44, 155, 490);
slide('monitor', entryTime + 9.6, 650);
systemInk('black', entryTime + 10);
hide('order-open', entryTime + 10.1);

let next = entryTime + 10.4;
const cues = [[3.2, 0, 'entry']];

for (const event of events.slice(1)) {
    const index = points.findIndex(p => p[0] === Number(event.dataset.event));
    const time = next + (events.length === 2 ? 7 : 3.1);
    const banner = 'banner-' + event.id;
    tl.to(market, { index, ease: 'none', duration: time - next }, next);
    slide(banner, time, -148);
    const exit = event.id === 'exit';
    if (exit) stages.push([time, 'Exit alert']);
    const open = time + 1.85;
    press(banner, open - .14, 148, 96);
    switchApp('monitor', 'channel', open, -1);
    cues.push([open, 0, event.id]);
    tl.set('#chat-clock', { textContent: event.querySelector('.message-time').textContent.split(' ')[0] }, open);
    show(event.id, open);
    tl.to('#thread', { y: scrollToPost(event), duration: .72, ease: 'power2.inOut' }, open);
    if (!exit) {
        hide(banner, open + .76);
        switchApp('channel', 'monitor', open + 2.4, 1);
    }
    next = time + (exit ? 2.4 : 5.1);
}
document.body.dataset.cues = JSON.stringify(cues);
const closeTime = next + 6.1;
switchApp('channel', 'order-close', closeTime - 2.76, 1);
order('close', closeTime);
stages.push([closeTime + 7.62, 'Position closed']);
tl.to('#order-close', { opacity: 0, duration: .42 }, closeTime + 11.65);
window.__journeyDuration = tl.duration();

// The chart advances through observed stock closes. Never interpolate an option quote.
const zone = { timeZone: 'America/New_York' };
const dateFormat = new Intl.DateTimeFormat('en-US', { ...zone, month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat('en-US', { ...zone, hour: 'numeric', minute: '2-digit' });
let lastIndex = -1;
function drawPosition() {
    const index = Math.floor(market.index);
    if (index === lastIndex) return;
    lastIndex = index;
    const [at, price] = points[index];
    const stamp = clock.format(at);
    el('market-clock').textContent = stamp.split(' ')[0];
    el('asof').textContent = dateFormat.format(at) + ' · ' + stamp + ' ET';
    el('quote').textContent = '$' + price.toFixed(2);
    const current = events.findLast(e => +e.dataset.event <= at);
    const alert = el('banner-' + current.id)?.dataset;
    const change = Number(alert?.percent ?? 0);
    el('mark').textContent = money(alert?.premium ?? entry);
    el('change').textContent = alert ? alert.percent + '%' : 'At entry';
    el('change').setAttribute('fill', change < 0 ? '#db4b18' : change > 0 ? '#009b06' : '#111');
    const data = points.slice(0, index + 1).map(p => p[1]);
    const low = Math.min(...data), high = Math.max(...data);
    const path = data.map((v, i) => [12 + 286 * i / (points.length - 1),
        314 - 57 * (2 * v - high - low) / Math.max(.25, high - low)]);
    el('history').setAttribute('d', 'M' + path.join('L'));
    const color = price < data[0] ? '#ff5100' : '#00c805';
    el('history').setAttribute('stroke', color);
    el('point').setAttribute('fill', color);
    el('point').setAttribute('cx', path[index][0]);
    el('point').setAttribute('cy', path[index][1]);
}
function post(type, data = {}) {
    parent.postMessage({ type, key, ...data }, location.origin);
}
function reconcile() {
    if (!inView || document.hidden || reduced.matches) tl.pause();
    else if (tl.progress() === 1) advance();
    else tl.play();
}
function advance() {
    if (key === 'targets') tl.restart();
    else post('bcs-journey-next');
}
function reportHeight() {
    post('bcs-journey-height', { height: Math.ceil(document.body.getBoundingClientRect().height) });
}
addEventListener('message', event => {
    if (event.source !== parent || event.origin !== location.origin) return;
    if (event.data?.type === 'bcs-journey-seek' && !reduced.matches && event.data.key === key) {
        const stage = stages[event.data.index];
        if (stage) tl.seek(stage[2] ?? stage[0] + .64, false);
    }
    if (event.data?.type === 'bcs-journey-visibility') {
        if (event.data.rewind === true && !reduced.matches) tl.pause(0, false);
        // A new example selected while paused should open on a legible alert.
        if (event.data.paused && !reduced.matches && tl.time() === 0) tl.pause(1, false);
        inView = event.data.visible === true;
        reconcile();
    }
    if (event.data?.type === 'bcs-journey-layout') {
        const h = Number(event.data.height);
        if (Number.isFinite(h) && h >= 260 && h <= 740) {
            document.documentElement.style.setProperty('--stage-height', h + 'px');
        }
    }
});
document.addEventListener('visibilitychange', reconcile);
reduced.addEventListener('change', () => { reconcile(); reportHeight(); });
tl.eventCallback('onComplete', () => {
    if (inView && !document.hidden && !reduced.matches) advance();
});
new ResizeObserver(reportHeight).observe(document.body);
// Opacity alone leaves hundreds of SVG text runs in WebKit's render tree.
// Keep both screens during crossfades and app switches, including on backward seeks.
const screens = document.querySelectorAll('#lock, g[opacity="0"]');
function syncScreens() {
    for (const screen of screens) {
        const visible = Number(screen.style.opacity || screen.getAttribute('opacity') || 1) > 0;
        const display = visible ? '' : 'none';
        if (screen.style.display !== display) screen.style.display = display;
    }
}

let lastTick = -1;
function publishProgress() {
    syncScreens();
    drawPosition();
    const time = tl.time();
    const tick = Math.floor(time * 20);
    if (tick === lastTick) return;
    lastTick = tick;
    post('bcs-journey-progress', {
        time, duration: tl.duration(), stage: stages.filter(([at]) => time >= at).length - 1
    });
}
tl.eventCallback('onUpdate', publishProgress);
post('bcs-journey-ready', { record: document.body.dataset.record, labels: stages.map(([, label]) => label) });
publishProgress();

reconcile();

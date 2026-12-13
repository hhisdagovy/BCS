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
const stages = [[.48, 'Alert received'], [7.78, 'Order entry', 15], [19, 'Order placed'], [22, 'Track position', 25.5]];
const market = { index: 0 };
const ease = 'power3.out';
const show = (id, time) => tl.set('#' + id, { opacity: 1 }, time);
const hide = (id, time) => tl.set('#' + id, { opacity: 0 }, time);
const slide = (id, time, y) => tl.fromTo('#' + id, { y, opacity: 1 },
    { y: 0, opacity: 1, duration: .46, ease, immediateRender: false }, time);
function press(id, time, x, y) {
    tl.to('#' + id, { opacity: .62, duration: .09 }, time);
    tl.to('#' + id, { opacity: 1, duration: .16 }, time + .1);
    tl.fromTo('#touch', { attr: { cx: x, cy: y, r: 10 }, opacity: .95 },
        { attr: { r: 19 }, opacity: 0, duration: .32, ease: 'power1.out', immediateRender: false }, time);
}
function type(keyboard, target, value, time) {
    [...value].forEach((char, i) => {
        const at = time + [0, .21, .39, .65, .82][i];
        const cap = '#' + keyboard + '-' + (char === '.' ? 'point' : char);
        tl.set(cap, { fill: '#949da7' }, at);
        tl.to(cap, { fill: '#494e55', duration: .15 }, at + .07);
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
}
function order(side, time) {
    const limit = 'limit-' + side;
    press(side === 'open' ? 'choose-contract' : 'start-close', time, 164, 585);
    slide('ticket-' + side, time + .13, 578);
    slide('digits', time + .48, 238);
    tl.set('#review-' + side, { opacity: .4 }, time);
    type('digits', limit, el(limit).dataset.price.slice(1), time + .94);
    show('amount-' + side, time + 1.67);
    show('review-' + side, time + 1.67);
    press('review-' + side, time + 3.26, 148, 390);
    tl.to('#digits', { y: 240, duration: .26, ease: 'power1.in' }, time + 3.37);
    hide('digits', time + 3.64);
    slide('summary-' + side, time + 3.56, 578);
    press('submit-' + side, time + 6.32, 171, 585);
    show('status-' + side, time + 6.5);
    show('pending-' + side, time + 6.5);
    tl.to('#spin-' + side, { rotation: 540, svgOrigin: '155 171', duration: 1.12, ease: 'none' }, time + 6.5);
    hide('pending-' + side, time + 7.62);
    slide('filled-' + side, time + 7.62, 8);
}

gsap.set('#channel,#order-open,#order-close,#monitor', { svgOrigin: '155 333', clipPath: 'url(#screen-clip)' });
tl.fromTo('#notification-entry', { y: 25, opacity: 0, scale: .94, svgOrigin: '155 271' },
    { y: 0, opacity: 1, scale: 1, duration: .56, ease: 'back.out(1.15)' }, .48);
press('notification-entry', 2.57, 180, 284);
tl.fromTo('#channel', { scale: .74, y: 38, opacity: 0 },
    { scale: 1, y: 0, opacity: 1, duration: .46, ease }, 2.72);
hide('lock', 3.2);
tl.fromTo('#thread', { y: 98 }, { y: 0, duration: .75, ease }, 3.63);
switchApp('channel', 'order-open', 7, 1);
show('search', 7);
show('caret', 7);
slide('letters', 7.85, 240);
type('letters', 'query', ticker, 8.29);
show('result', 9.26);
hide('caret', 9.26);
press('result', 10, 90, 273);
tl.to('#letters', { y: 240, duration: .24 }, 10.09);
tl.fromTo('#pick', { x: 300, opacity: 1 }, { x: 0, opacity: 1, duration: .43, ease, immediateRender: false }, 10.14);
tl.to('#search', { x: -72, duration: .43, ease }, 10.14);
hide('letters', 10.35);
hide('search', 10.58);
order('open', 12.5);
slide('monitor', 22, 650);
hide('order-open', 22.5);

let next = 23;
const cues = [[3.2, 0, 'entry']];
let previous = 'entry';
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
    hide(previous, open);
    slide(event.id, open, 120);
    previous = event.id;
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
    const change = Number(el('banner-' + current.id)?.dataset.change || 0);
    el('mark').textContent = money(entry + change);
    el('change').textContent = current.id === 'entry' ? 'At entry' :
        (change >= 0 ? '+' : '−') + Math.abs(change / entry * 100).toFixed(1) + '%';
    el('change').setAttribute('fill', change < 0 ? '#ff8b86' : change > 0 ? '#85e3c5' : '#edf2f5');
    const data = points.slice(0, index + 1).map(p => p[1]);
    const low = Math.min(...data), high = Math.max(...data);
    const path = data.map((v, i) => [37 + 236 * i / (points.length - 1),
        309 - 49 * (2 * v - high - low) / Math.max(.25, high - low)]);
    el('history').setAttribute('d', 'M' + path.join('L'));
    el('history').setAttribute('stroke', price < data[0] ? '#ff8b86' : '#85e3c5');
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
        if (event.data.rewind === true && !reduced.matches) tl.pause(0);
        // A new example selected while paused should open on a legible alert.
        if (event.data.paused && !reduced.matches && tl.time() === 0) tl.pause(1);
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
let lastTick = -1;
function publishProgress() {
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

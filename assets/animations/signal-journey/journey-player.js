// One seekable clock. The broker views are inert SVG illustrations.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const key = document.body.dataset.story;
const cues = JSON.parse(document.body.dataset.cues);
const tl = gsap.timeline({ paused: true });
window.__timelines = { journey: tl };
let inView = false;

function customerReplay() {
    const device = '#device-front';
    const ease = 'power3.out';
    const show = (target, time) => tl.set(target, { opacity: 1 }, time);
    const hide = (target, time) => tl.set(target, { opacity: 0 }, time);
    const press = (target, time) => {
        tl.set(target, { opacity: .58 }, time);
        tl.to(target, { opacity: 1, duration: .12 }, time + .09);
    };
    const keypress = (target, time) => {
        tl.set(target, { fill: '#8d969f' }, time);
        tl.to(target, { fill: '#42464c', duration: .11 }, time + .07);
    };
    const sheet = (target, time, y = 578) => {
        tl.set(target, { opacity: 1, y }, time);
        tl.to(target, { y: 0, duration: .4, ease }, time);
    };
    // Follow the bottom-edge drag, coast to the adjacent app, then expand.
    // The fixed outer screen mask keeps both app surfaces inside one bezel.
    // Set pivots once in screen coordinates, before any app is offscreen.
    gsap.set('#channel,#order-open,#order-close', { svgOrigin: '155 333' });
    function switchApp(from, to, time, direction) {
        tl.set(to, { x: 303 * direction, scale: .83, opacity: 1 }, time);
        tl.to(from, { x: -54 * direction, scale: .83, duration: .23,
            ease: 'power1.inOut' }, time);
        tl.to(to, { x: 232 * direction, duration: .23, ease: 'power1.inOut' }, time);
        tl.to(from, { x: -303 * direction, duration: .34, ease: 'power2.out' }, time + .23);
        tl.to(to, { x: 0, duration: .34, ease: 'power2.out' }, time + .23);
        tl.to(to, { scale: 1, duration: .26, ease }, time + .47);
        hide(from, time + .58);
    }
    function order(side, time) {
        const ticket = '#ticket-' + side;
        const limit = '#limit-' + side;
        const review = '#review-' + side;
        const value = document.querySelector(limit).textContent.slice(1);
        press(side === 'open' ? '#choose-contract' : '#start-close', time);
        sheet(ticket, time + .12);
        sheet('#digits', time + .45, 240);
        tl.set(review, { opacity: .42 }, time);
        [...value].forEach((digit, i) => {
            const at = time + .88 + i * .19;
            keypress('#digits-' + (digit === '.' ? 'point' : digit), at);
            if (i) hide(limit + '-' + i, at);
            show(i === value.length - 1 ? limit : limit + '-' + (i + 1), at);
        });
        show('#amount-' + side + ',' + review, time + 1.45);
        press(review, time + 3.65);
        tl.to('#digits', { y: 240, duration: .24, ease: 'power1.in' }, time + 3.75);
        hide('#digits,#cursor-' + side, time + 4);
        sheet('#summary-' + side, time + 3.91);
        press('#submit-' + side, time + 6.33);
        show('#status-' + side, time + 6.5);
        hide('#pending-' + side, time + 7.8);
        show('#filled-' + side, time + 7.8);
    }
    function postAt(index, time) {
        const [, bottom, id] = cues[index];
        show('#' + id, time);
        const from = 628 - cues[index - 1][1];
        // Leave room for the morning date pill below the pinned header.
        const to = (id === 'exit' ? 614 : 628) - bottom;
        // Constant travel under the finger, then a decelerating release.
        tl.to('#thread', { y: from + (to - from) * .55, duration: .23, ease: 'none' }, time);
        tl.to('#thread', { y: to, duration: .55, ease: 'power2.out' }, time + .23);
        const clockTime = id === 'exit' ? 38.32 : time;
        hide('#clock-' + (index - 1), clockTime);
        show('#clock-' + index, clockTime);
    }

    tl.fromTo('#notification-entry', { opacity: 0, y: 25 }, { opacity: 1, y: 0, duration: .4, ease }, 5.55);
    press('#notification-entry', 7.45);
    tl.set('#thread', { y: 628 - cues[0][1] }, 7.55);
    sheet('#channel', 7.56, 666);
    hide('#date-entry,#time-entry,#notification-entry', 8.1);

    switchApp('#channel', '#order-open', 12.25, 1);
    sheet('#letters', 13.1, 240);
    [...'CRM'].forEach((letter, i) => {
        const time = 13.66 + i * .24;
        keypress('#letters-' + letter, time);
        show('#letter-' + letter, time);
        tl.set('#caret', { x: (i + 1) * 12 }, time);
    });
    show('#result', 14.24);
    press('#result', 15.26);
    tl.to('#letters', { y: 240, duration: .25, ease: 'power1.in' }, 15.35);
    tl.set('#pick', { x: 300, opacity: 1 }, 15.4);
    tl.to('#pick', { x: 0, duration: .42, ease }, 15.4);
    tl.to('#search', { x: -72, duration: .42, ease }, 15.4);
    hide('#search', 15.85);
    order('open', 17.35);

    switchApp('#order-open', '#channel', 27, -1);
    tl.to(device, { scale: .93, rotation: -2, svgOrigin: '155 333', duration: .76, ease: 'power2.inOut' }, 27.65);
    postAt(1, cues[1][0]);
    postAt(2, cues[2][0]);
    const morning = cues[3][0];
    tl.to('#shade', { opacity: 1, duration: .54 }, morning - .65);
    hide('#channel', morning - .1);
    show('#morning', morning - .1);
    tl.to('#shade', { opacity: 0, duration: .4 }, morning);
    tl.from('#notification-exit', { y: 20, opacity: 0, duration: .4 }, morning + .2);
    tl.to(device, { scale: 1, rotation: 0, duration: .72, ease: 'power2.inOut' }, morning + .48);
    press('#notification-exit', 38.2);
    sheet('#channel', 38.32, 666);
    hide('#morning', 38.74);
    postAt(3, 38.77);
    switchApp('#channel', '#order-close', 43.95, 1);
    order('close', 47);
    tl.to(device, { opacity: 0, duration: .27 }, 57.73);
}

if (key === 'targets') {
    customerReplay();
    // Keep the recorded cue spacing, starting on the lock screen.
    tl.shiftChildren(-5);
} else {
    tl.fromTo('#notification-entry', { opacity: 0, y: 28 },
        { opacity: 1, y: 0, duration: .48, ease: 'power3.out' }, .48);
    // Slide the opaque app over the lock screen, then scroll the actual message thread.
    tl.set('#channel', { opacity: 1, y: 666 }, 3.44);
    tl.to('#channel', { y: 0, duration: .56, ease: 'power3.inOut' }, 3.45);
    // Let the photo settle, then expose the entire caption. Keep each older post
    // fixed in the scrollback, including its own time and historical chart.
    const [, entryBottom] = cues[0];
    tl.to('#thread', { y: 628 - entryBottom, duration: .75, ease: 'power2.inOut' }, 5.25);
    cues.slice(1).forEach(([time, bottom, id], i) => {
        tl.set('#' + id, { opacity: 1 }, time);
        tl.to('#thread', { y: 628 - bottom, duration: .62, ease: 'power3.inOut' }, time);
        tl.set('#clock-' + i, { opacity: 0 }, time + .31);
        tl.set('#clock-' + (i + 1), { opacity: 1 }, time + .31);
    });
    const finish = cues[cues.length - 1][0] + 5;
    tl.to('#notification-entry', { opacity: 0, duration: .1 }, finish - .2);
    tl.to('#channel', { y: 666, duration: .52, ease: 'power3.inOut' }, finish);
}
window.__journeyDuration = tl.duration();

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
// The phone owns both the recording and the guide. Use recorded post cues
// for Telegram and the actual order status transitions for the broker.
const exits = {
    'initial-stop': 'Initial stop', 'trailing-stop': 'Trailing stop',
    continuation: 'Next-day exit', thursday: 'Thursday close', 'spy-eod': 'Session close'
};
const stages = key === 'targets'
    ? [[.55, 'Alert received'], [17.35 + 6.5 - 5, 'Order placed'],
       [cues[1][0] - 5, 'Targets reached'], [47 + 7.8 - 5, 'Position closed']]
    : [[.48, 'Alert received'], [3.45, 'Entry details'],
       ...cues.slice(1).map(([time, , id]) => [time, id === 'exit' ? exits[key] : id.toUpperCase() + ' update'])];
let lastTick = -1;
function publishProgress() {
    const time = tl.time();
    const tick = Math.floor(time * 20);
    if (tick === lastTick) return;
    lastTick = tick;
    post('bcs-journey-progress', {
        time, duration: tl.duration(), stage: stages.filter(([at]) => time >= at).length - 1
    });
}
tl.eventCallback('onUpdate', publishProgress);
post('bcs-journey-ready', { labels: stages.map(([, label]) => label) });
publishProgress();

reconcile();

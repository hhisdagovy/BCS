const main = document.getElementById('main');
const intro = main?.querySelector(':scope > .dd-welcome');
const deck = main?.querySelector('[data-dashboard-deck]');
const media = matchMedia('(min-width:1060px) and (min-height:640px) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
const SNAP_RADIUS = 44;
const GAP = 12;

if (intro && deck) {
    const anchors = [...deck.querySelectorAll('.dd-deck-anchor')];
    const cards = [...deck.querySelectorAll('.dd-deck-card')];
    let inset = 0, lastY = scrollY, startY = null, timer = 0, snapTarget = null;
    let pauseUntil = 0;
    cards.forEach((card, i) => card.style.setProperty('--dd-card-layer', i + 1));

    function measure() {
        if (!media.matches) return;
        inset = Math.ceil(intro.getBoundingClientRect().height) + GAP;
        main.style.setProperty('--dd-deck-inset', inset + 'px');
        for (const card of cards) card.style.setProperty('--dd-card-height', Math.ceil(card.getBoundingClientRect().height) + 'px');
    }

    function sync() {
        clearTimeout(timer);
        startY = snapTarget = null;
        lastY = scrollY;
        main.toggleAttribute('data-deck-ready', media.matches);
        measure();
    }
    const observer = new ResizeObserver(measure);
    for (const element of [intro, ...cards]) observer.observe(element);
    media.addEventListener('change', sync);
    sync();

    function settle() {
        const y = scrollY;
        const from = startY;
        startY = null;
        if (snapTarget !== null) { snapTarget = null; return; }
        if (from === null || performance.now() < pauseUntil || document.querySelector('dialog[open]')) return;
        const bottom = document.documentElement.scrollHeight - innerHeight;
        const target = anchors.map(anchor => Math.max(0, Math.min(bottom, anchor.getBoundingClientRect().top + y - inset)))
            .filter(point => Math.abs(point - from) > SNAP_RADIUS)
            .sort((a,b) => Math.abs(a - y) - Math.abs(b - y))[0];
        const shift = Math.abs(target - y);
        if (shift >= 2 && shift <= SNAP_RADIUS) {
            snapTarget = target;
            window.scrollTo({top:target, behavior:'smooth'});
        }
    }

    // Native scrolling drives the stack. Only settle close to a card edge
    // after the wheel/trackpad and its momentum have stopped.
    window.addEventListener('scroll', () => {
        if (!media.matches) return;
        if (startY === null) startY = lastY;
        lastY = scrollY;
        clearTimeout(timer);
        timer = setTimeout(settle, 145);
    }, {passive:true});

    window.addEventListener('wheel', () => {
        if (snapTarget === null) return;
        snapTarget = null;
        startY = scrollY;
    }, {passive:true});

    window.addEventListener('keydown', () => { pauseUntil = performance.now() + 550; });
    deck.addEventListener('focusin', event => {
        const element = event.target;
        const card = element.closest('.dd-deck-card');
        if (!media.matches || !card || !element.matches(':focus-visible')) return;
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        if (y >= inset && y < innerHeight && element.contains(document.elementFromPoint(x,y))) return;
        // Keyboard focus can land in a card visually covered by its successor.
        // Reveal it using its original document position, not the sticky offset.
        const anchor = anchors[cards.indexOf(card)];
        const originalY = scrollY + anchor.getBoundingClientRect().top + rect.top - card.getBoundingClientRect().top;
        pauseUntil = performance.now() + 550;
        window.scrollTo({top:originalY - inset - 32, behavior:'instant'});
    });
}

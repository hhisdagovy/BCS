const main = document.getElementById('main');
const intro = main?.querySelector(':scope > .dd-welcome');
const deck = main?.querySelector('[data-dashboard-deck]');
const media = matchMedia('(min-height:560px) and (prefers-reduced-motion:no-preference)');
const phone = matchMedia('(max-width:700px)');

if (intro && deck) {
    const anchors = [...deck.querySelectorAll('.dd-deck-anchor')];
    const cards = [...deck.querySelectorAll('.dd-deck-card')];
    let inset = 0, lastY = scrollY, startY = null, timer = 0, snapTarget = null;
    let pauseUntil = 0, touching = false;
    cards.forEach((card, i) => card.style.setProperty('--dd-card-layer', i + 1));

    function measure() {
        if (!media.matches) return;
        const gap = Number.parseFloat(getComputedStyle(main).getPropertyValue('--dd-deck-gap')) || 12;
        inset = Math.ceil(intro.getBoundingClientRect().height) + gap;
        main.style.setProperty('--dd-deck-inset', inset + 'px');
        for (const card of cards) card.style.setProperty('--dd-card-height', Math.ceil(card.getBoundingClientRect().height) + 'px');
        // A short last card docks under the intro at the bottom boundary.
        // A tall one scrolls naturally past its chart down to the last alert.
        const lastHeight = cards.at(-1).getBoundingClientRect().height;
        const tail = Math.max(18, innerHeight - inset - lastHeight);
        main.style.setProperty('--dd-deck-tail', Math.ceil(tail) + 'px');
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
    window.addEventListener('resize', measure, {passive:true});
    sync();

    function settle() {
        if (touching) return;
        const radius = phone.matches ? 30 : 44;
        const y = scrollY;
        const from = startY;
        startY = null;
        if (snapTarget !== null) { snapTarget = null; return; }
        if (from === null || performance.now() < pauseUntil || document.querySelector('dialog[open]')) return;
        const bottom = document.documentElement.scrollHeight - innerHeight;
        const target = anchors.map(anchor => Math.max(0, Math.min(bottom, anchor.getBoundingClientRect().top + y - inset)))
            .filter(point => Math.abs(point - from) > radius)
            .sort((a,b) => Math.abs(a - y) - Math.abs(b - y))[0];
        const shift = Math.abs(target - y);
        if (shift >= 2 && shift <= radius) {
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

    function interruptSnap() {
        if (snapTarget === null) return;
        snapTarget = null;
        startY = scrollY;
    }

    window.addEventListener('touchstart', () => {
        touching = true;
        interruptSnap();
    }, {passive:true});
    function releaseTouch(event) {
        if (event.touches.length) return;
        touching = false;
        if (startY === null) return;
        clearTimeout(timer);
        timer = setTimeout(settle, 145);
    }
    window.addEventListener('touchend', releaseTouch, {passive:true});
    window.addEventListener('touchcancel', releaseTouch, {passive:true});

    window.addEventListener('wheel', interruptSnap, {passive:true});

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

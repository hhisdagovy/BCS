const main = document.getElementById('main');
const intro = main?.querySelector(':scope > .dd-welcome');
const dashboardDeck = main?.querySelector('[data-dashboard-deck]');
const media = matchMedia('(min-height:560px) and (prefers-reduced-motion:no-preference)');
const phone = matchMedia('(max-width:700px)');
const summaryFits = matchMedia('(min-width:1000px) and (min-height:820px)');
const compactDesk = matchMedia('(max-width:760px)');

if (intro && dashboardDeck) {
    let deck = dashboardDeck, deskNav = null, cards = [], anchors = [];
    let inset = 0, lastY = scrollY, startY = null, timer = 0, snapTarget = null;
    let pauseUntil = 0, touching = false, paintFrame = 0;

    function paintActivityHeader() {
        if (!phone.matches || deck?.closest('#tab-activity') == null) return;
        const frame = deck.querySelector('#dp-table-card');
        const table = frame?.querySelector('table');
        const head = table?.tHead;
        if (!head?.getClientRects().length) return;
        const {top, bottom} = table.getBoundingClientRect();
        const height = head.offsetHeight;
        const ceiling = Math.max(intro.getBoundingClientRect().bottom, deskNav?.getBoundingClientRect().bottom ?? 0);
        // The real sortable header stays inside its horizontal scroller
        // and follows the document only while there are rows below it.
        const shift = Math.max(0, Math.min(ceiling - top, bottom - top - height));
        const value = shift > 0 ? shift + 'px' : '';
        if (head.style.getPropertyValue('--dd-activity-head-shift') === value) return;
        if (value) head.style.setProperty('--dd-activity-head-shift', value);
        else head.style.removeProperty('--dd-activity-head-shift');
    }

    function paintDeck() {
        paintFrame = 0;
        if (!media.matches || !deck?.hasAttribute('data-desk-deck')) return;
        paintActivityHeader();
        // Only the exposed top of a previous layer remains visible. A
        // shorter front card cannot expose the covered layer through
        // the inter-card gutter or below the bottom of the stack.
        const visible = cards.filter(card=>card.getClientRects().length)
            .map(card=>({card, rect:card.getBoundingClientRect()}));
        for (const [i,{card,rect}] of visible.entries()) {
            let covered = 0;
            for (const {rect:front} of visible.slice(i+1)) {
                if (front.top < rect.bottom && front.bottom > rect.top) {
                    covered = Math.max(covered, Math.min(rect.height, rect.bottom - front.top));
                }
            }
            const value = covered > 1 ? Math.ceil(covered) + 'px' : '';
            if (card.style.getPropertyValue('--dd-card-covered') === value) continue;
            if (value) card.style.setProperty('--dd-card-covered', value);
            else card.style.removeProperty('--dd-card-covered');
        }
    }

    function requestDeckPaint() {
        if (!paintFrame && deck?.hasAttribute('data-desk-deck')) paintFrame=requestAnimationFrame(paintDeck);
    }
    function setDeck() {
        cards.forEach(card=>card.style.removeProperty('--dd-card-covered'));
        deck = main.dataset.workspace === 'history'
            ? [...main.querySelectorAll('[data-desk-deck]')].find(el=>el.getClientRects().length)
            : ['briefings','settings'].includes(main.dataset.workspace) ? null : dashboardDeck;
        deskNav = main.dataset.workspace === 'history' ? main.querySelector('#dd-embedded-desk .desk-nav') : null;
        cards = deck ? [...deck.querySelectorAll(':scope > .dd-deck-card, :scope > .dd-deck-track > .dd-deck-card')] : [];
        anchors = cards.map(card=>card.previousElementSibling);
        observer.disconnect();
        [intro,deskNav,...cards].filter(Boolean).forEach(el=>observer.observe(el));
        cards.forEach((card,i)=>card.style.setProperty('--dd-card-layer',i+1));
        clearTimeout(timer);
        startY=snapTarget=null;
        lastY=scrollY;
        measure();
    }

    function measure() {
        if (!media.matches) return;
        const gap = Number.parseFloat(getComputedStyle(main).getPropertyValue('--dd-deck-gap')) || 12;
        const introHeight = Math.ceil(intro.getBoundingClientRect().height);
        const tabsHeight = compactDesk.matches ? Math.ceil(deskNav?.getBoundingClientRect().height ?? 0) : 0;
        main.style.setProperty('--dd-desk-nav-top', introHeight + 'px');
        inset = introHeight + tabsHeight + gap;
        main.style.setProperty('--dd-deck-inset', inset + 'px');
        for (const card of cards) card.style.setProperty('--dd-card-height', Math.ceil(card.getBoundingClientRect().height) + 'px');
        const finalCard = deck===dashboardDeck && cards.at(-1)?.hasAttribute('data-deck-end') ? cards.at(-1) : null;
        if (finalCard && summaryFits.matches) {
            // Share the free space below the pinned header equally above
            // and below the last card, without changing the card itself.
            const freeSpace = innerHeight - introHeight - finalCard.getBoundingClientRect().height;
            main.style.setProperty('--dd-final-gutter',Math.max(gap,freeSpace/2) + 'px');
        }
        requestDeckPaint();
    }

    function sync() {
        clearTimeout(timer);
        startY = snapTarget = null;
        lastY = scrollY;
        main.toggleAttribute('data-deck-ready', media.matches);
        measure();
    }
    const observer = new ResizeObserver(measure);
    document.addEventListener('bcs:workspace-deck-change',setDeck);
    setDeck();
    media.addEventListener('change', sync);
    window.addEventListener('resize', measure, {passive:true});
    sync();

    function settle() {
        if (!deck || main.hasAttribute('data-workspace-moving') || performance.now() < Number(main.dataset.deckResumeAt || 0)) {
            startY = snapTarget = null;
            return;
        }
        if (touching) return;
        const radius = phone.matches ? 30 : 44;
        const y = scrollY;
        const from = startY;
        startY = null;
        if (snapTarget !== null) { snapTarget = null; return; }
        if (from === null || performance.now() < pauseUntil || document.querySelector('dialog[open]')) return;
        const bottom = document.documentElement.scrollHeight - innerHeight;
        const points = anchors.filter((anchor,i)=>cards[i].getClientRects().length).map(anchor => Math.max(0, Math.min(bottom, anchor.getBoundingClientRect().top + y - inset)));
        // Tall final cards still have a readable top landing, but scrolling
        // toward the end can also settle on the bottom edge.
        if (deck===dashboardDeck && y>from && cards.at(-1)?.hasAttribute('data-deck-end')) points.push(bottom);
        const target = points.filter(point => Math.abs(point - from) > radius)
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
        requestDeckPaint();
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
    main.addEventListener('focusin', event => {
        const element = event.target;
        const card = element.closest('.dd-deck-card');
        if (!media.matches || !cards.includes(card) || !element.matches(':focus-visible')) return;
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

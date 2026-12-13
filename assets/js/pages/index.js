// Keep page-specific notes outside the generated footer fallback until it is replaced.
const performanceNotes = document.querySelector('.performance-notes');
if (performanceNotes) document.querySelector('.bcs-footer .ff-inner')?.prepend(performanceNotes);

        /* Smooth scrolling for any anchor link */
        document.querySelectorAll('a[href^="#"]:not(.note-ref)').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                const href = this.getAttribute('href');
                if (!href || href === '#') return; // bare '#' is not a valid selector
                const target = document.querySelector(href);
                if (!target) return;
                e.preventDefault();
                target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
            });
        });

// Follow dashboard-deck's native sticky layers and small post-scroll settle.
// The footer remains in normal flow so the page releases without a spacer.
(() => {
    const deck = document.querySelector('.home-deck');
    if (!deck) return;
    const enabled = matchMedia('(min-height:560px) and (prefers-reduced-motion:no-preference)');
    const compact = matchMedia('(max-width:767px)');
    const openingActions = deck.querySelector('.opening-actions');
    function clipOpeningActions() {
        if (!openingActions) return;
        const nav = compact.matches ? document.querySelector('.nav-premium') : null;
        const actions = openingActions.getBoundingClientRect();
        const overlap = nav ? Math.max(0, nav.getBoundingClientRect().bottom - actions.top) : 0;
        const clip = overlap ? `inset(${Math.min(actions.height, overlap)}px 0 0)` : '';
        if (openingActions.style.clipPath !== clip) openingActions.style.clipPath = clip;
    }
    const layers = [...deck.children].filter(el => el.matches(
        '.opening, .signal-journey, .home-tape, .numbers-sim-band, .idx-sim-section, .founder-section, .bcs-footer'
    ));
    const anchors = layers.map(layer => {
        const anchor = document.createElement('div');
        anchor.className = 'home-anchor';
        anchor.setAttribute('aria-hidden', 'true');
        layer.before(anchor);
        layer.classList.add('home-layer');
        return anchor;
    });
    function distance(index) {
        const layer = layers[index];
        const pinned = layer.matches('.home-tape') || (compact.matches && layer.matches('.opening, .signal-journey'));
        const inset = pinned ? parseFloat(getComputedStyle(layer).top) || 0 : 0;
        return anchors[index].getBoundingClientRect().top - inset;
    }
    const journeyTitle = deck.querySelector('#signal-journey-title');
    const journeyDock = journeyTitle?.closest('.journey-dock');
    const journey = journeyDock?.closest('.signal-journey');
    function tuckJourneyTitle() {
        if (!journeyDock) return;
        const nav = compact.matches && enabled.matches ? document.querySelector('.nav-premium .nav-shimmer-shell') : null;
        if (!nav) {
            journeyDock.style.removeProperty('--journey-pill-shift');
            return;
        }
        const pin = parseFloat(getComputedStyle(journey).top);
        if (!Number.isFinite(pin)) return;
        const previousShift = parseFloat(journeyDock.style.getPropertyValue('--journey-pill-shift')) || 0;
        const title = journeyTitle.getBoundingClientRect();
        const navRect = nav.getBoundingClientRect();
        const titleAtStop = pin + title.top - journey.getBoundingClientRect().top - previousShift + title.height / 2;
        const navCenter = (navRect.top + navRect.bottom) / 2;
        const shift = Math.min(0, Math.round(navCenter - titleAtStop));
        journeyDock.style.setProperty('--journey-pill-shift', `${shift}px`);
    }
    const observer = new ResizeObserver(entries => {
        for (const {target} of entries) target.style.setProperty('--layer-height', target.offsetHeight + 'px');
        clipOpeningActions();
        tuckJourneyTitle();
    });
    layers.forEach(layer => observer.observe(layer));

    // Count only the portion of the portrait still above the incoming footer.
    const garden = deck.querySelector('.founder-garden');
    const footer = deck.querySelector('.bcs-footer');
    function updateGarden() {
        if (!garden || !footer) return;
        const card = garden.getBoundingClientRect();
        const edge = Math.min(innerHeight, footer.getBoundingClientRect().top);
        const visible = Math.min(edge, card.bottom) - Math.max(0, card.top);
        garden.classList.toggle('open', visible > Math.min(card.height, innerHeight) * .38);
    }

    // Sticky elements still intersect the viewport underneath the next layer.
    function updateCoverage() {
        updateGarden();
        for (const [index, layer] of layers.entries()) {
            const next = layers[index + 1];
            const covered = enabled.matches && !!next &&
                next.getBoundingClientRect().top <= Math.max(0, layer.getBoundingClientRect().top);
            if (layer.hasAttribute('data-covered') === covered) continue;
            layer.toggleAttribute('data-covered', covered);
            layer.dispatchEvent(new Event('deckvisibility'));
        }
    }
    enabled.addEventListener('change', updateCoverage);
    window.addEventListener('resize', () => { updateCoverage(); clipOpeningActions(); tuckJourneyTitle(); });
    window.visualViewport?.addEventListener('resize', tuckJourneyTitle);
    compact.addEventListener('change', tuckJourneyTitle);
    enabled.addEventListener('change', tuckJourneyTitle);
    updateCoverage();
    clipOpeningActions();

    let last = scrollY, start = null, timer, touching = false, skipUntil = 0;
    function settle() {
        if (touching || start === null) return;
        const from = start;
        start = null;
        if (!enabled.matches || performance.now() < skipUntil || document.querySelector('dialog[open]')) return;
        const radius = innerWidth <= 700 ? 30 : 44;
        // Keep the native page end reachable even if the footer is only slightly taller than the screen.
        if (scrollY + innerHeight >= document.documentElement.scrollHeight - 1) return;
        for (const index of anchors.keys()) {
            const delta = distance(index);
            if (Math.abs(delta) < 2 || Math.abs(delta) > radius || Math.abs(scrollY + delta - from) <= radius) continue;
            window.scrollBy({top: delta, behavior: 'smooth'});
            break;
        }
    }
    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(settle, 145);
    }
    window.addEventListener('scroll', () => {
        clipOpeningActions();
        if (!enabled.matches) return updateGarden();
        updateCoverage();
        if (start === null) start = last;
        last = scrollY;
        schedule();
    }, {passive:true});
    window.addEventListener('touchstart', () => { touching = true; }, {passive:true});
    for (const type of ['touchend','touchcancel']) window.addEventListener(type, event => {
        touching = Boolean(event.touches.length);
        if (!touching) schedule();
    }, {passive:true});
    window.addEventListener('keydown', () => { skipUntil = performance.now() + 550; });
    deck.addEventListener('focusin', event => {
        if (!enabled.matches || !event.target.matches(':focus-visible')) return;
        const rect = event.target.getBoundingClientRect();
        const i = layers.findIndex(layer => layer.contains(event.target));
        if (i < 0 || !layers[i + 1]) return;
        if (rect.bottom > layers[i + 1].getBoundingClientRect().top) {
            window.scrollBy({top: distance(i), behavior:'instant'});
        }
    });
})();

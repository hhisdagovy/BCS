// Keep page-specific notes outside the generated footer fallback until it is replaced.
const performanceNotes = document.querySelector('.performance-notes');
if (performanceNotes) document.querySelector('.bcs-footer .ff-inner')?.prepend(performanceNotes);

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
        if (!compact.matches) {
            openingActions.style.removeProperty('clip-path');
            return;
        }
        const nav = document.querySelector('.nav-premium');
        const actions = openingActions.getBoundingClientRect();
        const overlap = nav ? Math.max(0, nav.getBoundingClientRect().bottom - actions.top) : 0;
        const clip = overlap ? `inset(${Math.min(actions.height, overlap)}px 0 0)` : '';
        if (openingActions.style.clipPath !== clip) openingActions.style.clipPath = clip;
    }
    const layers = [...deck.children].filter(el => el.matches(
        '.opening, .signal-journey, .numbers-sim-band, .idx-sim-section, .founder-section, .bcs-footer'
    ));
    const anchors = layers.map(layer => {
        const anchor = document.createElement('div');
        anchor.className = 'home-anchor';
        anchor.setAttribute('aria-hidden', 'true');
        layer.before(anchor);
        layer.classList.add('home-layer');
        return anchor;
    });
    // Share one displacement texture across the deck. Only resize rasterizes it.
    const lips = layers.slice(1).map(layer => {
        const lip = document.createElement('span');
        lip.className = 'deck-lip';
        lip.setAttribute('aria-hidden', 'true');
        layer.append(lip);
        return lip;
    });
    const lens = document.querySelector('#deck-lens');
    let depth = 0, chart, sample;
    if (lens && lips.length && CSS.supports('backdrop-filter', 'blur(1px)')) {
        const webkit = CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
        // CSS.supports(url(...)) also returns true on engines that ignore
        // displacement. Restrict the backdrop path to Blink.
        const backdrop = !webkit && CSS.supports('selector(::-webkit-scrollbar)');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (webkit) {
            // WebKit filters SVG content but ignores SVG backdrop displacement.
            // Reference the live candles inside the strip without copying chart state.
            chart = deck.querySelector('#opening-candles');
            const fragment = document.querySelector('#deck-chart-lens').content.cloneNode(true);
            sample = fragment.querySelector('g > g');
            lips[0].append(fragment);
            lens.setAttribute('filterUnits', 'userSpaceOnUse');
        }
        const resizeLens = () => {
            const { offsetWidth: w, offsetHeight: h } = lips[0];
            depth = h;
            if (!w || !h || !ctx || (!webkit && !backdrop)) return;
            if (w === canvas.width && h === canvas.height) return;
            canvas.width = w;
            canvas.height = h;
            const map = ctx.createImageData(w, h);
            // Trace a ray through a convex cross-section. Red and green hold
            // signed sample offsets, with half a strip of travel in each direction.
            const half = h / 2;
            lens.querySelector('feDisplacementMap').setAttribute('scale', h);
            for (let y = 0; y < h; y++) {
                const v = 1 - (y + .5) / half;
                const arc = Math.sqrt(1 - v * v);
                const incidence = Math.asin(v);
                const refracted = Math.asin(v / 1.48);
                // The curved face thins at the rim. Fade the offset there
                // so a line crosses the leading edge without a hard jump.
                const bend = Math.tan(incidence - refracted) * (1.42 * arc);
                const bulge = arc ** 3;
                for (let x = 0; x < w; x++) {
                    const i = 4 * (y * w + x);
                    const side = 1 - 2 * (x + .5) / w;
                    // Follow the quarter circle at each end. Perspective bows
                    // vertical strokes through the middle instead of shearing them.
                    const end = Math.max(0, h - Math.min(x + .5, w - x - .5));
                    const angle = end ? Math.atan2(end, h - y - .5) : 0;
                    const dx = side * (.5 * bulge + Math.sin(angle) * Math.abs(bend));
                    map.data[i] = 128 + 127 * dx;
                    map.data[i + 1] = 128 + 127 * (bend * Math.cos(angle) + .24 * bulge * side * side);
                    map.data[i + 3] = 255;
                }
            }
            ctx.putImageData(map, 0, 0);
            if (webkit) {
                lens.setAttribute('width', w);
                lens.setAttribute('height', h);
            }
            lens.querySelector('feImage').setAttribute('href', canvas.toDataURL());
            if (backdrop) deck.classList.add('has-lens');
            updateCoverage();
        };
        new ResizeObserver(resizeLens).observe(lips[0]);
    }
    function alignChart(top, rect) {
        if (!rect || rect.bottom <= top || rect.top >= top + depth) {
            if (!sample.style.display) sample.style.display = 'none';
            return;
        }
        sample.style.display = '';
        sample.setAttribute('transform', 'translate(' + rect.left + ' ' + (rect.top - top) + ')');
        if (sample.firstElementChild.getAttribute('width') === String(rect.width) &&
            sample.firstElementChild.getAttribute('height') === String(rect.height)) return;
        for (const node of sample.children) {
            node.setAttribute('width', rect.width);
            node.setAttribute('height', rect.height);
        }
    }
    function distance(index) {
        const layer = layers[index];
        const pinned = compact.matches && layer.matches('.opening, .signal-journey');
        const inset = pinned ? parseFloat(getComputedStyle(layer).top) || 0 : 0;
        return anchors[index].getBoundingClientRect().top - inset;
    }
    const journeyTitle = deck.querySelector('#signal-journey-title');
    const journeyDock = journeyTitle?.closest('.journey-dock');
    const journey = journeyDock?.closest('.signal-journey');
    const journeyFrame = journey?.querySelector('.signal-journey-frame');
    let dockRoom = 0, dockTuck = 0;
    function positionDock() {
        journeyDock.style.setProperty('--journey-pill-shift', (dockTuck + dockRoom) + 'px');
    }
    function tuckJourneyTitle() {
        if (!journeyDock) return;
        const nav = compact.matches && enabled.matches ? document.querySelector('.nav-premium .nav-shimmer-shell') : null;
        if (!nav) {
            dockTuck = 0;
            journeyDock.style.removeProperty('--journey-pill-shift');
            journey.style.removeProperty('--journey-phone-lift');
            return;
        }
        const pin = parseFloat(getComputedStyle(journey).top);
        if (!Number.isFinite(pin)) return;
        const previousShift = parseFloat(journeyDock.style.getPropertyValue('--journey-pill-shift')) || 0;
        const title = journeyTitle.getBoundingClientRect();
        const navRect = nav.getBoundingClientRect();
        const sectionTop = journey.getBoundingClientRect().top;
        const titleAtStop = pin + title.top - sectionTop - previousShift + title.height / 2;
        const navCenter = (navRect.top + navRect.bottom) / 2;
        dockTuck = Math.min(0, Math.round(navCenter - titleAtStop));
        positionDock();

        // Split the space above the phone without changing its size or the tab order.
        const lift = parseFloat(journey.style.getPropertyValue('--journey-phone-lift')) || 0;
        const flowerEdge = navRect.bottom + Math.min(17, journeyDock.clientWidth * .045);
        const naturalPhoneTop = pin + journeyFrame.getBoundingClientRect().top - sectionTop + lift;
        const nextLift = Math.min(80, Math.max(0, Math.round((naturalPhoneTop - flowerEdge) / 2)));
        if (Math.abs(nextLift - lift) > 1) journey.style.setProperty('--journey-phone-lift', `${nextLift}px`);
    }
    const observer = new ResizeObserver(entries => {
        for (const {target} of entries) target.style.setProperty('--layer-height', target.offsetHeight + 'px');
        clipOpeningActions();
        tuckJourneyTitle();
    });
    layers.forEach(layer => observer.observe(layer, {box: layer === journey ? 'border-box' : 'content-box'}));

    // Count only the portion of the portrait still above the incoming footer.
    const garden = deck.querySelector('.founder-garden');
    const footer = deck.querySelector('.bcs-footer');
    function updateGarden(footerTop) {
        if (!garden || !footer) return;
        const card = garden.getBoundingClientRect();
        const edge = Math.min(innerHeight, footerTop ?? footer.getBoundingClientRect().top);
        const visible = Math.min(edge, card.bottom) - Math.max(0, card.top);
        garden.classList.toggle('open', visible > Math.min(card.height, innerHeight) * .38);
    }

    // Sticky elements still intersect the viewport underneath the next layer.
    function updateCoverage() {
        // Sample once before any coverage change starts or stops an animation.
        const tops = layers.map(layer => layer.getBoundingClientRect().top);
        const chartRect = chart && enabled.matches && tops[1] < innerHeight &&
            tops[1] > -depth && chart.getBoundingClientRect();
        updateGarden(tops.at(-1));
        if (chart) alignChart(tops[1], chartRect);
        // Leave space between the moving rim and the floral crest. Return the
        // label to its measured nav position as the panel reaches its stop.
        if (journeyDock) {
            const room = compact.matches && enabled.matches ? Math.max(0, Math.min(40, tops[1] / 4)) : 0;
            if (dockRoom !== room) {
                dockRoom = room;
                positionDock();
            }
        }
        for (const [index, layer] of layers.entries()) {
            const gap = (tops[index + 1] ?? Infinity) - Math.max(0, tops[index]);
            const covered = enabled.matches && gap <= .5;
            // Fade the sample before the previous surface stops painting.
            const lip = lips[index];
            if (lip && depth) {
                const cover = gap < depth ? String(Math.min(1, 1 - gap / depth)) : '';
                if (lip.style.getPropertyValue('--lip-cover') !== cover) lip.style.setProperty('--lip-cover', cover);
            }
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
    // Mac WebKit delivers notched wheels in large pixel steps. Animate only
    // those bursts. Leave continuous gestures and other browsers native.
    if (navigator.vendor === 'Apple Computer, Inc.' && navigator.platform.startsWith('Mac') &&
        !navigator.maxTouchPoints) {
        const motion = matchMedia('(prefers-reduced-motion: no-preference)');
        let frame = 0, goal = 0, lastY = 0, previous = 0, end = 0;
        let lastInput = -Infinity, continuous = false;

        function cancelWheel() {
            cancelAnimationFrame(frame);
            frame = 0;
        }
        function advance(now) {
            frame = 0;
            if (!motion.matches || Math.abs(scrollY - lastY) > 1) return;
            // A callback timestamp can precede the wheel event in the same frame.
            now = Math.max(previous, now);
            const remaining = Math.max(0, end - now);
            const fraction = (remaining / Math.max(1, end - previous)) ** 2;
            window.scrollTo({top: goal + (lastY - goal) * fraction, behavior: 'instant'});
            lastY = scrollY;
            previous = now;
            if (remaining && Math.round(goal) !== lastY) frame = requestAnimationFrame(advance);
        }
        function wheel(event) {
            const now = performance.now();
            const dy = event.deltaY * (event.deltaMode === 1 ? 40 : 1);
            if (now - lastInput > 180) continuous = false;
            lastInput = now;
            // Accelerated mouse wheels can report fractional pixels, starting
            // near 4 px and growing past 200 px. Keep fine gesture tails native.
            if (event.deltaX || Math.abs(dy) < 4) continuous = true;
            if (continuous || !motion.matches || !event.cancelable || event.defaultPrevented ||
                event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.deltaMode > 1 ||
                document.querySelector('dialog[open]') || document.body.style.position === 'fixed' ||
                event.target.closest?.('select,textarea,input,[contenteditable],nav')) return cancelWheel();

            const max = document.documentElement.scrollHeight - innerHeight;
            if (!frame || Math.abs(scrollY - lastY) > 1 || (goal - scrollY) * dy < 0) goal = scrollY;
            goal = Math.max(0, Math.min(max, goal + dy));
            if (goal === scrollY) return cancelWheel();
            event.preventDefault();
            // The 145 ms deck settle must not reverse a deliberate wheel step.
            skipUntil = now + 400;
            end = now + 180;
            if (!frame) {
                previous = now;
                lastY = scrollY;
                frame = requestAnimationFrame(advance);
            }
        }
        function listen(target) {
            target.addEventListener('wheel', wheel, {passive: false});
            for (const type of ['pointerdown', 'keydown', 'blur']) target.addEventListener(type, cancelWheel);
        }
        listen(window);
        journeyFrame?.addEventListener('load', () => {
            if (journeyFrame.contentDocument) listen(journeyFrame.contentWindow);
        });
    }

    // Use the same stop for the mobile CTA as for a swipe into the journey.
    document.querySelectorAll('a[href^="#"]:not(.note-ref)').forEach(link => {
        link.addEventListener('click', event => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const href = link.getAttribute('href');
            if (href === '#') return;
            const target = document.getElementById(href.slice(1));
            if (!target) return;
            event.preventDefault();
            const index = layers.indexOf(target);
            if (target === journey && index >= 0 && compact.matches && enabled.matches) {
                skipUntil = performance.now() + 1000;
                start = null;
                window.scrollBy({top: distance(index), behavior: 'smooth'});
            } else {
                target.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
            }
        });
    });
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
        if (compact.matches) clipOpeningActions();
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

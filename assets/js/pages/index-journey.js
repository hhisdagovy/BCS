// One quick demo: the plane flies from the hero to the How BCS Works pill in
// a single arc, the flower blooms when it lands, and the milestones seek the
// iPhone walkthrough. The recorded stops and session exits live in the hero.
(function () {
    const section = document.getElementById('signal-journey');
    if (!section) return;
    const head = section.querySelector('.signal-journey-head');
    const badge = section.querySelector('#signal-journey-title');
    const steps = section.querySelector('.journey-steps');
    const video = document.getElementById('wt-video');
    const compact = matchMedia('(max-width: 767px)');
    const stacked = matchMedia('(min-height: 560px) and (prefers-reduced-motion: no-preference)');
    const clamp = t => Math.max(0, Math.min(1, t));
    const smooth = t => { const u = clamp(t); return u * u * (3 - 2 * u); };

    const labels = ['Alert received', 'Order entry', 'Order placed', 'Track position', 'Exit alert', 'Position closed'];
    if (steps) {
        steps.replaceChildren(...labels.map((label, i) => {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label.replace(' ', '\n');
            button.addEventListener('click', () => {
                if (video?.duration) { video.currentTime = video.duration * i / labels.length; video.play().catch(() => {}); }
            });
            item.append(button);
            return item;
        }));
        // The line is the video's progress, so it fills as the trade plays.
        // No CSS transition on it: that would make the line lag forever, and
        // a milestone seek should jump with the video rather than sweep.
        const channel = document.createElement('span');
        channel.className = 'journey-channel liquid-channel';
        channel.setAttribute('aria-hidden', 'true');
        const fill = document.createElement('span');
        fill.className = 'liquid-fill';
        const bead = document.createElement('span');
        bead.className = 'liquid-bead';
        channel.append(fill, bead);
        steps.append(channel);
        let lastP = 0, lastAt = 0, stretch = 0;
        const paintFill = () => {
            if (!video?.duration) return;
            const p = video.currentTime / video.duration;
            // The liquid rests on each dot for a beat while it opens, then
            // travels and eases into the next one. A seek still jumps,
            // because this reads currentTime and nothing else.
            const seg = Math.min(5, Math.floor(p * 6));
            const within = Math.min(1, p * 6 - seg);
            const travel = within < .16 ? 0 : smooth((within - .16) / .84);
            const x = seg >= 5 ? 1 : Math.min(1, (seg + travel) / 5);
            fill.style.transform = 'scaleX(' + x + ')';
            // The bead stretches with real speed and settles on its own.
            // A seek reads as a jump, not speed, so it doesn't fling.
            const now = performance.now();
            if (lastAt && Math.abs(x - lastP) < .05) {
                const speed = Math.abs(x - lastP) / Math.max(1, now - lastAt) * 1000;
                stretch += (Math.min(.38, speed * 1.6) - stretch) * .12;
            } else stretch *= .8;
            lastP = x; lastAt = now;
            const full = x >= 1;
            if (full) stretch *= .85;
            steps.classList.toggle('is-full', full);
            bead.style.left = (x * 100) + '%';
            bead.style.transform = 'translate(-50%, -50%) scale(' + (1 + stretch) + ', ' + (1 - stretch * .45) + ')';
            const stage = Math.min(5, Math.floor(p * 6));
            if (steps.dataset.stage === String(stage)) return;
            steps.dataset.stage = stage;
            Array.from(steps.querySelectorAll('li')).forEach((item, i) => {
                item.classList.toggle('passed', i < stage);
                if (i === stage) item.setAttribute('aria-current', 'step');
                else item.removeAttribute('aria-current');
            });
        };
        if (video) {
            let running = false, onScreen = true;
            const loop = () => {
                if (video.paused || video.ended || !onScreen) { running = false; return; }
                paintFill();
                if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(loop);
                else requestAnimationFrame(loop);
            };
            const start = () => { if (!running && !video.paused && onScreen) { running = true; loop(); } };
            video.addEventListener('play', start);
            video.addEventListener('seeked', paintFill);
            video.addEventListener('timeupdate', paintFill);
            new IntersectionObserver(entries => {
                onScreen = entries[0].isIntersecting;
                if (onScreen) start();
            }).observe(section);
        }
    }

    const source = document.querySelector('.opening-source svg');
    const opening = source?.closest('.opening');
    if (!opening || !badge || !head) return;
    const flight = document.createElement('div');
    flight.className = 'telegram-flight';
    flight.setAttribute('aria-hidden', 'true');
    const plane = source.cloneNode(true);
    flight.append(plane);
    document.body.append(flight);
    const anchor = el => el.previousElementSibling?.classList.contains('home-anchor') ? el.previousElementSibling : el;
    function curve(t, a, b, c, d) {
        const u = 1 - t;
        const point = i => u*u*u*a[i] + 3*u*u*t*b[i] + 3*u*t*t*c[i] + t*t*t*d[i];
        const tangent = i => u*u*(b[i]-a[i]) + 2*u*t*(c[i]-b[i]) + t*t*(d[i]-c[i]);
        return [point(0), point(1), Math.atan2(tangent(1), tangent(0)) * 180 / Math.PI + 39];
    }
    let flightProgress = 0, goal = 0, finish = 0, previous = 0, delivered = false, atPhone = false;
    const canFly = true;
    function positionPlane(now) {
        if (!canFly) return;
        if (!stacked.matches) {
            head.classList.remove('plane-landed');
            flight.hidden = true;
            source.style.visibility = '';
            delivered = atPhone = false;
            flightProgress = goal = 0;
            return;
        }
        const mobile = compact.matches;
        // The anchors and the stop come from the deck's cached
        // geometry. This ran two rects and a computed style on every
        // scroll frame of the whole page, mostly to decide the flight
        // was already finished, so scrolling the simulator paid for
        // a plane that landed screens earlier. The rects further
        // down stay, because those only run while the plane is
        // actually in the air and the phone under it is turning.
        const view = section.closest('.home-deck')?._deckGeometry?.();
        const fromIndex = view ? view.layers.indexOf(opening) : -1;
        const toIndex = view ? view.layers.indexOf(section) : -1;
        const cached = fromIndex >= 0 && toIndex >= 0;
        const from = cached ? view.anchors[fromIndex] : anchor(opening).getBoundingClientRect().top;
        const pin = mobile ? Math.max(0, cached ? view.pins[toIndex] : parseFloat(getComputedStyle(section).top) || 0) : 0;
        const to = (cached ? view.anchors[toIndex] : anchor(section).getBoundingClientRect().top) - pin;
        const target = clamp(-from / Math.max(1, to - from));
        if (now && target === 1 && atPhone && flightProgress === 1) return;
        if (target !== goal) {
            goal = target;
            finish = (now || 0) + 65;
        }
        if (!now || mobile || now >= finish || Math.abs(target - flightProgress) > .35) {
            flightProgress = target;
        } else if (flightProgress !== target) {
            const dt = Math.min(1000 / 60, now - previous);
            flightProgress += (target - flightProgress) * dt / (finish - now + dt);
            scheduleFlight();
        }
        previous = now || 0;
        const p = flightProgress;
        const home = p <= .005;
        const landed = p >= .98;
        const rewind = home && delivered;
        if (landed) delivered = true;
        if (home) delivered = false;
        atPhone = landed;
        // Keep the phone's playback threshold independent of the desktop flight.
        head.classList.toggle('plane-landed', landed && !mobile);
        if (mobile) {
            flight.hidden = true;
            source.style.visibility = '';
            return;
        }
        const active = !home;
        flight.hidden = !active;
        source.style.visibility = home ? '' : 'hidden';
        if (!active) return;

        // Park inside the sticky layer so later sections naturally cover the plane.
        const host = landed ? section : document.body;
        if (flight.parentElement !== host) {
            host.append(flight);
            flight.style.position = landed ? 'absolute' : '';
        }
        const w = document.documentElement.clientWidth;
        const origin = source.getBoundingClientRect();
        const start = [origin.left + origin.width / 2, origin.top + origin.height / 2];
        const title = badge.getBoundingClientRect();
        const phone = (document.getElementById('wt-phone') || document.getElementById('wt-panel')).getBoundingClientRect();
        // The iPhone element is the device itself, so its own edges are
        // the occlusion bounds the return path masks against.
        const right = phone.right;
        const left = phone.left;
        const y = title.top + title.height / 2;
        const size = origin.width;
        const dock = Math.min(w - 16, title.right + 24);
        // Grow in open space and settle back to the badge size at the dock.
        let pose, scale = 1.55 + .35 * smooth((.98 - p) / .16);
        let clip = '';
        // Both return curves meet at the moving seam between sticky layers.
        const seamX = Math.max(24, start[0] * .52);
        const seamY = (to - from) * .45;
        if (!delivered && p < .55) {
            const phase = p / .55;
            // Ease out of the source, then maintain speed through the crest.
            const t = phase * phase * (2 - phase);
            const peak = Math.max(12, start[1] * .08);
            pose = curve(t, start, [w * .53, peak], [w * .86, peak - 52], [w + 24, Math.max(120, start[1] * .94)]);
            pose[2] *= smooth(phase * 4);
            scale = 1 + (scale - 1) * smooth(phase * 3);
        } else if (!delivered || landed) {
            const t = clamp((p - .55) / .43);
            const distance = (w + 24 - dock) * (1 - t) ** 2;
            pose = [dock + distance, y - 24 * (1 - t) ** 2, 210 + 14 * smooth(t)];
            if (landed) {
                const bounds = section.getBoundingClientRect();
                pose[0] -= bounds.left + section.clientLeft;
                pose[1] -= bounds.top + section.clientTop;
            }
        } else if (p > .79) {
            // Only the return crosses behind the badge and the device.
            const t = (.98 - p) / .19;
            const end = left + 18;
            const x = dock + (end - dock) * smooth(t);
            pose = [x, y, 224 - 5 * smooth(t)];
            const pastBadge = x < (title.left + title.right) / 2;
            const low = pastBadge ? right : title.right;
            const high = pastBadge ? title.left : w;
            clip = 'inset(0 ' + (w - high) + 'px 0 ' + low + 'px)';
        } else if (p > .55) {
            const t = (.79 - p) / .24;
            const localY = y - (to - (to - from) * .21);
            const edge = left + 18;
            pose = curve(t, [edge, localY], [edge * .34, localY],
                [seamX, seamY + 92], [seamX, seamY]);
        } else {
            const phase = 1 - p / .55;
            const t = phase + phase * phase * (1 - phase);
            pose = curve(t, [seamX, seamY], [seamX, seamY - 92],
                [start[0] * .74, start[1] + 42], start);
            pose[2] *= smooth((1 - phase) * 4);
            scale = 1 + (scale - 1) * smooth((1 - phase) * 3);
        }
        // Keep masking the return arc through the turn. Release only above
        // the phone, including on narrow desktops with little space on the left.
        if (delivered && p <= .79) {
            const phoneTop = phone.top;
            clip = 'polygon(0 0, 100% 0, 100% ' + phoneTop + 'px, ' +
                left + 'px ' + phoneTop + 'px, ' + left + 'px 100%, 0 100%)';
        }
        flight.style.clipPath = clip;
        const [px, py, angle] = pose;
        plane.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) translate(-50%,-50%) rotate(' + angle + 'deg) scale(' + (scale * size / 18) + ')';
    }
    let pending = 0;
    function scheduleFlight() {
        if (pending) return;
        pending = requestAnimationFrame(now => { pending = 0; positionPlane(now); });
    }
    window.addEventListener('scroll', scheduleFlight, { passive: true });
    window.addEventListener('resize', () => positionPlane());
    stacked.addEventListener('change', () => positionPlane());
    compact.addEventListener('change', () => positionPlane());
    positionPlane();
})();

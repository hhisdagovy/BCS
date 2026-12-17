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
        video?.addEventListener('timeupdate', () => {
            if (!video.duration) return;
            const stage = Math.min(5, Math.floor(video.currentTime / video.duration * 6));
            if (steps.dataset.stage === String(stage)) return;
            steps.dataset.stage = stage;
            Array.from(steps.children).forEach((item, i) => {
                item.classList.toggle('passed', i < stage);
                if (i === stage) item.setAttribute('aria-current', 'step');
                else item.removeAttribute('aria-current');
            });
        });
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
    let progress = 0, goal = 0, finish = 0, previous = 0, pending = 0;
    function positionPlane(now) {
        if (!stacked.matches || compact.matches) {
            flight.hidden = true;
            source.style.visibility = '';
            if (compact.matches) head.classList.remove('plane-landed');
            progress = goal = 0;
            return;
        }
        const from = anchor(opening).getBoundingClientRect().top;
        const to = anchor(section).getBoundingClientRect().top;
        progress = clamp(-from / Math.max(1, to - from));
        const p = progress, home = p <= .005, landed = p >= .985;
        head.classList.toggle('plane-landed', landed);
        flight.hidden = home;
        source.style.visibility = home ? '' : 'hidden';
        if (home) return;
        const host = landed ? section : document.body;
        if (flight.parentElement !== host) { host.append(flight); flight.style.position = landed ? 'absolute' : ''; }
        const w = document.documentElement.clientWidth;
        const origin = source.getBoundingClientRect();
        const start = [origin.left + origin.width / 2, origin.top + origin.height / 2];
        const title = badge.getBoundingClientRect();
        const dock = [Math.min(w - 28, title.right + 26), title.top + title.height / 2];
        // One arc that stays on the page the whole way: up out of the hero,
        // across the open space, then down into the pill. Scrolling back
        // simply retraces it, so the plane never exits or teleports.
        const lift = Math.max(70, Math.min(240, Math.abs(dock[1] - start[1]) * .55 + 90));
        const c1 = [start[0] + (dock[0] - start[0]) * .35 + 120, start[1] - lift];
        const c2 = [dock[0] + 190, dock[1] - lift * .8];
        const t = smooth(p);
        const pose = curve(t, start, c1, c2, dock);
        pose[0] = Math.max(18, Math.min(w - 18, pose[0]));
        if (landed) {
            const bounds = section.getBoundingClientRect();
            pose[0] = dock[0] - bounds.left - section.clientLeft;
            pose[1] = dock[1] - bounds.top - section.clientTop;
            pose[2] = 24;
        }
        const scale = 1 + .9 * Math.sin(Math.PI * clamp(p));
        plane.style.transform = 'translate3d(' + pose[0] + 'px,' + pose[1] + 'px,0) translate(-50%,-50%) rotate(' + pose[2] + 'deg) scale(' + (scale * origin.width / 18) + ')';
    }
    function schedule() {
        if (pending) return;
        pending = requestAnimationFrame(now => { pending = 0; positionPlane(now); });
    }
    window.addEventListener('scroll', () => positionPlane(), { passive: true });
    window.addEventListener('resize', () => positionPlane());
    stacked.addEventListener('change', () => positionPlane());
    compact.addEventListener('change', () => positionPlane());
    positionPlane();
})();

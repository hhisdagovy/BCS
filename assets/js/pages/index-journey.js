// The homepage owns selection and viewport visibility. Each frame owns one story clock.
(function () {
    const section = document.getElementById('signal-journey');
    const frame = document.getElementById('signal-journey-frame');
    const shell = document.getElementById('signal-journey-shell');
    const head = section?.querySelector('.signal-journey-head');
    const tabs = Array.from(section?.querySelectorAll('[data-journey-group]') || []);
    const example = document.getElementById('journey-example');
    if (!section || !frame || !example) return;
    const groups = {
        targets: [{ key: 'targets', file: 'index.html', label: 'CRM · Dec 9–10, 2026' }],
        stops: [
            { key: 'initial-stop', file: 'initial-stop.html', label: 'Initial stop loss' },
            { key: 'trailing-stop', file: 'trailing-stop.html', label: 'Trailing stop loss' }
        ],
        session: [
            { key: 'overnight', file: 'overnight.html', label: 'TSLA overnight close' },
            { key: 'thursday', file: 'thursday.html', label: 'AAPL Thursday close' },
            { key: 'spy-eod', file: 'spy-eod.html', label: 'SPY end-of-day close' }
        ]
    };
    let group = 'targets';
    let current = groups.targets[0];
    let ready = false;
    let visible = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const post = data => { if (ready) frame.contentWindow.postMessage(data, location.origin); };
    // One viewport-space plane, driven by the same two anchors as the sticky deck.
    // Latch the route at the endpoints so a mid-flight reversal never teleports.
    const source = document.querySelector('.opening-source svg');
    const opening = source?.closest('.opening');
    const badge = section.querySelector('#signal-journey-title');
    const compact = matchMedia('(max-width: 767px)');
    const stacked = matchMedia('(min-height: 560px) and (prefers-reduced-motion: no-preference)');
    const canFly = !!(opening && badge);
    let delivered = false;
    let atPhone = false;
    const sendVisibility = (rewind = false) => post({
        type: 'bcs-journey-visibility', rewind: rewind === true, paused: false,
        // Hamza Dec 16: play as soon as the panel scrolls in, never gated
        // on the plane landing. Once playing it does not stop for scroll.
        visible: visible && !document.hidden
    });
    const flight = document.createElement('div');
    flight.className = 'telegram-flight';
    flight.setAttribute('aria-hidden', 'true');
    const plane = source?.cloneNode(true);
    if (canFly) {
        flight.append(plane);
        document.body.append(flight);
    }
    const clamp = t => Math.max(0, Math.min(1, t));
    function smooth(t) {
        const u = clamp(t);
        return u * u * (3 - 2 * u);
    }
    function curve(t, a, b, c, d) {
        const u = 1 - t;
        const point = i => u*u*u*a[i] + 3*u*u*t*b[i] + 3*u*t*t*c[i] + t*t*t*d[i];
        const tangent = i => u*u*(b[i]-a[i]) + 2*u*t*(c[i]-b[i]) + t*t*(d[i]-c[i]);
        // The paper plane points diagonally up and right in the source SVG.
        return [point(0), point(1), Math.atan2(tangent(1), tangent(0)) * 180 / Math.PI + 39];
    }
    function anchor(el) {
        return el.previousElementSibling?.classList.contains('home-anchor') ? el.previousElementSibling : el;
    }
    // Fill the gaps between wheel ticks along the original curves. Keep native
    // scrolling untouched and settle exactly at the last input within 65 ms.
    let flightProgress = 0, goal = 0, finish = 0, previous = 0;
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
        const from = anchor(opening).getBoundingClientRect().top;
        const pin = mobile ? Math.max(0, parseFloat(getComputedStyle(section).top) || 0) : 0;
        const to = anchor(section).getBoundingClientRect().top - pin;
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
        if (landed !== atPhone || rewind) {
            atPhone = landed;
            sendVisibility(rewind);
        }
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
        const phone = frame.getBoundingClientRect();
        // The device is centered in the player's 356 x 690 viewBox.
        const unit = Math.min(phone.width / 356, phone.height / 690);
        const center = phone.left + phone.width / 2;
        // Include the side buttons and outer rim in the occlusion bounds.
        const right = center + unit * 158;
        const left = center - unit * 158;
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
            const phoneTop = phone.top + (phone.height - 666 * unit) / 2;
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
    const alignPlane = () => positionPlane();
    window.addEventListener('resize', alignPlane);
    stacked.addEventListener('change', () => { alignPlane(); sendVisibility(); });
    if (canFly) {
        const observer = new ResizeObserver(alignPlane);
        for (const el of [opening, head, frame]) observer.observe(el);
    }
    positionPlane();

    const heading = head.querySelector('.journey-heading');
    const tablist = head.querySelector('.journey-tabs');
    const steps = head.querySelector('.journey-steps');
    const headlines = {
        targets: ['One signal.', 'Every step.'],
        stops: ['Risk defined.', 'Stops in action.'],
        session: ['Session exits.', 'In context.']
    };
    function alignTab() {
        const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');
        tablist.style.setProperty('--tab-x', active.offsetLeft + 'px');
        tablist.style.setProperty('--tab-width', active.offsetWidth + 'px');
    }
    new ResizeObserver(alignTab).observe(tablist);
    function resetGuide() {
        const [first, second] = headlines[group];
        heading.firstChild.textContent = first + ' ';
        heading.querySelector('em').textContent = second;
        steps.replaceChildren();
        section.classList.toggle('journey-story', group !== 'targets' && !compact.matches);
        if (group === 'targets') {
            const labels = ['Alert received','Order entry','Order placed','Track position','Exit alert','Position closed'];
            const video = document.getElementById('wt-video');
            steps.replaceChildren(...labels.map((label, i) => {
                const item = document.createElement('li');
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label.replace(' ', '\n');
                button.addEventListener('click', () => {
                    if (video?.duration) { video.currentTime = video.duration * i / labels.length; video.play().catch(()=>{}); }
                });
                item.append(button);
                return item;
            }));
            delete steps.dataset.stage;
        }
        alignTab();
    }
    const seek = index => post({ type: 'bcs-journey-seek', key: current.key, index });
    function updateGuide({ stage }) {
        if (steps.dataset.stage === String(stage)) return;
        steps.dataset.stage = stage;
        Array.from(steps.children).forEach((item, i) => {
            item.classList.toggle('passed', i < stage);
            if (i === stage) item.setAttribute('aria-current', 'step');
            else item.removeAttribute('aria-current');
        });
    }
    resetGuide();
    document.getElementById('wt-video')?.addEventListener('timeupdate', e => {
        if (group !== 'targets' || !e.target.duration) return;
        updateGuide({ stage: Math.min(5, Math.floor(e.target.currentTime / e.target.duration * 6)) });
    });
    function layout() {
        if (reduced.matches) return;
        let available = Math.max(490, innerHeight - 146);
        if (compact.matches) {
            const bounds = section.getBoundingClientRect();
            const phone = shell.getBoundingClientRect();
            const before = phone.top - bounds.top;
            const after = bounds.bottom - phone.bottom - parseFloat(getComputedStyle(section).paddingBottom);
            const floor = Math.max(360, Math.min(500, innerHeight - 112));
            available = Math.max(floor, innerHeight - before - after - 50);
            // Reserve the tabs below the phone without sizing to the pill's visual tuck.
            const dock = badge?.parentElement;
            const shift = dock ? parseFloat(getComputedStyle(dock).getPropertyValue('--journey-pill-shift')) || 0 : 0;
            const controlsHeight = phone.top - (badge || tabs[0]).getBoundingClientRect().top + shift + after;
            section.style.setProperty('--journey-controls-height', `${Math.ceil(controlsHeight)}px`);
        }
        const height = Math.round(Math.min(available, 740, frame.clientWidth * 690 / 356));
        if (frame.style.height !== `${height}px`) frame.style.height = `${height}px`;
        post({ type: 'bcs-journey-layout', height: frame.clientHeight });
    }
    function load() {
        if (!compact.matches && group !== 'targets' && !frame.hasAttribute('src')) frame.src = frame.dataset.src;
    }
    function choose(key) {
        const story = groups[group].find(item => item.key === key);
        if (!story || story.key === current.key) return;
        current = story;
        resetGuide();
        example.value = story.key;
        ready = false;
        delete frame.dataset.storyReady;
        shell.setAttribute('aria-busy', 'true');
        frame.title = `BCS signal journey: ${story.label}`;
        frame.dataset.src = `assets/animations/signal-journey/${story.file}?v=20261213-motion`;
        frame.src = frame.dataset.src;
    }
    const shortLabels = {
        'initial-stop': 'Initial stop', 'trailing-stop': 'Trailing stop',
        overnight: 'TSLA overnight', thursday: 'AAPL Thursday', 'spy-eod': 'SPY close'
    };
    function labelOptions() {
        groups[group].forEach((story, index) => {
            example.options[index].text = (compact.matches && shortLabels[story.key]) || story.label;
        });
    }
    compact.addEventListener('change', labelOptions);
    function selectGroup(nextGroup) {
        if (!groups[nextGroup]) return;
        group = nextGroup;
        tabs.forEach(tab => {
            const selected = tab.dataset.journeyGroup === group;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        });
        shell.setAttribute('aria-labelledby', `journey-tab-${group}`);
        example.replaceChildren(...groups[group].map(story => new Option(story.label, story.key)));
        labelOptions();
        example.disabled = groups[group].length === 1;
        choose(groups[group][0].key);
    }
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => selectGroup(tab.dataset.journeyGroup));
        tab.addEventListener('keydown', event => {
            let next;
            if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
            if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
            if (event.key === 'Home') next = 0;
            if (event.key === 'End') next = tabs.length - 1;
            if (next === undefined) return;
            event.preventDefault();
            tabs[next].focus();
            selectGroup(tabs[next].dataset.journeyGroup);
        });
    });
    example.addEventListener('change', () => choose(example.value));
    window.addEventListener('message', event => {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === 'bcs-journey-ready' && event.data.key === current.key) {
            delete steps.dataset.stage;
            steps.replaceChildren(...(event.data.labels || []).map((label, index) => {
                const item = document.createElement('li');
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label.replace(' ', '\n');
                button.addEventListener('click', () => seek(index));
                item.append(button);
                return item;
            }));
            ready = true;
            frame.dataset.storyReady = current.key;
            shell.setAttribute('aria-busy', 'false');
            section.classList.add('journey-ready');
            layout();
            sendVisibility();
        }
        if (event.data?.type === 'bcs-journey-progress' && ready && event.data.key === current.key) {
            updateGuide(event.data);
        }
        if (event.data?.type === 'bcs-journey-height') {
            const height = Number(event.data.height);
            if (reduced.matches && event.data.key === current.key && Number.isFinite(height) && height >= 150 && height <= 2300) frame.style.height = `${height}px`;
        }
        if (event.data?.type === 'bcs-journey-next' && event.data.key === current.key && visible && !document.hidden) {
            const stories = groups[group];
            choose(stories[(stories.findIndex(story => story.key === current.key) + 1) % stories.length].key);
        }
    });
    if ('IntersectionObserver' in window) {
        // This is the only preload gate. Native lazy loading waits until mid-flight in WebKit.
        const approaching = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) { load(); approaching.disconnect(); }
        }, { rootMargin: '350px 0px' });
        approaching.observe(section);
        const playback = new IntersectionObserver(entries => {
            // Latch on first sight: once playing, scroll never stops it.
            if (entries[0].isIntersecting && entries[0].intersectionRatio >= 0.2) visible = true;
            sendVisibility();
        }, { threshold: 0.2 });
        playback.observe(frame);
    } else { visible = true; load(); }
    // Changing the frame height also resizes its observed shell. Write outside
    // observer delivery and coalesce viewport and element changes into one pass.
    let layoutFrame = 0;
    function queueLayout() {
        if (layoutFrame) return;
        layoutFrame = requestAnimationFrame(() => {
            layoutFrame = 0;
            layout();
        });
    }
    const resize = new ResizeObserver(queueLayout);
    resize.observe(shell);
    resize.observe(head);
    resize.observe(tablist);
    reduced.addEventListener('change', layout);
    window.addEventListener('resize', queueLayout);
    window.visualViewport?.addEventListener('resize', queueLayout);
    section.addEventListener('deckvisibility', sendVisibility);
    document.addEventListener('visibilitychange', sendVisibility);
})();

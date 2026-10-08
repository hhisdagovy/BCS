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
        motion: [{ key: 'motion', file: 'motion.html', label: 'Pickup and tap' }],
        targets: [{ key: 'targets', file: 'index.html', label: 'TP1 → TP2 → TP3' }],
        stops: [
            { key: 'initial-stop', file: 'initial-stop.html', label: 'Initial stop loss' },
            { key: 'trailing-stop', file: 'trailing-stop.html', label: 'Trailing stop loss' }
        ],
        session: [
            { key: 'continuation', file: 'continuation.html', label: 'Failed next-day continuation' },
            { key: 'thursday', file: 'thursday.html', label: 'Thursday force close' },
            { key: 'spy-eod', file: 'spy-eod.html', label: 'SPY end-of-day close' }
        ]
    };
    let group = 'motion';
    let current = groups.motion[0];
    let ready = false;
    let visible = false;
    const post = data => { if (ready) frame.contentWindow.postMessage(data, location.origin); };
    const sendVisibility = () => post({ type: 'bcs-journey-visibility', visible: visible && !document.hidden });
    function layout() {
        if (frame.clientWidth >= 768 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const style = getComputedStyle(section);
        const available = (window.visualViewport?.height || innerHeight) - 96 - head.offsetHeight
            - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const height = Math.round(Math.max(280, Math.min(430, frame.clientWidth * 1.1, available)));
        frame.style.height = `${height}px`;
        post({ type: 'bcs-journey-layout', height });
    }
    function load() {
        if (!frame.hasAttribute('src')) frame.src = frame.dataset.src;
    }
    function choose(key) {
        const story = groups[group].find(item => item.key === key);
        if (!story || story.key === current.key) return;
        current = story;
        example.value = story.key;
        ready = false;
        delete frame.dataset.storyReady;
        shell.setAttribute('aria-busy', 'true');
        frame.title = `BCS signal journey: ${story.label}`;
        frame.dataset.src = `assets/animations/signal-journey/${story.file}?v=20261008-photo-motion`;
        frame.src = frame.dataset.src;
    }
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
            ready = true;
            frame.dataset.storyReady = current.key;
            shell.setAttribute('aria-busy', 'false');
            section.classList.add('journey-ready');
            layout();
            sendVisibility();
        }
        if (event.data?.type === 'bcs-journey-height') {
            const height = Number(event.data.height);
            const mobile = frame.clientWidth < 768 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (!mobile && Number.isFinite(height) && height >= 150 && height <= 1600) frame.style.height = `${height}px`;
        }
        if (event.data?.type === 'bcs-journey-next' && event.data.key === current.key && visible && !document.hidden) {
            const stories = groups[group];
            choose(stories[(stories.findIndex(story => story.key === current.key) + 1) % stories.length].key);
        }
    });
    if ('IntersectionObserver' in window) {
        const approaching = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) { load(); approaching.disconnect(); }
        }, { rootMargin: '350px 0px' });
        approaching.observe(section);
        const playback = new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting && entries[0].intersectionRatio >= 0.2;
            sendVisibility();
        }, { threshold: 0.2 });
        playback.observe(frame);
    } else { visible = true; load(); }
    new ResizeObserver(layout).observe(shell);
    window.visualViewport?.addEventListener('resize', layout);
    document.addEventListener('visibilitychange', sendVisibility);
})();

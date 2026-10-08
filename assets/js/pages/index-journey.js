// The homepage loads the contained story only when the visitor approaches it.
(function () {
    const section = document.getElementById('signal-journey');
    const frame = document.getElementById('signal-journey-frame');
    if (!section || !frame) return;
    let ready = false;
    let visible = false;
    const sendVisibility = () => {
        if (ready) frame.contentWindow.postMessage({
            type: 'bcs-journey-visibility',
            visible: visible && !document.hidden
        }, location.origin);
    };
    const load = () => {
        if (!frame.hasAttribute('src')) frame.src = frame.dataset.src;
    };
    window.addEventListener('message', event => {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === 'bcs-journey-ready') {
            ready = true;
            section.classList.add('journey-ready');
            sendVisibility();
        }
        if (event.data?.type === 'bcs-journey-height') {
            const height = Number(event.data.height);
            if (Number.isFinite(height) && height >= 200 && height <= 1600) {
                frame.style.height = `${height}px`;
            }
        }
    });
    if ('IntersectionObserver' in window) {
        const approaching = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                load();
                approaching.disconnect();
            }
        }, { rootMargin: '350px 0px' });
        approaching.observe(section);
        const playback = new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting && entries[0].intersectionRatio >= 0.2;
            sendVisibility();
        }, { threshold: 0.2 });
        playback.observe(frame);
    } else {
        visible = true;
        load();
    }
    document.addEventListener('visibilitychange', sendVisibility);
})();

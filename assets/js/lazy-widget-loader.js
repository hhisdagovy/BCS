/**
 * Defer below-fold dashboard widgets until their container nears the viewport.
 * Reuses dynamic script injection (same pattern as trading-journal chart libs).
 */
(function () {
    'use strict';

    const loaded = new Set();

    function loadScript(src, options) {
        if (loaded.has(src)) {
            return Promise.resolve();
        }
        loaded.add(src);
        return new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = src;
            if (options && options.type) {
                tag.type = options.type;
            }
            if (options && options.defer) {
                tag.defer = true;
            }
            tag.onload = () => resolve();
            tag.onerror = () => reject(new Error('Failed to load ' + src));
            document.head.appendChild(tag);
        });
    }

    const widgets = [
        { root: '#pulse-chart', src: 'assets/js/market-pulse.js', type: 'module' },
        { root: '#fg-gauge', src: 'assets/js/fear-greed.js', defer: true },
        { root: '#earnings-row', src: 'assets/js/earnings-calendar.js', type: 'module' }
    ];

    function observe() {
        if (!('IntersectionObserver' in window)) {
            widgets.forEach((w) => {
                loadScript(w.src, { type: w.type, defer: w.defer }).catch(() => {});
            });
            return;
        }

        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const spec = widgets.find((w) => entry.target.matches(w.root));
                if (!spec) return;
                io.unobserve(entry.target);
                loadScript(spec.src, { type: spec.type, defer: spec.defer }).catch(() => {});
            });
        }, { rootMargin: '240px 0px', threshold: 0.01 });

        widgets.forEach((w) => {
            const el = document.querySelector(w.root);
            if (el) io.observe(el);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', observe);
    } else {
        observe();
    }
})();